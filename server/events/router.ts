import { collectFeedback, manageFeedback } from '../feedback/router.js'
import type { Analyze } from '../feedback/analysis.js'
import type { Mailer } from '../registrations/tickets.js'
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
import { registrations, waitlist, availability } from '../registrations/router.js'
import type { Config } from '../config.js'
import type { CoverStore } from '../storage/cloudinary.js'
import { Event, type EventRecord } from './model.js'
import { certificates } from '../certificates/router.js'
import type { CertificateStore } from '../storage/certificates.js'
import { eventReport, roster } from '../reports/router.js'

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
    waitlistEnabled: record.waitlistEnabled,
    availability: availability(record),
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

export function publicEvents(store?: CoverStore, mailer?: Mailer) {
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
  router.use(collectFeedback())
  router.use('/:slug/registrations', registrations(mailer))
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

export function eventRouter(
  config: Config,
  store?: CoverStore,
  mailer?: Mailer,
  files?: CertificateStore,
  analyze?: Analyze,
) {
  const router = Router()
  router.use(requireUser(config, 'organizer'))
  router.param('id', async (_req, res, next, id: string) => {
    if (!mongoose.isObjectIdOrHexString(id)) return missing(res)
    const event = await Event.findOne({ _id: id, ownerId: res.locals.user.id })
    if (!event) return missing(res)
    res.locals.event = event
    next()
  })
  router.use('/:id', manageFeedback(analyze))
  router.use('/:id/staff', manageStaff())
  router.use('/:id/certificates', certificates(config.APP_ORIGIN, files, mailer))
  router.get('/:id/report', eventReport)
  router.get('/:id/registrations', roster)
  router.use('/:id/waitlist', waitlist(mailer))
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
    const updated = await Event.findOneAndUpdate(
      {
        _id: event._id,
        ownerId: res.locals.user.id,
        __v: revision,
        status: { $ne: 'closed' },
        ...(changes.capacity === null
          ? {}
          : { reservedSeats: { $not: { $gt: changes.capacity } } }),
      },
      { $set: changes, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
    if (!updated) {
      if (changes.capacity !== null && event.reservedSeats > changes.capacity)
        return invalid(res, 'Capacity cannot be lower than the number of confirmed attendees.')
      return conflict(res)
    }
    res.json({ event: managed(updated, store) })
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
