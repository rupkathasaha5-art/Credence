import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { login, signup } from '../../shared/auth.js'
import type { Config } from '../config.js'
import { User } from './models.js'
import { beginSession, endSession, publicUser, requireUser } from './session.js'

const cost = 12
// Unknown accounts take the same password comparison path.
const dummyHash = bcrypt.hash(randomBytes(32).toString('hex'), cost)

export function authRouter(config: Config) {
  const router = Router()
  const limit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { code: 'RATE_LIMIT', message: 'Too many attempts. Try again in 15 minutes.' },
  })

  router.post('/register', limit, async (req, res) => {
    const parsed = signup.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ code: 'INVALID_SIGNUP', message: parsed.error.issues[0]?.message })
      return
    }
    const { name, email, password } = parsed.data
    let user
    try {
      user = await User.create({
        name,
        email,
        passwordHash: await bcrypt.hash(password, cost),
        role: 'organizer',
      })
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        res
          .status(409)
          .json({
            code: 'DUPLICATE_EMAIL',
            message: 'That email is already registered. Sign in instead.',
          })
        return
      }
      throw error
    }
    const identity = publicUser(user)
    await beginSession(req, res, config, identity)
    res.status(201).json({ user: identity })
  })

  router.post('/login', limit, async (req, res) => {
    const parsed = login.safeParse(req.body)
    if (!parsed.success) {
      res
        .status(400)
        .json({ code: 'INVALID_LOGIN', message: 'Check your email address and password.' })
      return
    }
    const { email, password, rememberMe } = parsed.data
    const user = await User.findOne({ email }).select('+passwordHash')
    const matches = await bcrypt.compare(password, user?.passwordHash ?? (await dummyHash))
    if (!matches || !user) {
      res
        .status(401)
        .json({ code: 'INVALID_CREDENTIALS', message: 'Incorrect email address or password.' })
      return
    }
    const identity = publicUser(user)
    await beginSession(req, res, config, identity, rememberMe)
    res.json({ user: identity })
  })

  router.get('/me', requireUser(config), (_req, res) => {
    res.json({ user: res.locals.user })
  })

  router.post('/logout', async (req, res) => {
    await endSession(req, res, config)
    res.status(204).end()
  })

  return router
}
