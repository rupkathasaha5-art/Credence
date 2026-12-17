import { confirmation, ticket, type Mailer } from './tickets.js'
import { createHash, randomBytes } from 'node:crypto'
import { Router, type RequestHandler, type ErrorRequestHandler } from 'express'
import mongoose from 'mongoose'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { registrationInput } from '../../shared/registration.js'
import { Event, type EventRecord } from '../events/model.js'
import { Registration } from './model.js'

const digest = (secret: string) => createHash('sha256').update(secret).digest('hex')
function hasSeat(event: EventRecord) {
  return event.capacity == null || event.reservedSeats < event.capacity
}
export function availability(event: EventRecord) {
  if (event.status !== 'published') return 'closed'
  if (hasSeat(event) && !event.waiting) return 'open'
  return event.waitlistEnabled ? 'waitlist' : 'full'
}

class AdmissionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409,
  ) {
    super(message)
  }
}

// Lock the event document before deciding who gets a seat. MongoDB retries
// conflicting transactions against a fresh snapshot, including closure and capacity edits.
async function lockEvent(
  filter: { slug: string } | { _id: string; ownerId: string },
  session: mongoose.ClientSession,
) {
  const event = await Event.findOneAndUpdate(
    filter,
    { $inc: { sequence: 1 } },
    { returnDocument: 'after', session, timestamps: false },
  )
  if (!event || event.status === 'draft')
    throw new AdmissionError('NOT_FOUND', 'Event unavailable.', 404)
  if (event.status !== 'published')
    throw new AdmissionError('EVENT_CLOSED', 'This event is closed.')
  return event
}

function admissionErrors(): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (error instanceof AdmissionError)
      res.status(error.status).json({ code: error.code, message: error.message })
    else if (error.code === 11000)
      res.status(409).json({
        code: 'DUPLICATE',
        message: 'This email is already registered or on the waitlist for this event.',
      })
    else next(error)
  }
}

