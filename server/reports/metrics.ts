import { Types, type PipelineStage } from 'mongoose'
import { Event } from '../events/model.js'
import { Registration } from '../registrations/model.js'
import { CheckIn } from '../checkin/model.js'
import { Assignment } from '../staff/model.js'
import type { Report } from '../../shared/reports.js'

const percent = (value: string, base: string) => ({
  $cond: [{ $gt: [base, 0] }, { $round: [{ $multiply: [100, { $divide: [value, base] }] }, 1] }, 0],
})
const countIf = (condition: object | string) => ({ $sum: { $cond: [condition, 1, 0] } })
function count(from: string, as: string, match: object = {}): PipelineStage {
  return {
    $lookup: {
      from,
      as,
      localField: '_id',
      foreignField: 'eventId',
      pipeline: [{ $match: match }, { $count: 'n' }],
    },
  }
}
const numberOf = (name: string) => ({ $ifNull: [{ $first: '$' + name + '.n' }, 0] })

// Each lookup reduces its records before joining them to the event. Joining raw
// check-ins and registrations together would multiply the attendance totals.
function activity(kind: 'registration' | 'arrival', hourly: boolean): PipelineStage {
  const signup = kind === 'registration'
  const date = signup ? '$confirmedAt' : '$at'
  const timezone = '$$zone'
  const period = (date: string) => ({
    $dateTrunc: { date, unit: hourly ? 'day' : 'week', timezone, startOfWeek: 'monday' },
  })
  return {
    $lookup: {
      from: signup ? Registration.collection.name : CheckIn.collection.name,
      localField: '_id',
      foreignField: 'eventId',
      as: kind,
      let: { zone: '$timeZone', start: '$startAt' },
      pipeline: [
        ...(signup ? [{ $match: { status: 'confirmed' } }] : []),
        {
          $facet: {
            stats: [
              {
                $group: {
                  _id: null,
                  n: { $sum: 1 },
                  ...(signup
                    ? {
                        student: countIf({ $eq: ['$type', 'student'] }),
                        external: countIf({ $eq: ['$type', 'external'] }),
                      }
                    : {}),
                },
              },
            ],
            latest: [
              { $sort: { [date.slice(1)]: -1 } },
              { $limit: 10 },
              { $project: { _id: 0, at: date, kind: { $literal: kind } } },
            ],
            series: [
              { $match: { $expr: { $eq: [period(date), period(hourly ? '$$start' : '$$NOW')] } } },
              {
                $group: {
                  _id: hourly
                    ? { $hour: { date, timezone } }
                    : { $isoDayOfWeek: { date, timezone } },
                  [signup ? 'registered' : 'checkedIn']: { $sum: 1 },
                },
              },
            ],
          },
        },
      ],
    },
  }
}
const sumFields = [
  'registered',
  'checkedIn',
  'notCheckedIn',
  'student',
  'external',
  'eligible',
  'issued',
  'feedback',
]
export async function metrics(ownerId: string, eventId?: Types.ObjectId): Promise<Report> {
  const match = { ownerId: new Types.ObjectId(ownerId), ...(eventId ? { _id: eventId } : {}) }
  const [report] = await Event.aggregate<Report>([
    { $match: match },
    { $sort: { startAt: 1, _id: 1 } },
    activity('registration', !!eventId),
    activity('arrival', !!eventId),
    count('certificates', 'certs', { issuedAt: { $type: 'date' } }),
    count('feedbacks', 'responses'),
    count(Assignment.collection.name, 'team', { userId: { $type: 'objectId' } }),
    { $set: { registration: { $first: '$registration' }, arrival: { $first: '$arrival' } } },
    {
      $set: {
        registered: numberOf('registration.stats'),
        checkedIn: numberOf('arrival.stats'),
        student: { $ifNull: [{ $first: '$registration.stats.student' }, 0] },
        external: { $ifNull: [{ $first: '$registration.stats.external' }, 0] },
        issued: numberOf('certs'),
        feedback: numberOf('responses'),
        staff: numberOf('team'),
        upcoming: { $and: [{ $ne: ['$status', 'closed'] }, { $gte: ['$startAt', '$$NOW'] }] },
      },
    },
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        name: 1,
        type: 1,
        startAt: 1,
        timeZone: 1,
        status: 1,
        capacity: 1,
        registered: 1,
        checkedIn: 1,
        notCheckedIn: { $subtract: ['$registered', '$checkedIn'] },
        student: 1,
        external: 1,
        issued: 1,
        feedback: 1,
        staff: 1,
        upcoming: 1,
        attendance: percent('$checkedIn', '$registered'),
        remaining: { $subtract: ['$capacity', '$registered'] },
        filled: { $cond: ['$capacity', percent('$registered', '$capacity'), null] },
        eligible: { $cond: [{ $eq: ['$status', 'closed'] }, '$checkedIn', 0] },
        latest: { $concatArrays: ['$registration.latest', '$arrival.latest'] },
        points: { $concatArrays: ['$registration.series', '$arrival.series'] },
      },
    },
    {
      $facet: {
        events: [{ $unset: ['latest', 'points'] }],
        totals: [
          {
            $group: {
              _id: null,
              active: countIf({ $eq: ['$status', 'published'] }),
              upcoming: countIf('$upcoming'),
              ...Object.fromEntries(sumFields.map((key) => [key, { $sum: '$' + key }])),
            },
          },
          { $set: { attendance: percent('$checkedIn', '$registered') } },
          { $unset: '_id' },
        ],
        activity: [
          { $unwind: '$latest' },
          { $sort: { 'latest.at': -1 } },
          { $limit: 10 },
          { $project: { id: 1, name: 1, kind: '$latest.kind', at: '$latest.at' } },
        ],
        series: [
          { $unwind: '$points' },
          {
            $group: {
              _id: '$points._id',
              registered: { $sum: '$points.registered' },
              checkedIn: { $sum: '$points.checkedIn' },
            },
          },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, bucket: '$_id', registered: 1, checkedIn: 1 } },
        ],
      },
    },
    {
      $set: {
        totals: {
          $ifNull: [
            { $first: '$totals' },
            {
              registered: 0,
              checkedIn: 0,
              notCheckedIn: 0,
              attendance: 0,
              active: 0,
              upcoming: 0,
              student: 0,
              external: 0,
              eligible: 0,
              issued: 0,
              feedback: 0,
            },
          ],
        },
      },
    },
  ])
  return report!
}
