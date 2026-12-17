import { randomBytes } from 'node:crypto'
import express, { Router, type Response } from 'express'
import { fileTypeFromBuffer } from 'file-type'
import mongoose from 'mongoose'
import {
  eventEdit,
  discoveryQuery,
  eventFields,
  imageTypes,
  maxCoverBytes,
  revision,
  type EventDetails,
  type ManagedEvent,
} from '../../shared/events.js'
import { requireUser } from '../auth/session.js'
import { manageStaff } from '../staff/router.js'
import type { Config } from '../config.js'
import type { CoverStore } from '../storage/cloudinary.js'
import { Event, type EventRecord } from './model.js'

declare module 'express-serve-static-core' {
  interface Locals {
    event: EventRecord
  }
}

function details(record: EventRecord, store?: CoverStore): EventDetails {
  const {
    name,
    type,
    startAt,
    timeZone,
    description,
    venue,
    capacity,
    audience,
    status,
    slug,
    cover,
  } = record
  return {
    name,
    type,
    startAt: startAt.toISOString(),
    timeZone,
    description,
    venue,
    capacity: capacity ?? null,
    audience,
    status,
    slug,
    coverUrl: cover && store ? store.url(cover) : null,
  }
}
function managed(event: EventRecord, store?: CoverStore): ManagedEvent {
  return {
    ...details(event, store),
    id: event._id.toString(),
    revision: event.__v,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  }
}
function missing(res: Response) {
  res.status(404).json({ code: 'EVENT_NOT_FOUND', message: 'Event unavailable.' })
}
function conflict(res: Response) {
  res.status(409).json({
    code: 'EVENT_CONFLICT',
    message: 'This event changed or is closed. Reload to see its current status.',
  })
}
function invalid(res: Response, message = 'Check the event fields.') {
  res.status(400).json({ code: 'INVALID_EVENT', message })
}

export function publicEvents(store?: CoverStore) {
  const router = Router()
  router.get('/', async (req, res) => {
    const parsed = discoveryQuery.safeParse(req.query)
    if (!parsed.success) return invalid(res, 'Check your event search filters.')
    const { q, type, page = 1, upcoming } = parsed.data
    const limit = upcoming ? 3 : 12
    const term = q && new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    const rows = await Event.find({
      status: 'published',
      ...(upcoming && { startAt: { $gte: new Date() } }),
      ...(type && { type }),
      ...(term && { $or: [{ name: term }, { venue: term }] }),
    })
      .sort({ startAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit + 1)
    res.json({
      events: rows.slice(0, limit).map((row) => details(row, store)),
      hasNext: rows.length > limit,
    })
  })
  router.post('/:slug/registrations', async (req, res) => {
    const event = await Event.findOne({ slug: req.params.slug }).select('status')
    if (!event || event.status === 'draft') return missing(res)
    if (event.status === 'closed') {
      res.status(409).json({ code: 'EVENT_CLOSED', message: 'This event is closed.' })
      return
    }
    // Registration and seat allocation arrive together in M5.
    res
      .status(503)
      .json({ code: 'REGISTRATION_UNAVAILABLE', message: 'Registration is not available yet.' })
  })
  router.get('/:slug', async (req, res) => {
    const event = await Event.findOne({
      slug: req.params.slug,
      status: { $in: ['published', 'closed'] },
    })
    if (!event) return missing(res)
    res.json({ event: details(event, store) })
  })
  return router
}

export function eventRouter(config: Config, store?: CoverStore) {
  const router = Router()
  router.use(requireUser(config, 'organizer'))
  router.param('id', async (_req, res, next, id: string) => {
    if (!mongoose.isObjectIdOrHexString(id)) return missing(res)
    const event = await Event.findOne({ _id: id, ownerId: res.locals.user.id })
    if (!event) return missing(res)
    res.locals.event = event
    next()
  })
  router.use('/:id/staff', manageStaff())
  router.get('/', async (_req, res) => {
    const events = await Event.find({ ownerId: res.locals.user.id }).sort({ startAt: 1 })
    res.json({ events: events.map((event) => managed(event, store)) })
  })
  router.post('/', async (req, res) => {
    const parsed = eventFields.safeParse(req.body)
    if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message)
    const event = await Event.create({
      ...parsed.data,
      ownerId: res.locals.user.id,
      slug: randomBytes(16).toString('hex'),
    })
    res.status(201).json({ event: managed(event, store) })
  })
  router.get('/:id', (_req, res) => {
    res.json({ event: managed(res.locals.event, store) })
  })
  router.patch('/:id', async (req, res) => {
    const parsed = eventEdit.safeParse(req.body)
    if (!parsed.success) return invalid(res, parsed.error.issues[0]?.message)
    const { revision, ...changes } = parsed.data
    const event = res.locals.event
    if (event.status === 'closed' || event.__v !== revision) return conflict(res)
    event.set(changes)
    await event.save()
    res.json({ event: managed(event, store) })
  })
  for (const [action, from, to] of [
    ['publish', 'draft', 'published'],
    ['close', 'published', 'closed'],
  ] as const) {
    router.post('/:id/' + action, async (req, res) => {
      const parsed = revision.safeParse(req.body)
      if (!parsed.success) return invalid(res)
      const event = res.locals.event
      if (event.status !== from || event.__v !== parsed.data.revision) return conflict(res)
      event.status = to
      await event.save()
      res.json({ event: managed(event, store) })
    })
  }

  router.post(
    '/:id/cover',
    express.raw({ type: imageTypes, limit: maxCoverBytes, inflate: false }),
    async (req, res) => {
      const event = res.locals.event
      if (event.status === 'closed' || req.get('If-Match') !== '"' + event.__v + '"')
        return conflict(res)
      const file = Buffer.isBuffer(req.body)
        ? await fileTypeFromBuffer(req.body).catch(() => undefined)
        : undefined
      if (!file || !imageTypes.includes(file.mime) || file.mime !== req.get('Content-Type')) {
        return invalid(res, 'Choose a JPEG, PNG or WebP image up to 5 MB.')
      }
      if (!store) {
        res.status(503).json({
          code: 'STORAGE_UNAVAILABLE',
          message: 'Cloudinary is not configured. Remove the cover to continue.',
        })
        return
      }
      const previous = event.cover?.publicId
      const uploaded = await store.upload(event._id.toString(), req.body).catch(() => null)
      if (!uploaded) {
        res.status(502).json({
          code: 'UPLOAD_FAILED',
          message: 'Cover upload failed. Retry or remove the cover.',
        })
        return
      }
      const cleanUp = (publicId: string) =>
        store.remove(publicId).catch(() => console.error('Cloudinary cover cleanup failed.'))
      try {
        event.set('cover', uploaded)
        await event.save()
      } catch (error) {
        if (error instanceof mongoose.Error.VersionError) await cleanUp(uploaded.publicId)
        throw error
      }
      if (previous) await cleanUp(previous)
      res.json({ event: managed(event, store) })
    },
  )
  return router
}