export function registrations(mailer?: Mailer) {
  const router = Router({ mergeParams: true })
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 60,
      message: { code: 'RATE_LIMIT', message: 'Please try again in a minute.' },
    }),
  )
  const register: RequestHandler<{ slug: string }> = async (req, res) => {
    const parsed = registrationInput.safeParse(req.body)
    const result = await mongoose.connection.transaction(async (session) => {
      const event = await lockEvent({ slug: req.params.slug }, session)
      if (!parsed.success)
        throw new AdmissionError(
          'INVALID_INPUT',
          parsed.error.issues[0]?.message ?? 'Check your details.',
          400,
        )
      const { joinWaitlist, ...data } = parsed.data
      if (!event.audience.includes(data.type))
        throw new AdmissionError('NOT_ELIGIBLE', 'Choose an eligible participant type.', 400)
      if (await Registration.exists({ eventId: event._id, email: data.email }).session(session))
        throw new AdmissionError(
          'DUPLICATE',
          'This email is already registered or on the waitlist for this event.',
        )
      const state = availability(event)
      if (state === 'full') throw new AdmissionError('FULL', 'All seats are taken.')
      const waiting = state === 'waitlist'
      if (waiting && !joinWaitlist)
        throw new AdmissionError('WAITLIST_ONLY', 'All seats are taken. Join the waitlist instead.')
      const secret = randomBytes(32).toString('hex')
      const status = waiting ? 'waitlisted' : 'confirmed'
      const record = await new Registration({
        ...data,
        eventId: event._id,
        status,
        sequence: event.sequence,
        statusDigest: digest(secret),
        ...(waiting ? {} : confirmation()),
      }).save({ session })
      await Event.updateOne(
        { _id: event._id },
        { $inc: waiting ? { waiting: 1 } : { reservedSeats: 1 } },
        { session, timestamps: false },
      )
      if (!waiting) return { event, record, statusKey: secret }
      const [row] = await Registration.aggregate([
        { $match: { eventId: event._id, status: 'waitlisted' } },
        { $count: 'position' },
      ]).session(session)
      return { status, position: row.position, statusKey: secret }
    })
    if (result.record)
      return void res.status(201).json({
        ...(await ticket(result.event, result.record, mailer, true)),
        statusKey: result.statusKey,
      })
    res.status(201).json(result)
  }
  router.post('/', register)
  router.post(
    '/retry',
    rateLimit({
      windowMs: 60000,
      limit: 6,
      message: { code: 'RATE_LIMIT', message: 'Please wait a minute before retrying email.' },
    }),
  )
  router.post(['/status', '/retry'], async (req, res) => {
    const input = z
      .strictObject({ statusKey: z.string().regex(/^[a-f0-9]{64}$/) })
      .safeParse(req.body)
    if (!input.success)
      return void res.status(400).json({ code: 'INVALID_KEY', message: 'Invalid status key.' })
    const event = await Event.findOne({
      slug: (req.params as { slug: string }).slug,
      status: { $ne: 'draft' },
    })
    const key = digest(input.data.statusKey)
    const [record] = event
      ? await Registration.aggregate([
          {
            $match: { eventId: event._id, $or: [{ status: 'waitlisted' }, { statusDigest: key }] },
          },
          {
            $setWindowFields: {
              partitionBy: '$status',
              sortBy: { sequence: 1 },
              output: { position: { $documentNumber: {} } },
            },
          },
          { $match: { statusDigest: key } },
          { $project: { _id: 1, status: 1, position: 1 } },
        ])
      : []
    if (!record)
      return void res
        .status(404)
        .json({ code: 'NOT_FOUND', message: 'Waitlist entry unavailable.' })
    if (event && record.status === 'confirmed') {
      const confirmed = await Registration.findById(record._id).orFail()
      return void res.json({
        ...(await ticket(event, confirmed, mailer, req.path === '/retry')),
        statusKey: input.data.statusKey,
      })
    }
    if (req.path === '/retry')
      return void res.status(404).json({ code: 'NOT_FOUND', message: 'Ticket unavailable.' })
    if (event?.status === 'closed') return void res.json({ status: 'closed' })
    res.json({ status: 'waitlisted', position: record.position })
  })
  router.use(admissionErrors())
  return router
}

export function waitlist(mailer?: Mailer) {
  const router = Router()
  router.get('/', async (_req, res) => {
    const event = res.locals.event
    const entries = await Registration.aggregate([
      { $match: { eventId: event._id, status: 'waitlisted' } },
      {
        $setWindowFields: {
          sortBy: { sequence: 1 },
          output: { position: { $documentNumber: {} } },
        },
      },
      { $sort: { sequence: 1 } },
      { $project: { _id: 0, id: { $toString: '$_id' }, name: 1, email: 1, type: 1, position: 1 } },
    ])
    res.json({ entries, canPromote: event.status === 'published' && hasSeat(event) })
  })
  router.post('/:registrationId/promote', async (req, res) => {
    const promoted = await mongoose.connection.transaction(async (session) => {
      const event = await lockEvent(
        { _id: res.locals.event._id.toString(), ownerId: res.locals.user.id },
        session,
      )
      const first = await Registration.findOne({ eventId: event._id, status: 'waitlisted' })
        .sort({ sequence: 1 })
        .session(session)
      if (!first || first._id.toString() !== req.params.registrationId)
        throw new AdmissionError(
          'QUEUE_CHANGED',
          'Only the first person in line can be promoted. Refresh the list.',
        )
      if (!hasSeat(event))
        throw new AdmissionError('FULL', 'Increase capacity to make a seat available.')
      first.status = 'confirmed'
      first.set(confirmation())
      await first.save({ session })
      await Event.updateOne(
        { _id: event._id },
        { $inc: { waiting: -1, reservedSeats: 1 } },
        { session, timestamps: false },
      )
      return { event, first }
    })
    const { delivery } = await ticket(promoted.event, promoted.first, mailer, true)
    res.json({ status: 'confirmed', delivery })
  })
  router.use(admissionErrors())
  return router
}
