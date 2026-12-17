import { z } from 'zod'
const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}]+$/u)
export const branding = z.strictObject({
  title: line(60),
  issuer: line(70),
  message: line(110),
  accent: z.enum(['violet', 'coral', 'forest']),
})
export type Branding = z.infer<typeof branding>
export const defaults: Branding = {
  title: 'Certificate of Participation',
  issuer: 'Credence',
  message: 'In recognition of your participation in',
  accent: 'violet',
}
export const templateInput = branding.extend({
  revision: z.number().int().nonnegative(),
  removeLogo: z.boolean().optional(),
})
export type Template = Branding & { revision: number; hasLogo: boolean }
export const issueInput = z.strictObject({
  revision: z.number().int().nonnegative(),
  after: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
  registrationId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
})
export const states = [
  'processing',
  'generation-failed',
  'unsupported-text',
  'email-failed',
  'unconfigured',
  'sent',
  'revoked',
] as const
export type Recipient = {
  id: string
  name: string
  email: string
  issued: boolean
  state: (typeof states)[number] | 'ready' | 'interrupted'
}
export type CertificatePanelData = {
  template: Template
  recipients: Recipient[]
  storage: boolean
  email: boolean
}
export type Batch = { next: string | null }

export const verificationCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^CR-CERT-[A-F0-9]{32}$/)
export type Verification =
  | { status: 'invalid' | 'revoked' }
  | {
      status: 'valid'
      title: string
      recipient: string
      issuedAt: string
      event: { name: string; startAt: string; timeZone: string; venue: string }
    }
