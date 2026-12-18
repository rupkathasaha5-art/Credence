import type { RequestHandler } from 'express'
import { rosterFilter } from '../../shared/reports.js'
import { Registration } from '../registrations/model.js'
import { CheckIn } from '../checkin/model.js'
import { metrics } from './metrics.js'

export const dashboard: RequestHandler = async (_req, res) => {
  res.json(await metrics(res.locals.user.id))
}
export const eventReport: RequestHandler = async (_req, res) => {
  res.json(await metrics(res.locals.user.id, res.locals.event._id))
}

// The parent event router already matched this event against the signed-in owner.
export const roster: RequestHandler = async (req, res) => {
  const filter = rosterFilter.safeParse(req.query)
  if (!filter.success)
    return void res.status(400).json({ code: 'BAD_QUERY', message: 'Check your attendee filters.' })
  const { q, page = 1, attendance } = filter.data
  const term = q && new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  const event = res.locals.event
  const limit = 20
  const [result] = await Registration.aggregate([
    {
      $match: {
        eventId: event._id,
        status: 'confirmed',
        ...(term ? { $or: [{ name: term }, { email: term }] } : {}),
      },
    },
    { $sort: { sequence: 1 } },
    {
      $lookup: {
        from: CheckIn.collection.name,
        localField: '_id',
        foreignField: 'registrationId',
        pipeline: [{ $match: { eventId: event._id } }, { $project: { at: 1 } }],
        as: 'arrival',
      },
    },
    ...(attendance ? [{ $match: { 'arrival.0': { $exists: attendance === 'in' } } }] : []),
    {
      $facet: {
        count: [{ $count: 'n' }],
        rows: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $set: { at: { $ifNull: [{ $first: '$arrival.at' }, null] } } },
          {
            $lookup: {
              from: 'certificates',
              localField: '_id',
              foreignField: 'registrationId',
              pipeline: [
                { $match: { eventId: event._id, issuedAt: { $type: 'date' } } },
                { $limit: 1 },
              ],
              as: 'certs',
            },
          },
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              name: 1,
              email: 1,
              type: 1,
              at: 1,
              ending: { $cond: ['$ticketCode', { $substrBytes: ['$ticketCode', 28, 4] }, null] },
              eligible: { $and: [event.status === 'closed', { $ne: ['$at', null] }] },
              issued: { $gt: [{ $size: '$certs' }, 0] },
              revoked: { $in: ['revoked', '$certs.state'] },
            },
          },
        ],
      },
    },
    { $set: { total: { $ifNull: [{ $first: '$count.n' }, 0] } } },
    { $project: { rows: 1, total: 1, hasNext: { $gt: ['$total', page * limit] } } },
  ])
  res.json(result)
}
