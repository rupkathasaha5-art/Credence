import { gemini } from './feedback/analysis.js'
import express, { type ErrorRequestHandler } from 'express'
import { checkIns } from './checkin/router.js'
import { verification } from './certificates/verification.js'
import { requireUser } from './auth/session.js'
import { dashboard } from './reports/router.js'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { authRouter } from './auth/router.js'
import { assignments, invitations } from './staff/router.js'
import { eventRouter, publicEvents } from './events/router.js'
import { cloudinaryCovers } from './storage/cloudinary.js'
import { cloudinaryCertificates } from './storage/certificates.js'
import mongoose from 'mongoose'
import { resolve } from 'node:path'
import type { Config } from './config.js'

import { ticketMailer } from './registrations/tickets.js'

export function createApp(
  config: Config,
  serveClient = false,
  covers = cloudinaryCovers(config),
  mailer = ticketMailer(config),
  files = cloudinaryCertificates(config),
  analyze = gemini(config),
) {
  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      strictTransportSecurity: config.NODE_ENV === 'production',
      contentSecurityPolicy: {
        directives: {
          'worker-src': ["'self'", 'blob:'],
          'upgrade-insecure-requests': config.NODE_ENV === 'production' ? [] : null,
          'img-src': ["'self'", 'blob:', 'data:', 'https://res.cloudinary.com'],
        },
      },
    }),
  )
  app.use('/api', cookieParser(), express.json({ limit: '32kb' }))
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.get('origin') !== config.APP_ORIGIN) {
        res.status(403).json({ code: 'ORIGIN_DENIED', message: 'Request origin denied.' })
        return
      }
    }
    next()
  })
  app.use('/api/auth', authRouter(config))
  app.use('/api/verify', verification())
  app.get('/api/dashboard', requireUser(config, 'organizer'), dashboard)
  app.use('/api/check-in', checkIns(config))
  app.use('/api/assignments', assignments(config))
  app.use('/api/invitations', invitations(config))
  app.use('/api/events', eventRouter(config, covers, mailer, files, analyze))
  app.use('/api/public/events', publicEvents(covers, mailer))
  app.get('/api/health', (_req, res) => {
    const ready = mongoose.connection.readyState === 1
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' })
  })
  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Unknown API endpoint.' })
  })
  if (serveClient) {
    const root = resolve('dist/client')
    app.use(express.static(root))
    app.get('/{*path}', (_req, res) => res.sendFile(resolve(root, 'index.html')))
  }
  const handleErrors: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof mongoose.Error.VersionError) {
      res
        .status(409)
        .json({ code: 'EVENT_CONFLICT', message: 'Event changed. Reload and try again.' })
      return
    }
    if (['entity.parse.failed', 'entity.too.large', 'encoding.unsupported'].includes(error.type)) {
      res.status(error.status).json({ code: 'BAD_BODY', message: 'Invalid request body.' })
      return
    }
    res.status(500).json({ code: 'SERVER_ERROR', message: 'Please try again later.' })
  }
  app.use(handleErrors)
  return app
}
