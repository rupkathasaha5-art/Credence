import { Schema, model } from 'mongoose'
import { randomBytes } from 'node:crypto'

const eventId = { type: Schema.Types.ObjectId, required: true, ref: 'Event' } as const
const feedbackSchema = new Schema(
  {
    eventId,
    responseId: { type: String, unique: true, default: () => 'F' + randomBytes(6).toString('hex') },
    text: { type: String, required: true },
  },
  { timestamps: true, strict: 'throw' },
)
feedbackSchema.index({ eventId: 1, createdAt: 1 })
export const Feedback = model('Feedback', feedbackSchema)
export const Recap = model(
  'Recap',
  new Schema(
    {
      eventId: { ...eventId, unique: true },
      revision: { type: Number, required: true },
      narrative: { type: String, required: true },
      analyzed: { type: Number, default: 0 },
      themes: [{ _id: false, title: { type: String, required: true }, ids: [String] }],
    },
    { timestamps: true, strict: 'throw' },
  ),
)
