import express, { Router, type Response } from 'express'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { rateLimit } from 'express-rate-limit'
import { defaults, issueInput, templateInput, type Template } from '../../shared/certificates.js'
import type { Mailer } from '../registrations/tickets.js'
import type { CertificateStore } from '../storage/certificates.js'
import type { EventRecord } from '../events/model.js'
import { Certificate, CertificateTemplate } from './model.js'
import { eligible, issue } from './issue.js'
import { renderCertificate, UnsupportedText } from './pdf.js'

async function current(event: EventRecord) {
  const row = await CertificateTemplate.findOne({ eventId: event._id })
  const template: Template = row
    ? {
        title: row.title,
        issuer: row.issuer,
        message: row.message,
        accent: row.accent as Template['accent'],
        revision: row.revision,
        hasLogo: !!row.logoId,
      }
    : { ...defaults, revision: 0, hasLogo: false }
  return { template, logoId: row?.logoId }
}
function fail(res: Response, status: number, message: string) {
  res.status(status).json({ code: 'CERTIFICATE_ERROR', message })
}
const conflict = (res: Response) =>
  fail(res, 409, 'Template changed. Reload the page and try again.')
const unavailable = (res: Response) =>
  fail(res, 503, 'Cloudinary storage is unavailable. Check the server configuration and retry.')

