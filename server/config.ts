import { z } from 'zod'

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_ORIGIN: z.url({ protocol: /^https?$/ }).refine((value) => new URL(value).origin === value),
    MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
    JWT_SECRET: z.string().trim().min(32),
    AI_MODEL: z.string().trim().optional(),
    AI_API_KEY: z.string().trim().optional(),
    SMTP_HOST: z.string().trim().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.union([z.email(), z.literal('')]).optional(),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.APP_ORIGIN.startsWith('https://'), {
    path: ['APP_ORIGIN'],
    message: 'Production requires HTTPS',
  })

export type Config = z.infer<typeof schema>

export function readConfig(source: NodeJS.ProcessEnv): Config {
  const parsed = schema.safeParse(source)
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.'))
    throw new Error('Check configuration for ' + fields.join(', '))
  }
  return parsed.data
}
