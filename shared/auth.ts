import { z } from 'zod'

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'))
const password = z
  .string()
  .min(1, 'Enter your password.')
  .max(72, 'Use at most 72 bytes.')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 bytes.')

export const signup = z.strictObject({
  name: z.string().trim().min(2, 'Enter your full name.').max(80),
  email,
  password: password.refine((value) => value.trim().length >= 12, 'Use at least 12 characters.'),
})
export const login = z.strictObject({
  email,
  password,
  rememberMe: z.boolean().default(false),
})
export const userRole = z.enum(['organizer', 'staff'])
export type Role = z.infer<typeof userRole>
export type PublicUser = { id: string; name: string; email: string; role: Role }
export type Identity = { user: PublicUser }
