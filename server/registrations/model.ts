import { Schema, model } from 'mongoose'
import { audiences } from '../../shared/events.js'

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, required: true, ref: 'Event' },
    name: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    organization: String,
    type: { type: String, enum: audiences, required: true },
    status: { type: String, enum: ['confirmed', 'waitlisted'], required: true },
    sequence: { type: Number, required: true },
    statusDigest: { type: String, select: false },
    confirmedAt: Date,
  },
  { timestamps: true, strict: 'throw' },
)
schema.index({ eventId: 1, email: 1 }, { unique: true })
schema.index({ eventId: 1, status: 1, sequence: 1 })
schema.index({ statusDigest: 1 }, { unique: true, sparse: true })
export const Registration = model('Registration', schema)
