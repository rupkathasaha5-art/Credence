import { z } from 'zod'
import { audiences } from './events.js'
import { signup } from './auth.js'

export const registrationInput = z.strictObject({
  name: signup.shape.name,
  email: signup.shape.email,
  type: z.enum(audiences),
  organization: z.string().trim().max(160).optional(),
  joinWaitlist: z.boolean().default(false),
})
export type RegistrationResult =
  { status: 'confirmed' } | { status: 'waitlisted'; position: number; statusKey: string }
export type WaitingEntry = {
  id: string
  name: string
  email: string
  type: (typeof audiences)[number]
  position: number
}
export type Queue = { entries: WaitingEntry[]; canPromote: boolean }
