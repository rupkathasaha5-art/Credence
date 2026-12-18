import { Router, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import mongoose from 'mongoose'
import { scan, type ScanResult } from '../../shared/checkin.js'
import type { PublicUser } from '../../shared/auth.js'
import { requireUser } from '../auth/session.js'
import type { Config } from '../config.js'
import { Event } from '../events/model.js'
import { Assignment } from '../staff/model.js'
import { Registration } from '../registrations/model.js'
import { CheckIn } from './model.js'

async function access(id: string, user: PublicUser, session: mongoose.ClientSession | null = null) {
  if (!mongoose.isObjectIdOrHexString(id)) return null
  if (
    user.role === 'staff' &&
    !(await Assignment.exists({ eventId: id, userId: user.id }).session(session))
  )
    return null
  return Event.findOne({
    _id: id,
    status: 'published',
    ...(user.role === 'organizer' ? { ownerId: user.id } : {}),
  }).session(session)
}
function unavailable(res: Response) {
  res.status(404).json({ code: 'NO_DESK', message: 'This desk is no longer available.' })
}

export function checkIns(config: Config) {
  const router = Router()
  router.use(requireUser(config))
  router.get('/:id', async (req, res) => {
    const event = await access(req.params.id, res.locals.user)
    if (!event) return unavailable(res)
    const { _id: id, name, venue, timeZone, startAt } = event
    const [summary] = await CheckIn.aggregate([
      { $match: { eventId: id } },
      { $sort: { at: -1 } },
      {
        $facet: {
          counts: [{ $count: 'n' }],
          recent: [
            { $limit: 10 },
            {
              $lookup: {
                from: Registration.collection.name,
                localField: 'registrationId',
                foreignField: '_id',
                as: 'person',
              },
            },
            { $unwind: '$person' },
            {
              $project: {
                _id: 0,
                id: { $toString: '$_id' },
                at: 1,
                name: '$person.name',
                ending: { $substrBytes: ['$person.ticketCode', 28, 4] },
              },
            },
          ],
        },
      },
      {
        $project: {
          recent: 1,
          total: { $ifNull: [{ $first: '$counts.n' }, 0] },
          registered: { $literal: event.reservedSeats },
        },
      },
      {
        $set: {
          notCheckedIn: { $subtract: ['$registered', '$total'] },
          percent: {
            $cond: [
              { $gt: ['$registered', 0] },
              { $round: [{ $multiply: [100, { $divide: ['$total', '$registered'] }] }, 1] },
              0,
            ],
          },
        },
      },
    ])
    res.json({ desk: { id, name, venue, timeZone, startAt }, ...summary })
  })
  router.post(
    '/:id',
    rateLimit({
      windowMs: 60000,
      limit: 120,
      keyGenerator: (_req, res) => res.locals.user.id,
      message: { code: 'RATE_LIMIT', message: 'Too many scans. Try again in a minute.' },
    }),
    async (req, res) => {
      const user: PublicUser = res.locals.user
      const input = scan.safeParse(req.body)
      if (input.success && input.data.operatorId && input.data.operatorId !== user.id) {
        res.status(403).json({
          code: 'ACCOUNT_CHANGED',
          message: 'Sign back in to the original account before syncing.',
        })
        return
      }
      const result = await mongoose.connection.transaction<ScanResult | null>(async (session) => {
        const event = await access(String(req.params.id), user, session)
        if (!event) return null
        if (!input.success) return { status: 'invalid' }
        const person = await Registration.findOne({
          ticketCode: input.data.code,
          status: 'confirmed',
        })
          .select('eventId name type')
          .session(session)
        if (!person) return { status: 'invalid' }
        if (!person.eventId.equals(event._id)) return { status: 'wrong-event' }
        const key = { eventId: event._id, registrationId: person._id }
        const info = { name: person.name, type: person.type }
        const previous = await CheckIn.findOne(key).session(session)
        if (previous) return { ...info, status: 'used', at: previous.at.toISOString() }
        // Make closure and assignment removal conflict with an in-flight admission.
        // A conflicting transaction retries from a fresh snapshot, including the used check.
        await Event.updateOne(
          { _id: event._id },
          { $inc: { sequence: 1 } },
          { session, timestamps: false },
        )
        if (user.role === 'staff')
          await Assignment.updateOne(
            { eventId: event._id, userId: user.id },
            { $currentDate: { updatedAt: true } },
            { session, timestamps: false },
          )
        const arrival = await new CheckIn({
          ...key,
          operatorId: user.id,
          source: input.data.source,
        }).save({ session })
        return { ...info, status: 'accepted', at: arrival.at.toISOString() }
      })
      if (!result) return unavailable(res)
      res.status(result.status === 'accepted' ? 201 : 200).json(result)
    },
  )
  return router
}
