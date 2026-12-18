import { z } from 'zod'
import type { Desk } from './staff.js'
export const sources = ['camera', 'manual'] as const
export const scan = z.strictObject({
  code: z
    .string()
    .trim()
    .max(80)
    .toUpperCase()
    .transform((value) => value.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^CR[A-F0-9]{24}$/))
    .transform((value) => 'CR-' + value.slice(2).match(/.{4}/g)!.join('-')),
  source: z.enum(sources),
  operatorId: z.string().min(1).max(64).optional(),
})
export type ScanResult =
  | { status: 'accepted' | 'used'; name: string; type: string; at: string }
  | { status: 'invalid' | 'wrong-event' }
export type DeskView = {
  desk: Desk
  total: number
  registered: number
  notCheckedIn: number
  percent: number
  recent: { name: string; at: string; id: string; ending: string }[]
}
