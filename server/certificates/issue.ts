import { randomBytes, randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import type { Branding, Recipient } from '../../shared/certificates.js'
import { CheckIn } from '../checkin/model.js'
import { Registration } from '../registrations/model.js'
import { Event, type EventRecord } from '../events/model.js'
import type { Mailer } from '../registrations/tickets.js'
import type { CertificateStore } from '../storage/certificates.js'
import { Certificate } from './model.js'
import { renderCertificate, UnsupportedText } from './pdf.js'

// Start from the owned, closed event. Only a confirmed registration joined
// to a check-in for this same event can reach generation or download.
export function eligible(
  event: EventRecord,
  options: { after?: string; registrationId?: string; limit?: number } = {},
) {
  const { registrationId, after, limit } = options
  return Event.aggregate<Recipient>([
    { $match: { _id: event._id, ownerId: event.ownerId, status: 'closed' } },
    {
      $lookup: {
        from: Registration.collection.name,
        localField: '_id',
        foreignField: 'eventId',
        as: 'person',
        pipeline: [
          {
            $match: {
              status: 'confirmed',
              ...(registrationId
                ? { _id: new Types.ObjectId(registrationId) }
                : after
                  ? { _id: { $gt: new Types.ObjectId(after) } }
                  : {}),
            },
          },
          { $project: { name: 1, email: 1 } },
        ],
      },
    },
    { $unwind: '$person' },
    {
      $lookup: {
        from: CheckIn.collection.name,
        localField: 'person._id',
        foreignField: 'registrationId',
        as: 'arrival',
        pipeline: [{ $match: { eventId: event._id } }],
      },
    },
    { $match: { 'arrival.0': { $exists: true } } },
    { $sort: { 'person._id': 1 } },
    ...(limit ? [{ $limit: limit }] : []),
    {
      $lookup: {
        from: Certificate.collection.name,
        localField: 'person._id',
        foreignField: 'registrationId',
        as: 'cert',
        pipeline: [{ $match: { eventId: event._id } }],
      },
    },
    { $set: { cert: { $first: '$cert' } } },
    {
      $project: {
        _id: 0,
        id: { $toString: '$person._id' },
        name: '$person.name',
        email: '$person.email',
        issued: { $eq: [{ $type: '$cert.issuedAt' }, 'date'] },
        state: {
          $cond: [
            {
              $and: [
                { $eq: ['$cert.state', 'processing'] },
                { $lte: ['$cert.leaseUntil', '$$NOW'] },
              ],
            },
            'interrupted',
            { $ifNull: ['$cert.state', 'ready'] },
          ],
        },
      },
    },
  ])
}

export async function issue(
  event: EventRecord,
  person: Recipient,
  template: Branding & { revision: number },
  origin: string,
  store: CertificateStore,
  mailer?: Mailer,
  logo?: Buffer,
) {
  const claim = randomUUID()
  const key = { eventId: event._id, registrationId: new Types.ObjectId(person.id) }
  const now = new Date()
  // A unique registration index arbitrates concurrent upserts. Only the lease
  // holder may publish a PDF or record the outcome of an email attempt.
  const cert = await Certificate.findOneAndUpdate(
    {
      ...key,
      $or: [
        {
          state: { $in: ['generation-failed', 'email-failed', 'unconfigured', 'unsupported-text'] },
        },
        { state: 'processing', leaseUntil: { $lte: now } },
      ],
    },
    {
      $setOnInsert: { ...key, code: 'CR-CERT-' + randomBytes(16).toString('hex').toUpperCase() },
      $set: { claim, state: 'processing', leaseUntil: new Date(now.getTime() + 180000) },
    },
    { upsert: true, returnDocument: 'after' },
  ).catch((error) => {
    if (error.code === 11000 && error.keyPattern?.registrationId) return null
    throw error
  })
  if (!cert) return
  const lock = { _id: cert._id, claim }
  const finish = (state: string) =>
    Certificate.updateOne(lock, {
      $set: { state, ...(state === 'sent' ? { sentAt: new Date() } : {}) },
      $unset: { claim: 1, leaseUntil: 1 },
    })
  let bytes: Buffer
  if (!cert.issuedAt) {
    const publicId = 'credence/certificates/' + event._id + '/' + claim + '.pdf'
    try {
      bytes = await renderCertificate(event, template, origin, logo, {
        name: person.name,
        code: cert.code,
        issuedAt: now,
      })
      await store.put(publicId, bytes)
    } catch (error) {
      await finish(error instanceof UnsupportedText ? 'unsupported-text' : 'generation-failed')
      return
    }
    const result = await Certificate.updateOne(lock, {
      $set: { publicId, issuedAt: now, templateRevision: template.revision, title: template.title },
    })
    if (!result.modifiedCount) {
      await store.remove(publicId).catch(() => undefined)
      return
    }
  } else {
    try {
      bytes = await store.read(cert.publicId!)
    } catch {
      await finish('email-failed')
      return
    }
  }
  if (!mailer) {
    await finish('unconfigured')
    return
  }
  try {
    await mailer({
      to: person.email,
      subject: 'Your Credence certificate',
      text: [
        'Hello ' + person.name + ',',
        'Your certificate for ' + event.name + ' is attached.',
        'Verification code: ' + cert.code,
      ].join('\n\n'),
      attachments: [
        { filename: 'certificate.pdf', content: bytes, contentType: 'application/pdf' },
      ],
    })
  } catch {
    await finish('email-failed')
    return
  }
  await finish('sent')
}
