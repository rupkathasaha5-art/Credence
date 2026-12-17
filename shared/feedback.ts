import { z } from 'zod'
import type { Counts } from './reports.js'

export const feedbackInput = z.strictObject({ text: z.string().trim().min(1).max(1000) })
export const analysisInput = z.strictObject({ revision: z.int().nonnegative() })
export const recapInput = analysisInput.extend({ narrative: z.string().trim().min(1).max(3000) })
export type Evidence = { id: string; text: string }
export type EventRecap = {
  figures: Counts
  revision: number
  narrative: string
  themes: { title: string; evidence: Evidence[] }[]
  analyzed: number
}
