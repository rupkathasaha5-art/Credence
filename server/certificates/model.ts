import { Schema, model } from 'mongoose'
import { states } from '../../shared/certificates.js'
const eventId = { type: Schema.Types.ObjectId, ref: 'Event', required: true }
const templateSchema = new Schema(
  {
    eventId: { ...eventId, unique: true },
    title: { type: String, required: true },
    issuer: { type: String, required: true },
    message: { type: String, required: true },
    accent: { type: String, required: true },
    logoId: String,
    revision: { type: Number, required: true },
  },
  { strict: 'throw' },
)
export const CertificateTemplate = model('CertificateTemplate', templateSchema)

const certificateSchema = new Schema(
  {
    eventId,
    registrationId: {
      type: Schema.Types.ObjectId,
      ref: 'Registration',
      required: true,
      unique: true,
    },
    code: { type: String, unique: true, required: true, immutable: true },
    templateRevision: Number,
    publicId: String,
    issuedAt: Date,
    title: String,
    revokedAt: Date,
    state: { type: String, enum: states, required: true },
    claim: String,
    leaseUntil: Date,
    sentAt: Date,
  },
  { timestamps: true, strict: 'throw' },
)
certificateSchema.index({ eventId: 1, state: 1 })
export const Certificate = model('Certificate', certificateSchema)
