import { Schema, model } from 'mongoose'
import { userRole } from '../../shared/auth.js'

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: userRole.options, required: true },
  },
  { timestamps: true },
)

const sessionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 },
})

export const User = model('User', userSchema)
export const Session = model('Session', sessionSchema)
 