async function save(event: EventRecord, template: Template, logoId?: string | null) {
  const { title, issuer, message, accent, revision } = template
  const updated = await CertificateTemplate.findOneAndUpdate(
    { eventId: event._id, revision },
    { $set: { title, issuer, message, accent, logoId: logoId ?? null }, $inc: { revision: 1 } },
    { upsert: revision === 0, returnDocument: 'after' },
  ).catch((error) => {
    if (error.code === 11000) return null
    throw error
  })
  return updated
}
export function certificates(origin: string, store?: CertificateStore, mailer?: Mailer) {
  const router = Router()
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 120,
      keyGenerator: (_req, res) => res.locals.user.id,
      message: { code: 'RATE_LIMIT', message: 'Please wait a minute and try again.' },
    }),
  )
  router.get('/', async (_req, res) => {
    const event = res.locals.event
    const { template } = await current(event)
    res.json({ template, storage: !!store, email: !!mailer, recipients: await eligible(event) })
  })
  router.post('/template', async (req, res) => {
    const data = templateInput.safeParse(req.body)
    if (!data.success) return fail(res, 400, 'Check the certificate text, length and accent color.')
    const event = res.locals.event
    const { template, logoId } = await current(event)
    if (template.revision !== data.data.revision) return conflict(res)
    const { removeLogo, ...fields } = data.data
    if (!(await save(event, { ...fields, hasLogo: !!logoId }, removeLogo ? null : logoId)))
      return conflict(res)
    if (removeLogo && logoId) await store?.remove(logoId).catch(() => undefined)
    res.json((await current(event)).template)
  })
  router.post(
    '/logo',
    express.raw({ type: ['image/png', 'image/jpeg'], limit: '2mb', inflate: false }),
    async (req, res) => {
      const event = res.locals.event
      const { template, logoId } = await current(event)
      if (req.get('If-Match') !== '"' + template.revision + '"') return conflict(res)
      let bytes: Buffer
      try {
        if (!Buffer.isBuffer(req.body)) throw new Error()
        const image = sharp(req.body, { limitInputPixels: 16000000, failOn: 'warning' })
        const meta = await image.metadata()
        if (
          !['png', 'jpeg'].includes(meta.format) ||
          req.get('Content-Type') !== 'image/' + meta.format ||
          (meta.pages ?? 1) > 1
        )
          throw new Error()
        bytes = await image
          .rotate()
          .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
          .png()
          .toBuffer()
      } catch {
        return fail(res, 400, 'Choose a valid PNG or JPEG logo under 2 MB and 16 megapixels.')
      }
      if (!store) return unavailable(res)
      const id = 'credence/branding/' + event._id + '/' + randomUUID() + '.png'
      try {
        await store.put(id, bytes)
      } catch {
        return unavailable(res)
      }
      if (!(await save(event, template, id))) {
        await store.remove(id).catch(() => undefined)
        return conflict(res)
      }
      if (logoId) await store.remove(logoId).catch(() => undefined)
      res.json((await current(event)).template)
    },
  )
  router.get('/preview', async (_req, res) => {
    const event = res.locals.event
    const { template, logoId } = await current(event)
    if (logoId && !store) return unavailable(res)
    try {
      const pdf = await renderCertificate(
        event,
        template,
        origin,
        logoId ? await store!.read(logoId) : undefined,
      )
      res.type('application/pdf').send(pdf)
    } catch (e) {
      if (e instanceof UnsupportedText)
        return fail(
          res,
          422,
          'The template or event contains characters unavailable in the certificate fonts.',
        )
      fail(res, 502, 'Preview failed. Check the logo and template and retry.')
    }
  })
  router.post('/issue', async (req, res) => {
    const parsed = issueInput.safeParse(req.body)
    if (!parsed.success) return fail(res, 400, 'Invalid certificate request.')
    const event = res.locals.event
    if (event.status !== 'closed')
      return fail(res, 409, 'Close the event before issuing certificates.')
    const { template, logoId } = await current(event)
    if (parsed.data.revision !== template.revision) return conflict(res)
    const batch = await eligible(event, { ...parsed.data, limit: 11 })
    if (parsed.data.registrationId && !batch.length)
      return fail(res, 404, 'No eligible attendee found.')
    if (!store) return unavailable(res)
    const pending = batch
      .slice(0, 10)
      .filter((row) => !['sent', 'processing', 'revoked'].includes(row.state))
    let logo: Buffer | undefined
    if (logoId && pending.some((row) => !row.issued)) {
      try {
        logo = await store.read(logoId)
      } catch {
        return unavailable(res)
      }
    }
    for (let i = 0; i < pending.length; i += 2) {
      await Promise.all(
        pending
          .slice(i, i + 2)
          .map((row) => issue(event, row, template, origin, store, mailer, logo)),
      )
    }
    res.json({ next: batch.length > 10 ? batch[9]!.id : null })
  })
  router.post('/:registrationId/revoke', async (req, res) => {
    const { registrationId } = req.params
    const event = res.locals.event
    if (!/^[a-f0-9]{24}$/.test(registrationId) || event.status !== 'closed')
      return fail(res, 404, 'Certificate unavailable.')
    const now = new Date()
    const updated = await Certificate.updateOne(
      {
        eventId: event._id,
        registrationId,
        issuedAt: { $type: 'date' },
        $or: [
          { state: { $in: ['sent', 'email-failed', 'unconfigured'] } },
          { state: 'processing', leaseUntil: { $lte: now } },
        ],
      },
      { $set: { state: 'revoked', revokedAt: now }, $unset: { claim: 1, leaseUntil: 1 } },
    )
    if (!updated.modifiedCount)
      return fail(
        res,
        409,
        'Certificate unavailable or delivery in progress. Refresh and try again.',
      )
    res.status(204).end()
  })
  router.get('/:registrationId/download', async (req, res) => {
    const event = res.locals.event
    const { registrationId } = req.params
    if (
      !/^[a-f0-9]{24}$/.test(registrationId) ||
      !(await eligible(event, { registrationId }))[0]?.issued
    )
      return fail(res, 404, 'Certificate unavailable.')
    const cert = await Certificate.findOne({
      eventId: event._id,
      registrationId,
      state: { $ne: 'revoked' },
    })
    if (!cert?.publicId) return fail(res, 404, 'Certificate unavailable.')
    if (!store) return unavailable(res)
    try {
      const bytes = await store.read(cert.publicId)
      res.attachment('certificate.pdf').send(bytes)
    } catch {
      unavailable(res)
    }
  })
  return router
}
