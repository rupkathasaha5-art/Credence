import { Schema, model } from 'mongoose'

const schema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    email: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    digest: { type: String, select: false, unique: true, sparse: true },
    expiresAt: Date,
  },
  { timestamps: true },
)
schema.index({ eventId: 1, email: 1 }, { unique: true })
schema.index(
  { userId: 1, eventId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: 'objectId' } } },
)
export const Assignment = model('Assignment', schema)
