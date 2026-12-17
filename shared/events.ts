import { z } from 'zod'

export const types = ['Conference', 'Workshop', 'Fest', 'Panel discussion', 'Seminar'] as const
export const audiences = ['student', 'external'] as const
export const statuses = ['draft', 'published', 'closed'] as const
export const maxCoverBytes = 5 * 1024 * 1024
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp']

export const eventFields = z.strictObject({
  name: z.string().trim().min(1, 'Enter an event name.').max(120),
  type: z.enum(types),
  venue: z.string().trim().min(1, 'Enter the venue.').max(180),
  description: z.string().trim().min(1, 'Describe your event.').max(3000),
  startAt: z.iso.datetime(),
  timeZone: z
    .string()
    .max(64)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value })
        return true
      } catch {
        return false
      }
    }, 'Invalid event time zone.'),
  capacity: z.number().int().positive().max(1_000_000).nullable(),
  waitlistEnabled: z.boolean().default(false),
  audience: z
    .array(z.enum(audiences))
    .min(1, 'Choose who can register.')
    .max(2)
    .refine((values) => new Set(values).size === values.length, 'Duplicate participant type.'),
})
export const revision = z.strictObject({ revision: z.number().int().nonnegative() })
export const eventEdit = eventFields.extend(revision.shape)
export const discoveryQuery = z.strictObject({
  q: z.string().trim().max(80).optional(),
  type: z.enum(types).optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .transform(Number)
    .optional(),
  upcoming: z.literal('yes').optional(),
})
export type PublicListing = { events: EventDetails[]; hasNext: boolean }
export type EventFields = z.infer<typeof eventFields>
export type EventDetails = EventFields & {
  availability: 'open' | 'waitlist' | 'full' | 'closed'
  slug: string
  status: (typeof statuses)[number]
  coverUrl: string | null
}
export type ManagedEvent = EventDetails & {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
}
