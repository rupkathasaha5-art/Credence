import { Schema, model } from 'mongoose'
import { sources } from '../../shared/checkin.js'
const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true },
    operatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    source: { type: String, enum: sources, required: true },
    at: { type: Date, required: true, default: Date.now },
  },
  { strict: 'throw' },
)
schema.index({ eventId: 1, registrationId: 1 }, { unique: true })
schema.index({ eventId: 1, at: -1 })
export const CheckIn = model('CheckIn', schema)
