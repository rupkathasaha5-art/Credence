import type { CookieOptions, Request, Response, RequestHandler } from 'express'
import jwt from 'jsonwebtoken'
import type { Config } from '../config.js'
import type { PublicUser, Role } from '../../shared/auth.js'
import { Session, User } from './models.js'

declare module 'express-serve-static-core' {
  interface Locals {
    user: PublicUser
  }
}

const issuer = 'credence'
const name = 'credence_session'
const hour = 3600

function options(config: Config): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: config.NODE_ENV === 'production', path: '/' }
}

export function publicUser(user: InstanceType<typeof User>): PublicUser {
  return { id: user._id.toString(), email: user.email, name: user.name, role: user.role }
}

function claims(req: Request, config: Config) {
  const token: unknown = req.cookies[name]
  if (typeof token !== 'string') return
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET, { issuer, algorithms: ['HS256'] })
    if (typeof decoded === 'string' || !decoded.jti || !decoded.sub || !decoded.exp) return
    if (![decoded.sub, decoded.jti].every((id) => /^[a-f0-9]{24}$/.test(id))) return
    return { _id: decoded.jti, userId: decoded.sub }
  } catch {
    return
  }
}

export async function endSession(req: Request, res: Response, config: Config) {
  const current = claims(req, config)
  if (current) await Session.deleteOne(current)
  res.clearCookie(name, options(config))
}

export async function beginSession(
  req: Request,
  res: Response,
  config: Config,
  user: PublicUser,
  remember = false,
) {
  const current = claims(req, config)
  if (current) await Session.deleteOne(current)
  const seconds = remember ? 30 * 24 * hour : 8 * hour
  const session = await Session.create({
    userId: user.id,
    expiresAt: new Date(Date.now() + seconds * 1000),
  })
  const token = jwt.sign({}, config.JWT_SECRET, {
    subject: user.id,
    jwtid: session._id.toString(),
    issuer,
    expiresIn: seconds,
    algorithm: 'HS256',
  })
  const cookie = options(config)
  if (remember) cookie.maxAge = seconds * 1000
  res.cookie(name, token, cookie)
}

export function requireUser(config: Config, role?: Role): RequestHandler {
  return async (req, res, next) => {
    const current = claims(req, config)
    const active = current && (await Session.exists({ ...current, expiresAt: { $gt: new Date() } }))
    const user = active && (await User.findById(current?.userId))
    if (!user) {
      res.status(401).json({ code: 'UNAUTHENTICATED', message: 'Sign in to continue.' })
      return
    }
    if (role && user.role !== role) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'You do not have access to this page.' })
      return
    }
    res.locals.user = publicUser(user)
    next()
  }
}
