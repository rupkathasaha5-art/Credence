import { z } from 'zod'
import type { ManagedEvent } from './events.js'
export const rosterFilter = z.strictObject({
  q: z.string().trim().max(100).optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,5}$/)
    .transform(Number)
    .optional(),
  attendance: z.enum(['in', 'out']).optional(),
})
export type Counts = {
  registered: number
  checkedIn: number
  notCheckedIn: number
  student: number
  external: number
  issued: number
  attendance: number
  eligible: number
  feedback: number
}
export type Summary = Pick<
  ManagedEvent,
  'id' | 'name' | 'startAt' | 'timeZone' | 'status' | 'type' | 'capacity'
> &
  Counts & { remaining: number | null; filled: number | null; staff: number; upcoming: boolean }
export type Point = { bucket: number; registered: number; checkedIn: number }
export type Report = {
  events: Summary[]
  totals: Counts & { active: number; upcoming: number }
  series: Point[]
  activity: { id: string; name: string; kind: 'registration' | 'arrival'; at: string }[]
}
export type Roster = {
  total: number
  hasNext: boolean
  rows: {
    id: string
    name: string
    type: string
    email: string
    ending: string | null
    at: string | null
    eligible: boolean
    issued: boolean
    revoked: boolean
  }[]
}
