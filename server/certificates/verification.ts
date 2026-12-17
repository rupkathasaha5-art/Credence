import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { verificationCode, type Verification } from '../../shared/certificates.js'
import { Event } from '../events/model.js'
import { Registration } from '../registrations/model.js'
import { CheckIn } from '../checkin/model.js'
import { Certificate } from './model.js'

export function verification() {
  const router = Router()
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 60,
      message: { code: 'RATE_LIMIT', message: 'Too many checks. Try again in a minute.' },
    }),
  )
  router.get('/:code', async (req, res) => {
    const parsed = verificationCode.safeParse(req.params.code)
    if (!parsed.success) return void res.json({ status: 'invalid' })
    // The code locates a candidate only. Require a completed issuance and
    // independently match both sides of the registration and check-in.
    const [result] = await Certificate.aggregate<Verification>([
      {
        $match: {
          code: parsed.data,
          issuedAt: { $type: 'date' },
          publicId: { $type: 'string', $ne: '' },
        },
      },
      {
        $lookup: {
          from: Event.collection.name,
          localField: 'eventId',
          foreignField: '_id',
          as: 'event',
          pipeline: [
            { $match: { status: 'closed' } },
            { $project: { _id: 0, name: 1, venue: 1, startAt: 1, timeZone: 1 } },
          ],
        },
      },
      { $unwind: '$event' },
      {
        $lookup: {
          from: Registration.collection.name,
          localField: 'registrationId',
          foreignField: '_id',
          let: { event: '$eventId' },
          as: 'person',
          pipeline: [
            { $match: { status: 'confirmed', $expr: { $eq: ['$eventId', '$$event'] } } },
            { $project: { _id: 0, name: 1 } },
          ],
        },
      },
      { $unwind: '$person' },
      {
        $lookup: {
          from: CheckIn.collection.name,
          localField: 'registrationId',
          foreignField: 'registrationId',
          let: { event: '$eventId' },
          as: 'arrival',
          pipeline: [
            { $match: { $expr: { $eq: ['$eventId', '$$event'] } } },
            { $project: { _id: 1 } },
          ],
        },
      },
      { $match: { 'arrival.0': { $exists: true } } },
      {
        $replaceWith: {
          $cond: [
            {
              $or: [
                { $eq: ['$state', 'revoked'] },
                { $ne: [{ $ifNull: ['$revokedAt', null] }, null] },
              ],
            },
            { status: 'revoked' },
            {
              status: 'valid',
              recipient: '$person.name',
              title: { $ifNull: ['$title', 'Certificate'] },
              event: '$event',
              issuedAt: '$issuedAt',
            },
          ],
        },
      },
    ])
    res.json(result ?? { status: 'invalid' })
  })
  return router
}
