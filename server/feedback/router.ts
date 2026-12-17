import { Router, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { Types } from 'mongoose'
import {
  feedbackInput,
  analysisInput,
  recapInput,
  type EventRecap,
  type Evidence,
} from '../../shared/feedback.js'
import { Event } from '../events/model.js'
import { Registration } from '../registrations/model.js'
import { metrics } from '../reports/metrics.js'
import { Feedback, Recap } from './model.js'
import { analysisSchema, redact, type Analyze } from './analysis.js'

function failure(res: Response, status: number, message: string) {
  res.status(status).json({ message })
}
export function collectFeedback() {
  const router = Router()
  router.post(
    '/:slug/feedback',
    rateLimit({
      windowMs: 60000,
      limit: 15,
      message: { message: 'Please wait before sending more feedback.' },
    }),
    async (req, res) => {
      const input = feedbackInput.safeParse(req.body)
      if (!input.success) return failure(res, 400, 'Enter up to 1,000 characters of feedback.')
      const event = await Event.findOne({ slug: req.params.slug, status: 'closed' }).select('_id')
      if (!event) return failure(res, 404, 'Feedback opens when the event closes.')
      const people = await Registration.find({ eventId: event._id })
        .select('name organization')
        .lean()
      const names = new Set(
        people.flatMap(
          (person) =>
            [person.name, person.organization ?? '']
              .join(' ')
              .normalize('NFKC')
              .toLowerCase()
              .match(/[\p{L}\p{M}’'-]+/gu) ?? [],
        ),
      )
      const text = redact(input.data.text, names)
      if (!/\p{L}/u.test(text.replaceAll('[removed]', '')))
        return failure(res, 400, 'Describe the event without personal information.')
      const row = await Feedback.create({ eventId: event._id, text })
      res.status(201).json({ id: row.responseId })
    },
  )
  return router
}

type Theme = { title: string; ids: string[] }
async function verify(eventId: Types.ObjectId, themes: Theme[], source?: Evidence[]) {
  const ids = new Set(themes.flatMap((theme) => theme.ids))
  const rows = await Feedback.find({ eventId, responseId: { $in: [...ids] } }).lean()
  const texts = new Map(rows.map((row) => [row.responseId, row.text]))
  if (texts.size !== ids.size) return
  if (source) {
    const original = new Map(source.map((row) => [row.id, row.text]))
    if (rows.some((row) => original.get(row.responseId) !== row.text)) return
  }
  return themes.map((theme) => ({
    title: theme.title,
    evidence: theme.ids.map((id) => ({ id, text: texts.get(id)! })),
  }))
}
function unsupported(res: Response) {
  failure(
    res,
    422,
    'Analysis rejected. Missing or unsupported evidence or invalid theme content. Try again.',
  )
}
async function display(res: Response) {
  const eventId = res.locals.event._id
  const recap = await Recap.findOne({ eventId }).lean()
  const themes = await verify(eventId, recap?.themes ?? [])
  if (!themes) return unsupported(res)
  const { totals } = await metrics(res.locals.user.id, eventId)
  res.json({
    figures: totals,
    themes,
    narrative: recap?.narrative ?? '',
    revision: recap?.revision ?? 0,
    analyzed: recap?.analyzed ?? 0,
  } satisfies EventRecap)
}
async function save(
  res: Response,
  revision: number,
  changes: { narrative: string; themes?: Theme[]; analyzed?: number },
) {
  const eventId = res.locals.event._id
  try {
    const result = await Recap.updateOne(
      { eventId, revision },
      { $set: changes, $inc: { revision: 1 } },
      { upsert: revision === 0 },
    )
    if (result.matchedCount || result.upsertedCount) return await display(res)
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
  }
  failure(res, 409, 'Recap changed. Reload before trying again.')
}

export function manageFeedback(analyze?: Analyze) {
  const router = Router()
  router.get('/recap', async (_req, res) => display(res))
  router.patch('/recap', async (req, res) => {
    const input = recapInput.safeParse(req.body)
    if (!input.success)
      return failure(res, 400, 'Provide a summary of up to 3,000 characters and its revision.')
    await save(res, input.data.revision, { narrative: input.data.narrative })
  })
  router.post(
    '/themes',
    rateLimit({
      windowMs: 60000,
      limit: 10,
      keyGenerator: (_req, res) => res.locals.user.id,
      message: { message: 'Please wait before analyzing again.' },
    }),
    async (req, res) => {
      const input = analysisInput.safeParse(req.body)
      if (!input.success) return failure(res, 400, 'Provide the current recap revision.')
      const eventId = res.locals.event._id
      const rows = await Feedback.find({ eventId })
        .sort({ createdAt: 1 })
        .select('responseId text')
        .lean()
      if (!rows.length) return failure(res, 409, 'No feedback to analyze yet.')
      if (!analyze)
        return failure(res, 503, 'Feedback analysis needs a configured AI model and API key.')
      const responses = rows.map(({ responseId, text }) => ({ id: responseId, text }))
      let result
      try {
        result = analysisSchema.safeParse(await analyze(responses))
      } catch {
        return failure(
          res,
          502,
          'Analysis failed. The model was unavailable or returned unsupported evidence. Try again.',
        )
      }
      if (!result.success) return unsupported(res)
      const { themes } = result.data
      if (!(await verify(eventId, themes, responses))) return unsupported(res)
      const narrative = themes
        .map(({ title }) => (/[.!?]$/.test(title) ? title : title + '.'))
        .join(' ')
      await save(res, input.data.revision, { themes, narrative, analyzed: rows.length })
    },
  )
  return router
}
