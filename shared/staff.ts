import { z } from 'zod'
import { signup } from './auth.js'

export const invite = signup.pick({ email: true })
export const invitation = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) })
export const accept = invitation.extend({
  name: signup.shape.name.optional(),
  password: signup.shape.password,
})
export type StaffEntry = { id: string; email: string; status: 'pending' | 'active' | 'expired' }
export type Desk = { id: string; name: string; startAt: string; timeZone: string; venue: string }
export type InviteInfo = { email: string; existing: boolean; eventName: string }
