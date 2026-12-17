import { Router, type Response } from 'express'
import { createHash, randomBytes } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { accept, invitation, invite, type StaffEntry } from '../../shared/staff.js'
import { User } from '../auth/models.js'
import { beginSession, publicUser, requireUser } from '../auth/session.js'
import { Event } from '../events/model.js'
import type { Config } from '../config.js'
import { Assignment } from './model.js'

const digest = (token: string) => createHash('sha256').update(token).digest('hex')
function duplicate(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 11000
}
function unavailable(res: Response) {
  res
    .status(410)
    .json({
      code: 'INVALID_INVITE',
      message: 'This invitation expired, was cancelled or has already been used.',
    })
}
function entry(item: InstanceType<typeof Assignment>): StaffEntry {
  return {
    id: item._id.toString(),
    email: item.email,
    status: item.userId
      ? 'active'
      : item.expiresAt && item.expiresAt.getTime() > Date.now()
        ? 'pending'
        : 'expired',
  }
}

// Mounted after eventRouter has verified the organizer and loaded the owned event.
export function manageStaff() {
  const router = Router()
  router.get('/', async (_req, res) => {
    const rows = await Assignment.find({ eventId: res.locals.event._id }).sort({ createdAt: 1 })
    res.json({ staff: rows.map(entry) })
  })
  router.post('/', async (req, res) => {
    const event = res.locals.event
    const input = invite.safeParse(req.body)
    if (!input.success)
      return void res
        .status(400)
        .json({ code: 'INVALID_EMAIL', message: 'Enter a valid staff email address.' })
    if (event.status === 'closed')
      return void res.status(409).json({ code: 'EVENT_CLOSED', message: 'This event is closed.' })
    const { email } = input.data
    if (await User.exists({ email, role: 'organizer' }))
      return void res
        .status(409)
        .json({
          code: 'ROLE_CONFLICT',
          message: 'Use a staff email instead of an organizer account.',
        })
    const token = randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 24 * 60 * 60_000)
    try {
      const row = await Assignment.create({
        eventId: event._id,
        email,
        digest: digest(token),
        expiresAt,
      })
      res.status(201).json({ member: entry(row), token })
    } catch (error) {
      if (!duplicate(error)) throw error
      res
        .status(409)
        .json({
          code: 'ALREADY_ASSIGNED',
          message:
            'This address is already listed. Remove the old invitation before inviting again.',
        })
    }
  })
  router.delete('/:assignmentId', async (req, res) => {
    const id = req.params.assignmentId
    if (
      !mongoose.isObjectIdOrHexString(id) ||
      !(await Assignment.findOneAndDelete({ _id: id, eventId: res.locals.event._id }))
    ) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Staff entry unavailable.' })
      return
    }
    res.sendStatus(204)
  })
  return router
}

export function invitations(config: Config) {
  const router = Router()
  router.use(
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 30,
      skipSuccessfulRequests: true,
      message: { code: 'RATE_LIMIT', message: 'Too many attempts. Try again in 15 minutes.' },
    }),
  )
  router.post('/inspect', async (req, res) => {
    const parsed = invitation.safeParse(req.body)
    if (!parsed.success) return unavailable(res)
    const row = await Assignment.findOne({
      digest: digest(parsed.data.token),
      expiresAt: { $gt: new Date() },
    })
    if (!row) return unavailable(res)
    const event = await Event.findOne({ _id: row.eventId, status: { $ne: 'closed' } })
    if (!event) return unavailable(res)
    res.json({
      email: row.email,
      eventName: event.name,
      existing: !!(await User.exists({ email: row.email })),
    })
  })
  router.post('/accept', async (req, res) => {
    const parsed = accept.safeParse(req.body)
    if (!parsed.success)
      return void res
        .status(400)
        .json({ code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message })
    const { token, name, password } = parsed.data
    const key = digest(token)
    const row = await Assignment.findOne({ digest: key, expiresAt: { $gt: new Date() } })
    if (!row || !(await Event.exists({ _id: row.eventId, status: { $ne: 'closed' } })))
      return unavailable(res)
    const user = await User.findOne({ email: row.email }).select('+passwordHash')
    if (user && (user.role !== 'staff' || !(await bcrypt.compare(password, user.passwordHash)))) {
      res
        .status(403)
        .json({ code: 'INVALID_CREDENTIALS', message: 'Check your existing staff password.' })
      return
    }
    if (!user && !name)
      return void res.status(400).json({ code: 'NAME_REQUIRED', message: 'Enter your full name.' })
    const newUser = !user
      ? new User({
          email: row.email,
          name,
          role: 'staff',
          passwordHash: await bcrypt.hash(password, 12),
        })
      : undefined
    const identity = publicUser(user ?? newUser!)
    // Claim once, after validating credentials. Revocation or a competing claim invalidates the match.
    const claimed = await Assignment.findOneAndUpdate(
      { _id: row._id, digest: key, expiresAt: { $gt: new Date() } },
      { $set: { userId: identity.id }, $unset: { digest: 1, expiresAt: 1 } },
    )
    if (!claimed) return unavailable(res)
    if (newUser) {
      try {
        await newUser.save()
      } catch (error) {
        await Assignment.updateOne(
          { _id: row._id, userId: newUser._id },
          { $unset: { userId: 1 }, $set: { digest: key, expiresAt: row.expiresAt } },
        )
        if (!duplicate(error)) throw error
        res
          .status(409)
          .json({
            code: 'ACCOUNT_EXISTS',
            message: 'Refresh and use your existing staff password.',
          })
        return
      }
    }
    await beginSession(req, res, config, identity)
    res.json({ user: identity })
  })
  return router
}

export function assignments(config: Config) {
  const router = Router()
  router.use(requireUser(config, 'staff'))
  router.get(['/', '/:eventId'], async (req, res) => {
    const id = req.params.eventId
    const ids = await Assignment.distinct('eventId', { userId: res.locals.user.id })
    const events = await Event.find({
      _id: { $in: id ? ids.filter((value) => value.toString() === id) : ids },
      status: 'published',
    })
      .select('name startAt timeZone venue')
      .sort({ startAt: 1 })
    const desks = events.map(({ _id, name, startAt, timeZone, venue }) => ({
      id: _id.toString(),
      name,
      startAt,
      timeZone,
      venue,
    }))
    if (id && !desks.length)
      return void res
        .status(404)
        .json({ code: 'NO_DESK', message: 'This desk is no longer available.' })
    res.json(id ? { desk: desks[0] } : { desks })
  })
  return router
}
