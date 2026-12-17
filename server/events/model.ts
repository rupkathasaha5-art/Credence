import { Schema, model } from 'mongoose'
import { audiences, statuses, types } from '../../shared/events.js'

const cover = new Schema(
  {
    publicId: { type: String, required: true },
    version: { type: Number, required: true },
    format: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { _id: false, strict: 'throw' },
)

const schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    type: { type: String, enum: types, required: true },
    description: { type: String, required: true },
    venue: { type: String, required: true },
    startAt: { type: Date, required: true },
    timeZone: { type: String, required: true },
    capacity: { type: Number, min: 1, default: null },
    waitlistEnabled: { type: Boolean, default: false },
    reservedSeats: { type: Number, default: 0, min: 0 },
    waiting: { type: Number, default: 0, min: 0 },
    sequence: { type: Number, default: 0 },
    audience: [{ type: String, enum: audiences, required: true }],
    status: { type: String, enum: statuses, default: 'draft', required: true },
    cover,
  },
  { timestamps: true, optimisticConcurrency: true, strict: 'throw' },
)
schema.index({ ownerId: 1, status: 1, startAt: 1 })
schema.index({ status: 1, startAt: 1 })
export const Event = model('Event', schema)
export type EventRecord = InstanceType<typeof Event>
