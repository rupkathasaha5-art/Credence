import { createRequire } from 'node:module'
import { PNG } from 'pngjs'
import type { Mailer } from '../server/registrations/tickets.js'
import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../server/app.js'
import { Session, User } from '../server/auth/models.js'
import type { Config } from '../server/config.js'
import { Event } from '../server/events/model.js'
import { Registration } from '../server/registrations/model.js'
import { CheckIn } from '../server/checkin/model.js'
import { Certificate, CertificateTemplate } from '../server/certificates/model.js'
import { defaults } from '../shared/certificates.js'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { Assignment } from '../server/staff/model.js'
import { maxCoverBytes, type ManagedEvent } from '../shared/events.js'
import type { Cover, CoverStore } from '../server/storage/cloudinary.js'

import type { Analyze } from '../server/feedback/analysis.js'
import { Feedback, Recap } from '../server/feedback/model.js'
const analyze = vi.fn<Analyze>()
const mail = vi.fn<Mailer>(async () => undefined)
const files = new Map<string, Buffer>()
const assets = {
  put: vi.fn(async (id: string, bytes: Buffer) => {
    files.set(id, bytes)
  }),
  read: async (id: string) => files.get(id)!,
  remove: async (id: string) => {
    files.delete(id)
  },
}
const jsQR: typeof import('jsqr').default = createRequire(import.meta.url)('jsqr')
const origin = 'http://localhost:5173'
const fields = {
  name: 'Design for everyone',
  description: 'A workshop for students and guests.',
  venue: 'Main auditorium',
  startAt: '2030-05-05T04:00:00.000Z',
  timeZone: 'Asia/Kolkata',
  capacity: 50,
  audience: ['student', 'external'],
  type: 'Workshop',
}
const cover: Cover = { publicId: 'covers/first', width: 1, height: 1, version: 1, format: 'png' }
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const store: CoverStore = {
  upload: vi.fn(async () => cover),
  url: (asset) => 'https://res.cloudinary.com/example/image/upload/' + asset.publicId + '.png',
  remove: vi.fn(async () => undefined),
}
let db: MongoMemoryReplSet
let config: Config
let app: ReturnType<typeof createApp>
let owner: string
let other: string
let staff: string

async function account(name: string) {
  const response = await request(app)
    .post('/api/auth/register')
    .set('Origin', origin)
    .send({ name, email: name + '@example.org', password: randomBytes(20).toString('hex') })
    .expect(201)
  return response.get('Set-Cookie')![0]!.split(';')[0]!
}
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  config = {
    APP_ORIGIN: origin,
    PORT: 4000,
    MONGODB_URI: db.getUri(),
    JWT_SECRET: randomBytes(32).toString('hex'),
    NODE_ENV: 'test',
  }
  await mongoose.connect(config.MONGODB_URI)
  await Promise.all([
    Feedback.init(),
    Recap.init(),
    User.init(),
    Session.init(),
    Event.init(),
    Assignment.init(),
    Registration.init(),
    CheckIn.init(),
    Certificate.init(),
    CertificateTemplate.init(),
  ])
  app = createApp(config, false, store, mail, assets, analyze)
  owner = await account('owner')
  other = await account('other')
  staff = await account('crew')
  await User.updateOne({ email: 'crew@example.org' }, { role: 'staff' })
})
afterAll(async () => {
  await mongoose.disconnect()
  await db?.stop()
})
function post(path: string, cookie = owner) {
  return request(app)
    .post('/api/events' + path)
    .set('Origin', origin)
    .set('Cookie', cookie)
}
async function create(): Promise<ManagedEvent> {
  const result = await post('').send(fields).expect(201)
  return result.body.event
}
function edit(event: ManagedEvent, name: string, cookie = owner) {
  return request(app)
    .patch('/api/events/' + event.id)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .send({ ...fields, name, revision: event.revision })
}
function upload(event: ManagedEvent, data: Buffer, cookie = owner) {
  return post('/' + event.id + '/cover', cookie)
    .set('Content-Type', 'image/png')
    .set('If-Match', '"' + event.revision + '"')
    .send(data)
}

describe('public registration', () => {
  const data = { name: 'Alex Doe', type: 'student', email: 'student@example.org' }
  async function publish(
    capacity: number | null,
    waitlistEnabled = false,
    audience = ['student', 'external'],
  ): Promise<ManagedEvent> {
    const draft = (
      await post('')
        .send({ ...fields, capacity, waitlistEnabled, audience })
        .expect(201)
    ).body.event
    return (
      await post('/' + draft.id + '/publish')
        .send({ revision: draft.revision })
        .expect(200)
    ).body.event
  }
  function submit(event: ManagedEvent, values = {}) {
    return request(app)
      .post('/api/public/events/' + event.slug + '/registrations')
      .set('Origin', origin)
      .send({ ...data, ...values })
  }
  it('validates both types, limits duplicate emails per event and rejects private or closed events', async () => {
    const event = await publish(null)
    const first = (await submit(event).expect(201)).body
    expect(first).toMatchObject({ status: 'confirmed', delivery: 'sent', email: data.email })
    await submit(event, { email: ' STUDENT@example.org ' }).expect(409)
    const guest = (
      await submit(event, {
        email: 'guest@example.org',
        type: 'external',
        organization: 'Example College',
      }).expect(201)
    ).body
    expect(guest.status).toBe('confirmed')
    expect(guest.code).not.toBe(first.code)
    expect(guest.qr).not.toBe(first.qr)
    for (const invalid of [
      { email: 'no' },
      { name: '  ' },
      { type: 'staff' },
      { status: 'confirmed' },
      { email: { $ne: '' } },
    ])
      await submit(event, invalid).expect(400)
    const otherEvent = await publish(1, false, ['student'])
    await submit(otherEvent, { type: 'external' }).expect(400)
    await submit(otherEvent).expect(201)
    await submit(await create()).expect(404)
    await post('/' + event.id + '/close')
      .send({ revision: event.revision })
      .expect(200)
    await submit(event, { email: 'late@example.org' }).expect(409)
    expect(await Registration.countDocuments({ eventId: event.id })).toBe(2)
    const details = await request(app).get('/api/public/events/' + event.slug)
    expect(details.text).not.toContain(data.email)
  })
  it('decodes the emailed PNG and retries failed delivery once with the same private ticket', async () => {
    const event = await publish(1)
    mail.mockClear().mockRejectedValueOnce(new Error('SMTP unavailable'))
    const receipt = (await submit(event).expect(201)).body
    expect(receipt.delivery).toBe('failed')
    expect(receipt.code).toMatch(/^CR(-[A-F0-9]{4}){6}$/)
    const retry = (slug: string, body: object = { statusKey: receipt.statusKey }) =>
      request(app)
        .post('/api/public/events/' + slug + '/registrations/retry')
        .set('Origin', origin)
        .send(body)
    await retry((await publish(1)).slug).expect(404)
    await retry(event.slug, { statusKey: receipt.statusKey, email: 'other@example.org' }).expect(
      400,
    )
    await retry(event.slug, { statusKey: receipt.code }).expect(400)
    const results = await Promise.all([retry(event.slug), retry(event.slug)])
    for (const result of results) expect(result.body.code).toBe(receipt.code)
    await retry(event.slug).expect(200, { ...receipt, delivery: 'sent' })
    expect(mail).toHaveBeenCalledTimes(2)
    const message = mail.mock.calls[1]![0]
    expect(message.to).toBe(data.email)
    for (const field of [
      fields.name,
      fields.venue,
      data.name,
      receipt.code,
      'May 5, 2030',
      '9:30 AM',
    ])
      expect(message.text).toContain(field)
    expect(message.text).not.toContain(receipt.statusKey)
    const png = message.attachments[0]!.content
    expect(receipt.qr).toBe('data:image/png;base64,' + png.toString('base64'))
    const { width, height, data: pixels } = PNG.sync.read(png)
    expect(jsQR(new Uint8ClampedArray(pixels), width, height)?.data).toBe(receipt.code)
    const stored = await Registration.findOne({ eventId: event.id }).select('+statusDigest').lean()
    expect(stored?.ticketCode).toBe(receipt.code)
    expect(JSON.stringify(stored)).not.toContain(receipt.statusKey)
    expect(JSON.stringify(stored)).not.toContain(png.toString('base64'))
  })
  it('shares scoped report figures, excludes waitlists and no-shows and gates eligibility on closure', async () => {
    const get = (path: string, cookie = owner) =>
      request(app)
        .get('/api' + path)
        .set('Cookie', cookie)
    await get('/dashboard', staff).expect(403)
    await request(app).get('/api/dashboard').expect(401)
    expect((await get('/dashboard', other).expect(200)).body).toMatchObject({
      events: [],
      totals: { registered: 0, attendance: 0 },
    })
    const event = await publish(2, true)
    const path = '/events/' + event.id
    const report = async () => (await get(path + '/report').expect(200)).body
    expect((await report()).totals).toMatchObject({
      attendance: 0,
      registered: 0,
      checkedIn: 0,
      notCheckedIn: 0,
    })
    for (const route of ['/report', '/registrations']) {
      await get(path + route, other).expect(404)
      await get(path + route, staff).expect(403)
    }
    const ticket = (await submit(event).expect(201)).body
    await submit(event, {
      name: 'Visiting Guest',
      email: 'visitor@example.org',
      type: 'external',
    }).expect(201)
    await submit(event, { email: 'waiting@example.org', joinWaitlist: true }).expect(201)
    const scan = () =>
      request(app)
        .post('/api/check-in/' + event.id)
        .set('Origin', origin)
        .set('Cookie', owner)
        .send({ source: 'manual', code: ticket.code })
    await scan().expect(201)
    await scan().expect(200)
    const list = async (query = '') => (await get(path + '/registrations' + query).expect(200)).body
    expect((await list()).rows[0].eligible).toBe(false)
    expect((await report()).totals).toMatchObject({
      registered: 2,
      checkedIn: 1,
      notCheckedIn: 1,
      student: 1,
      external: 1,
      attendance: 50,
      eligible: 0,
    })
    await post('/' + event.id + '/close')
      .send({ revision: event.revision })
      .expect(200)
    const row = await Registration.findOne({ eventId: event.id, email: data.email }).orFail()
    await mongoose.connection
      .collection('certificates')
      .insertOne({ eventId: row.eventId, registrationId: row._id, issuedAt: new Date() })
    const summary = await report()
    expect(summary.totals).toMatchObject({ eligible: 1, issued: 1, attendance: 50 })
    const home = (await get('/dashboard').expect(200)).body
    expect(home.events).toContainEqual(summary.events[0])
    expect(home.activity.some((item: { kind: string }) => item.kind === 'arrival')).toBe(true)
    expect(home.series.some((item: { checkedIn: number }) => item.checkedIn === 1)).toBe(true)
    expect(JSON.stringify(home)).not.toContain(ticket.code)
    const people = await list()
    expect(people).toMatchObject({
      total: 2,
      rows: [
        { eligible: true, issued: true, at: expect.any(String) },
        { eligible: false, issued: false, at: null },
      ],
    })
    expect(JSON.stringify(people)).not.toContain(ticket.code)
    expect((await list('?attendance=out&q=VISITOR')).total).toBe(1)
    expect(await list('?attendance=out')).toMatchObject({
      total: 1,
      rows: [{ name: 'Visiting Guest', at: null }],
    })
    expect(await list('?attendance=in')).toMatchObject({
      total: 1,
      rows: [{ name: data.name, at: expect.any(String) }],
    })
    expect((await list('?q=.*')).total).toBe(0)
    await get(path + '/registrations?page=0').expect(400)
  })
  it('pages confirmed attendees and groups event-day arrivals by local hour', async () => {
    const event = await publish(null)
    const eventId = new mongoose.Types.ObjectId(event.id)
    const records = await Registration.insertMany(
      Array.from({ length: 21 }, (_, i) => ({
        eventId,
        name: 'Guest ' + i,
        email: 'guest' + i + '@example.org',
        type: 'external',
        status: 'confirmed',
        sequence: i + 1,
        confirmedAt: new Date('2030-05-04T23:30:00Z'),
      })),
    )
    await CheckIn.create({
      eventId,
      registrationId: records[0]!._id,
      operatorId: new mongoose.Types.ObjectId(),
      source: 'camera',
      at: new Date(fields.startAt),
    })
    const get = async (route: string) =>
      (
        await request(app)
          .get('/api/events/' + event.id + route)
          .set('Cookie', owner)
          .expect(200)
      ).body
    expect((await get('/report')).series).toEqual([
      { bucket: 5, registered: 21, checkedIn: 0 },
      { bucket: 9, registered: 0, checkedIn: 1 },
    ])
    expect(await get('/registrations')).toMatchObject({ total: 21, hasNext: true })
    expect(await get('/registrations?attendance=out')).toMatchObject({ total: 20, hasNext: false })
    expect(await get('/registrations?page=2')).toMatchObject({
      total: 21,
      hasNext: false,
      rows: [{ name: 'Guest 20' }],
    })
  })
  it('admits only once across two staff and enforces desk scope, revocation and closure', async () => {
    const event = await publish(2)
    const path = '/api/check-in/' + event.id
    const get = (cookie: string) => request(app).get(path).set('Cookie', cookie)
    const check = (cookie: string, code?: string, source = 'manual') =>
      request(app).post(path).set('Origin', origin).set('Cookie', cookie).send({ code, source })
    const first = (await submit(event).expect(201)).body
    const second = (await submit(event, { email: 'late@example.org' }).expect(201)).body
    const wrong = (await submit(await publish(1)).expect(201)).body
    await request(app).get(path).expect(401)
    await check(other, first.code).expect(404)
    await get(staff).expect(404)
    await check(staff, first.code).expect(404)
    const crew = await account('secondcrew')
    await User.updateOne({ email: 'secondcrew@example.org' }, { role: 'staff' })
    const users = await User.find({
      email: { $in: ['crew@example.org', 'secondcrew@example.org'] },
    })
    await Assignment.insertMany(
      users.map((user) => ({ eventId: event.id, email: user.email, userId: user._id })),
    )
    await check(staff, wrong.code).expect(200, { status: 'wrong-event' })
    const crewId = users.find((person) => person.email === 'secondcrew@example.org')!.id
    const replay = () =>
      request(app)
        .post(path)
        .set('Origin', origin)
        .set('Cookie', crew)
        .send({ code: second.code, source: 'manual', operatorId: crewId })
    await request(app)
      .post(path)
      .set('Origin', origin)
      .set('Cookie', staff)
      .send({ code: first.code, source: 'manual', operatorId: crewId })
      .expect(403)
    for (const code of [undefined, 'bad', 'CR-' + 'A'.repeat(24)])
      await check(staff, code).expect(200, { status: 'invalid' })
    expect((await get(owner).expect(200)).body).toMatchObject({
      total: 0,
      registered: 2,
      percent: 0,
      notCheckedIn: 2,
      recent: [],
    })
    const race = await Promise.all([
      check(staff, first.code, 'camera'),
      request(app)
        .post(path)
        .set('Origin', origin)
        .set('Cookie', crew)
        .send({
          code: first.code.toLowerCase().replaceAll('-', ''),
          source: 'manual',
          operatorId: crewId,
        }),
    ])
    expect(race.map((r) => r.status).sort()).toEqual([200, 201])
    expect(race.map((r) => r.body.status).sort()).toEqual(['accepted', 'used'])
    expect(race[0]!.body.at).toEqual(race[1]!.body.at)
    const rows = await CheckIn.find({ eventId: event.id })
    expect(rows).toHaveLength(1)
    expect(users.some((user) => user._id.equals(rows[0]!.operatorId))).toBe(true)
    expect(rows[0]!.source).toBe(race[0]!.status === 201 ? 'camera' : 'manual')
    const summary = await get(staff).expect(200)
    expect(summary.body).toMatchObject({
      total: 1,
      percent: 50,
      notCheckedIn: 1,
      recent: [{ name: data.name, ending: first.code.slice(-4) }],
    })
    expect(summary.text).not.toContain(first.code)
    expect(summary.text).not.toContain(data.email)
    await Assignment.deleteMany({ eventId: event.id })
    await replay().expect(404)
    await get(staff).expect(404)
    await check(staff, second.code).expect(404)
    await check(owner, second.code).expect(201)
    await Event.updateOne({ _id: event.id }, { status: 'closed' })
    await check(owner, first.code).expect(404)
    await get(owner).expect(404)
  })
  it('serializes the final seat and prevents capacity reductions below attendance', async () => {
    const event = await publish(2)
    const repeated = await Promise.all([submit(event), submit(event)])
    expect(repeated.map((r) => r.status).sort()).toEqual([201, 409])
    const race = await Promise.all(
      Array.from({ length: 6 }, (_, i) => submit(event, { email: 'last' + i + '@example.org' })),
    )
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409])
    expect(await Registration.countDocuments({ eventId: event.id, status: 'confirmed' })).toBe(2)
    expect((await Event.findById(event.id).orFail()).reservedSeats).toBe(2)
    await request(app)
      .patch('/api/events/' + event.id)
      .set('Cookie', owner)
      .set('Origin', origin)
      .send({ ...fields, capacity: 1, revision: event.revision })
      .expect(400)
  })
  it('requires waitlist consent and promotes only the first person once into a free seat', async () => {
    const event = await publish(1, true)
    await submit(event).expect(201)
    const second = { email: 'second@example.org', type: 'external' }
    const rejected = await submit(event, second).expect(409)
    expect(rejected.body.code).toBe('WAITLIST_ONLY')
    const a = (await submit(event, { ...second, joinWaitlist: true }).expect(201)).body
    const b = (await submit(event, { email: 'third@example.org', joinWaitlist: true }).expect(201))
      .body
    expect(a.status).toBe('waitlisted')
    expect([a.position, b.position]).toEqual([1, 2])
    expect(a).not.toHaveProperty('code')
    expect(
      await Registration.countDocuments({ eventId: event.id, ticketCode: { $exists: true } }),
    ).toBe(1)
    expect(mail.mock.calls.some(([message]) => message.to === second.email)).toBe(false)
    const path = '/' + event.id + '/waitlist'
    const list = (cookie: string) =>
      request(app)
        .get('/api/events' + path)
        .set('Cookie', cookie)
    await list(other).expect(404)
    await list(staff).expect(403)
    const queue = (await list(owner).expect(200)).body
    expect(queue.entries[0].email).toBe(second.email)
    const promote = (index: number, cookie = owner) =>
      post(path + '/' + queue.entries[index].id + '/promote', cookie).send({})
    await promote(0).expect(409)
    await promote(0, other).expect(404)
    await promote(0, staff).expect(403)
    await request(app)
      .patch('/api/events/' + event.id)
      .set('Cookie', owner)
      .set('Origin', origin)
      .send({ ...fields, capacity: 2, waitlistEnabled: true, revision: event.revision })
      .expect(200)
    await submit(event, { email: 'cut@example.org' }).expect(409)
    await promote(1).expect(409)
    const race = await Promise.all([promote(0), promote(0)])
    expect(race.map((r) => r.status).sort()).toEqual([200, 409])
    const check = (statusKey: string) =>
      request(app)
        .post('/api/public/events/' + event.slug + '/registrations/status')
        .set('Origin', origin)
        .send({ statusKey })
    const promoted = (await check(a.statusKey).expect(200)).body
    expect(promoted).toMatchObject({
      status: 'confirmed',
      email: second.email,
      delivery: 'sent',
      code: expect.any(String),
    })
    expect(mail.mock.calls.filter(([message]) => message.to === second.email)).toHaveLength(1)
    await check(b.statusKey).expect(200, { status: 'waitlisted', position: 1 })
    await check('0'.repeat(64)).expect(404)
    expect(await Registration.countDocuments({ eventId: event.id, status: 'confirmed' })).toBe(2)
  })
})

describe('private certificates', () => {
  async function setup() {
    const event = await create()
    await post('/' + event.id + '/publish')
      .send({ revision: 0 })
      .expect(200)
    const path = '/' + event.id + '/certificates'
    const people = await Registration.insertMany(
      ['Ada Student', 'Guest Two', 'Absent Guest'].map((name, i) => ({
        eventId: event.id,
        name,
        email: 'person' + i + '@example.org',
        type: 'student',
        status: 'confirmed',
        sequence: i + 1,
        confirmedAt: new Date(),
      })),
    )
    await CheckIn.insertMany(
      people.slice(0, 2).map((person) => ({
        registrationId: person._id,
        eventId: event.id,
        operatorId: new mongoose.Types.ObjectId(),
        source: 'manual',
      })),
    )
    const get = (suffix = '', cookie = owner) =>
      request(app)
        .get('/api/events' + path + suffix)
        .set('Cookie', cookie)
    const close = () =>
      post('/' + event.id + '/close')
        .send({ revision: 1 })
        .expect(200)
    return { event, path, people, get, close }
  }
  it('previews branded PDFs, validates uploads and scopes batch issuance to closed, attended registrations', async () => {
    const { event, path, people, get, close } = await setup()
    const first = people[0]!,
      absent = people[2]!
    await get('', other).expect(404)
    await get('/preview', staff).expect(403)
    await post(path + '/issue', other)
      .send({ revision: 0 })
      .expect(404)
    await post(path + '/issue', staff)
      .send({ revision: 0 })
      .expect(403)
    await post(path + '/issue')
      .send({ revision: 0 })
      .expect(409)
    await get('/preview').expect(200).expect('Content-Type', /pdf/)
    expect(await Certificate.countDocuments({ eventId: event.id })).toBe(0)
    await post(path + '/template')
      .send({ ...defaults, revision: 0, code: 'override' })
      .expect(400)
    await post(path + '/template')
      .send({
        ...defaults,
        revision: 0,
        title: 'Design Fellow',
        issuer: 'Campus Studio',
        accent: 'forest',
      })
      .expect(200)
    await post(path + '/template')
      .send({ ...defaults, revision: 0 })
      .expect(409)
    const upload = (buf: Buffer) =>
      post(path + '/logo')
        .set('If-Match', '"1"')
        .set('Content-Type', 'image/png')
        .send(buf)
    await upload(Buffer.from('bad')).expect(400)
    await upload(png).expect(200)
    await close()
    await post(path + '/issue')
      .send({ revision: 1 })
      .expect(409)
    await post(path + '/issue')
      .send({ revision: 2, registrationId: absent.id })
      .expect(404)
    mail.mockClear()
    const run = () =>
      post(path + '/issue')
        .send({ revision: 2 })
        .expect(200)
    await Promise.all([run(), run()])
    await run()
    expect(mail).toHaveBeenCalledTimes(2)
    expect(mail.mock.calls.map(([msg]) => msg.to).sort()).toEqual(
      people.slice(0, 2).map((p) => p.email),
    )
    const cert = await Certificate.findOne({ registrationId: first._id }).orFail()
    expect(cert.state).toBe('sent')
    expect(cert.templateRevision).toBe(2)
    expect(await Certificate.countDocuments({ eventId: event.id })).toBe(2)
    const download = '/' + first.id + '/download'
    await get(download, other).expect(404)
    await get(download, staff).expect(403)
    await get('/' + absent.id + '/download').expect(404)
    const bytes = (await get(download).expect(200)).body
    expect(bytes).toEqual(files.get(cert.publicId!))
    expect(bytes).toEqual(
      mail.mock.calls.find(([msg]) => msg.to === first.email)![0].attachments[0]!.content,
    )
    const loading = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true })
    const doc = await loading.promise
    const page = await doc.getPage(1)
    const text = (await page.getTextContent()).items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
    for (const item of [
      'Campus Studio',
      'Design Fellow',
      first.name,
      fields.name,
      fields.venue,
      cert.code,
      'ISSUE DATE',
      'May 5, 2030',
    ])
      expect(text).toContain(item)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = createCanvas(viewport.width, viewport.height)
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    expect(jsQR(pixels.data, canvas.width, canvas.height)?.data).toBe(
      origin + '/verify/' + cert.code,
    )
    await loading.destroy()
    expect(JSON.stringify(cert)).not.toContain(bytes.toString('base64'))
    expect(JSON.stringify(await CertificateTemplate.findOne({ eventId: event.id }))).not.toContain(
      'data:',
    )
  }, 20000)
  it('verifies only matching records and lets only the owner permanently revoke', async () => {
    const { event, path, people, get, close } = await setup()
    const first = people[0]!
    await close()
    const issue = () =>
      post(path + '/issue')
        .send({ revision: 0, registrationId: first.id })
        .expect(200)
    await issue()
    const cert = await Certificate.findOne({ registrationId: first._id }).orFail()
    const check = (code = cert.code) =>
      request(app)
        .get('/api/verify/' + code)
        .expect('Cache-Control', 'no-store')
    const valid = {
      status: 'valid',
      recipient: first.name,
      title: defaults.title,
      issuedAt: cert.issuedAt!.toISOString(),
      event: {
        name: event.name,
        venue: event.venue,
        timeZone: event.timeZone,
        startAt: event.startAt,
      },
    }
    await check(cert.code.toLowerCase()).expect(200, valid)
    const invalid = { status: 'invalid' }
    for (const code of ['PREVIEW', 'CR-CERT-' + '0'.repeat(32), 'not-a-code'])
      await check(code).expect(200, invalid)
    const revoke = path + '/' + first.id + '/revoke'
    await post(revoke, staff).send({}).expect(403)
    await post(revoke, other).send({}).expect(404)
    await request(app)
      .post('/api/events' + revoke)
      .set('Origin', origin)
      .send({})
      .expect(401)
    await check().expect(200, valid)
    await post(revoke).send({}).expect(204)
    await check().expect(200, { status: 'revoked' })
    await get('/' + first.id + '/download').expect(404)
    expect((await get().expect(200)).body.recipients[0].state).toBe('revoked')
    await issue()
    await check().expect(200, { status: 'revoked' })
    expect(await Certificate.countDocuments({ registrationId: first._id })).toBe(1)
  })
  it('rejects unissued, mismatched and missing attendance records without disclosing identity', async () => {
    const { event, path, people, close } = await setup()
    await close()
    const person = people[0]!
    const registrationId = person._id
    assets.put.mockRejectedValueOnce(new Error('offline'))
    const issue = () =>
      post(path + '/issue')
        .send({ registrationId: person.id, revision: 0 })
        .expect(200)
    await issue()
    const cert = await Certificate.findOne({ registrationId }).orFail()
    const invalid = () =>
      request(app)
        .get('/api/verify/' + cert.code)
        .expect(200, { status: 'invalid' })
    await invalid()
    await issue()
    const foreign = new mongoose.Types.ObjectId()
    await Event.updateOne({ _id: event.id }, { status: 'published' })
    await invalid()
    await Event.updateOne({ _id: event.id }, { status: 'closed' })
    await Registration.updateOne({ _id: registrationId }, { eventId: foreign })
    await invalid()
    await Registration.updateOne({ _id: registrationId }, { eventId: event.id })
    await CheckIn.updateOne({ registrationId }, { eventId: foreign })
    await invalid()
    await CheckIn.deleteOne({ registrationId })
    await invalid()
  })
  it('retries failed uploads and failed mail without replacing issued files', async () => {
    const { path, people, close, get } = await setup()
    await close()
    const id = people[0]!.id
    const run = () =>
      post(path + '/issue')
        .send({ revision: 0, registrationId: id })
        .expect(200)
    const state = async () =>
      (await get().expect(200)).body.recipients.find((row: { id: string }) => row.id === id)
    assets.put.mockClear().mockRejectedValueOnce(new Error('Storage down'))
    mail.mockClear().mockRejectedValueOnce(new Error('SMTP down'))
    await run()
    expect(await state()).toMatchObject({ state: 'generation-failed', issued: false })
    expect(mail).not.toHaveBeenCalled()
    await run()
    expect(await state()).toMatchObject({ state: 'email-failed', issued: true })
    await run()
    expect(await state()).toMatchObject({ state: 'sent', issued: true })
    expect(assets.put).toHaveBeenCalledTimes(2)
    expect(mail.mock.calls[0]).toEqual(mail.mock.calls[1])
  })
})

describe('event staff', () => {
  const password = randomBytes(24).toString('hex')
  const join = (token: string, secret = password) =>
    request(app)
      .post('/api/invitations/accept')
      .set('Origin', origin)
      .send({ token, name: 'Desk Member', password: secret })
  const remove = (path: string, cookie = owner) =>
    request(app)
      .delete('/api/events' + path)
      .set('Origin', origin)
      .set('Cookie', cookie)
  it('restricts invitations, listing and revocation to the organizer', async () => {
    const event = await create()
    const path = '/' + event.id + '/staff'
    const email = 'invite@example.org'
    await post(path, other).send({ email }).expect(404)
    await post(path, staff).send({ email }).expect(403)
    await post(path).send({ email: 'bad' }).expect(400)
    await post(path).send({ email: 'owner@example.org' }).expect(409)
    const { member, token } = (await post(path).send({ email }).expect(201)).body
    await post(path).send({ email: email.toUpperCase() }).expect(409)
    await request(app)
      .get('/api/events' + path)
      .set('Cookie', other)
      .expect(404)
    await request(app)
      .get('/api/events' + path)
      .set('Cookie', owner)
      .expect(200, { staff: [member] })
    expect(JSON.stringify(await Assignment.collection.findOne({ email }))).not.toContain(token)
    await remove(path + '/' + member.id, other).expect(404)
    await remove(path + '/' + member.id).expect(204)
    await join(token).expect(410)
  })
  it('rejects expired invitations without creating a user', async () => {
    const event = await create()
    const email = 'expired@example.org'
    const { token } = (
      await post('/' + event.id + '/staff')
        .send({ email })
        .expect(201)
    ).body
    await Assignment.updateOne({ email }, { expiresAt: new Date(0) })
    await join(token).expect(410)
    expect(await User.exists({ email })).toBeNull()
  })
  it('claims once, checks current assignment and revokes access immediately', async () => {
    const event = await create()
    const path = '/' + event.id + '/staff'
    const email = 'gate@example.org'
    const { member, token } = (await post(path).send({ email }).expect(201)).body
    const results = await Promise.all([join(token), join(token)])
    expect(results.map((r) => r.status).sort()).toEqual([200, 410])
    const success = results.find((r) => r.status === 200)!
    expect(success.body.user.role).toBe('staff')
    const cookie = success.get('Set-Cookie')![0]!.split(';')[0]!
    const desks = (suffix = '', session = cookie) =>
      request(app)
        .get('/api/assignments' + suffix)
        .set('Cookie', session)
    await desks().expect(200, { desks: [] })
    await post('/' + event.id + '/publish')
      .send({ revision: 0 })
      .expect(200)
    await desks('', owner).expect(403)
    await desks('/' + event.id, staff).expect(404)
    await desks('/' + event.id).expect(200)
    expect((await desks()).body.desks.map((d: ManagedEvent) => d.id)).toEqual([event.id])
    await join(token).expect(410)
    await remove(path + '/' + member.id).expect(204)
    await desks('/' + event.id).expect(404)
    await desks().expect(200, { desks: [] })
    const next = (await post(path).send({ email }).expect(201)).body
    await join(next.token, randomBytes(16).toString('hex')).expect(403)
    await join(next.token).expect(200)
    await post('/' + event.id + '/close')
      .send({ revision: 1 })
      .expect(200)
    await desks('/' + event.id).expect(404)
    await post(path).send({ email: 'late@example.org' }).expect(409)
  })
})

describe('public discovery', () => {
  it('lists published events in order and excludes private fields, drafts and closed events', async () => {
    const draft = await create()
    const source = await Event.findById(draft.id).orFail()
    const documents = Array.from({ length: 15 }, (_, index) => ({
      ...fields,
      name: 'Expo [' + index + ']',
      venue: 'Discovery Hall',
      ownerId: source.ownerId,
      slug: 'discovery-' + index,
      startAt: new Date(Date.UTC(2050, 1, index + 1)),
      status: index === 13 ? 'draft' : index === 14 ? 'closed' : 'published',
    }))
    await Event.insertMany(documents.reverse())
    const list = await request(app)
      .get('/api/public/events')
      .query({ q: 'expo [', type: 'Workshop' })
      .expect(200)
    expect(list.body.hasNext).toBe(true)
    expect(list.body.events).toHaveLength(12)
    expect(list.body.events[0]).toEqual({
      ...fields,
      slug: 'discovery-0',
      name: 'Expo [0]',
      venue: 'Discovery Hall',
      status: 'published',
      startAt: '2050-02-01T00:00:00.000Z',
      waitlistEnabled: false,
      availability: 'open',
      coverUrl: null,
    })
    const end = await request(app).get('/api/public/events?q=Discovery%20Hall&page=2').expect(200)
    expect(end.body.hasNext).toBe(false)
    expect(end.body.events.map((event: ManagedEvent) => event.slug)).toEqual(['discovery-12'])
    await request(app)
      .get('/api/public/events?type=Seminar&q=Expo')
      .expect(200, { events: [], hasNext: false })
    await request(app).get('/api/public/events/discovery-13').expect(404)
    const closed = await request(app).get('/api/public/events/discovery-14').expect(200)
    expect(closed.body.event.status).toBe('closed')
  })
  it('limits upcoming results and rejects invalid filters', async () => {
    for (const query of [
      'page=0',
      'type=Unknown',
      'q=a&q=b',
      'status=draft',
      'q=' + 'x'.repeat(81),
    ]) {
      await request(app)
        .get('/api/public/events?' + query)
        .expect(400)
    }
    const event = await create()
    const source = await Event.findById(event.id).orFail()
    await Event.insertMany(
      [-1, 1, 2, 3, 4].map((day) => ({
        ...fields,
        ownerId: source.ownerId,
        status: 'published',
        slug: 'future' + day,
        name: 'Upcoming test',
        startAt: new Date(Date.now() + day * 86400000),
      })),
    )
    const result = await request(app).get('/api/public/events?upcoming=yes&q=Upcoming').expect(200)
    expect(result.body.events.map((row: ManagedEvent) => row.slug)).toEqual([
      'future1',
      'future2',
      'future3',
    ])
  })
})

describe('event lifecycle', () => {
  it('validates the schedule, audience, optional capacity and closed input schema', async () => {
    for (const changes of [
      { name: '  ' },
      { type: 'Unknown' },
      { venue: '' },
      { description: '' },
      { startAt: '2030-02-30T00:00:00.000Z' },
      { timeZone: 'not/a/zone' },
      { audience: [] },
      { audience: ['student', 'student'] },
      { capacity: 0 },
      { capacity: 2.5 },
      { ownerId: 'fake' },
      { status: 'published' },
      { cover: { bytes: 'unsafe' } },
    ])
      await post('')
        .send({ ...fields, ...changes })
        .expect(400)
    const result = await post('')
      .send({ ...fields, capacity: null, audience: ['student'] })
      .expect(201)
    expect(result.body.event).toMatchObject({
      ...fields,
      capacity: null,
      audience: ['student'],
      status: 'draft',
    })
  })

  it('keeps drafts and organizer controls private to the event owner', async () => {
    const event = await create()
    const path = '/api/events/' + event.id
    await request(app).get(path).expect(401)
    await request(app).get(path).set('Cookie', staff).expect(403)
    await post('', staff).send(fields).expect(403)
    await request(app).get(path).set('Cookie', other).expect(404)
    await request(app).get('/api/events').set('Cookie', other).expect(200, { events: [] })
    await request(app).get('/api/events/not-an-id').set('Cookie', owner).expect(404)
    await request(app)
      .get('/api/public/events/' + event.slug)
      .expect(404)
    await edit(event, 'Stolen', other).expect(404)
    await post('/' + event.id + '/publish', other)
      .send({ revision: 0 })
      .expect(404)
    await post('/' + event.id + '/close', other)
      .send({ revision: 0 })
      .expect(404)
    await upload(event, png, other).expect(404)
    await request(app).get(path).set('Cookie', owner).expect(200, { event })
  })

  it('saves edits, keeps the link stable, and blocks edits and registrations after closure', async () => {
    const draft = await create()
    const publicPath = '/api/public/events/' + draft.slug
    await post('/' + draft.id + '/close')
      .send({ revision: 0 })
      .expect(409)
    const updated = (await edit(draft, 'Updated workshop').expect(200)).body.event
    expect(updated.createdAt).toEqual(draft.createdAt)
    expect(Date.parse(updated.updatedAt)).toBeGreaterThanOrEqual(Date.parse(draft.updatedAt))
    expect(updated.revision).toBe(1)
    await post('/' + draft.id + '/publish')
      .send({ revision: 0 })
      .expect(409)
    const published = (
      await post('/' + draft.id + '/publish')
        .send({ revision: 1 })
        .expect(200)
    ).body.event
    expect(published.status).toBe('published')
    expect(published.slug).toBe(draft.slug)
    await post('/' + draft.id + '/publish')
      .send({ revision: 2 })
      .expect(409)
    const edited = (await edit(published, 'New title').expect(200)).body.event
    await request(app)
      .get(publicPath)
      .expect(200, {
        event: {
          ...fields,
          name: 'New title',
          status: 'published',
          slug: draft.slug,
          waitlistEnabled: false,
          availability: 'open',
          coverUrl: null,
        },
      })
    const closed = (
      await post('/' + draft.id + '/close')
        .send({ revision: edited.revision })
        .expect(200)
    ).body.event
    expect(closed.status).toBe('closed')
    await edit(closed, 'Should fail').expect(409)
    await post('/' + draft.id + '/publish')
      .send({ revision: closed.revision })
      .expect(409)
    await upload(closed, png).expect(409)
    const result = await request(app).get(publicPath).expect(200)
    expect(result.body.event.status).toBe('closed')
    const denied = await request(app)
      .post(publicPath + '/registrations')
      .set('Origin', origin)
      .send({})
      .expect(409)
    expect(denied.body.code).toBe('EVENT_CLOSED')
  })

  it('accepts only one of two competing updates', async () => {
    const draft = await create()
    const results = await Promise.all([edit(draft, 'First'), edit(draft, 'Second')])
    expect(results.map((result) => result.status).sort()).toEqual([200, 409])
    const saved = await Event.findById(draft.id).orFail()
    expect(saved.name).toBe(results.find((result) => result.status === 200)?.body.event.name)
  })
})

describe('cover images', () => {
  it('rejects mismatched or oversized files before the storage call', async () => {
    const event = await create()
    vi.mocked(store.upload).mockClear()
    await upload(event, Buffer.from('%PDF-1.7 document')).expect(400)
    await upload(event, Buffer.alloc(maxCoverBytes + 1)).expect(413)
    expect(store.upload).not.toHaveBeenCalled()
  })
  it('persists only Cloudinary metadata and keeps the existing cover on failure', async () => {
    const draft = await create()
    const saved = (await upload(draft, png).expect(200)).body.event
    expect(store.upload).toHaveBeenCalledWith(draft.id, png)
    expect(saved.coverUrl).toBe(store.url(cover))
    vi.mocked(store.upload).mockRejectedValueOnce(new Error('private provider failure'))
    const failure = await upload(saved, png).expect(502)
    expect(failure.text).not.toContain('private provider failure')
    const stored = await Event.collection.findOne({ slug: draft.slug })
    expect(stored?.cover).toEqual(cover)
    expect(JSON.stringify(stored)).not.toContain(png.toString('base64'))
    vi.mocked(store.upload).mockResolvedValueOnce({ ...cover, publicId: 'covers/second' })
    await upload(saved, png).expect(200)
    expect(store.remove).toHaveBeenCalledWith(cover.publicId)
    await upload(saved, png).expect(409)
  })
  it('reports unavailable storage without persisting an image', async () => {
    const event = await create()
    await request(createApp(config))
      .post('/api/events/' + event.id + '/cover')
      .set('Origin', origin)
      .set('Cookie', owner)
      .set('If-Match', '"0"')
      .type('image/png')
      .send(png)
      .expect(503)
    expect((await Event.findById(event.id).orFail()).cover).toBeUndefined()
  })
  it('discards a newly uploaded cover if another editor saves first', async () => {
    const draft = await create()
    vi.mocked(store.upload).mockImplementationOnce(async () => {
      await edit(draft, 'Other edit').expect(200)
      return { ...cover, publicId: 'covers/stale' }
    })
    await upload(draft, png).expect(409)
    expect(store.remove).toHaveBeenCalledWith('covers/stale')
    const saved = await Event.findById(draft.id).orFail()
    expect(saved.cover).toBeUndefined()
    expect(saved.name).toBe('Other edit')
  })
})

describe('feedback and recap', () => {
  async function setup() {
    const event = await create()
    const path = '/' + event.id
    const feedback = (text: string) =>
      request(app)
        .post('/api/public/events/' + event.slug + '/feedback')
        .set('Origin', origin)
        .send({ text })
    await feedback('Hidden draft').expect(404)
    await post(path + '/publish')
      .send({ revision: 0 })
      .expect(200)
    await post(path + '/close')
      .send({ revision: 1 })
      .expect(200)
    const recap = '/api/events' + path + '/recap'
    const generate = (revision = 0) => post(path + '/themes').send({ revision })
    const edit = (body: object) =>
      request(app).patch(recap).set('Cookie', owner).set('Origin', origin).send(body)
    return { event, path, feedback, recap, generate, edit }
  }
  it('redacts identifiers and links repeated evidence to editable prose with live report totals', async () => {
    const { event, path, feedback, recap, generate, edit } = await setup()
    await generate().expect(409)
    await Registration.create({
      eventId: event.id,
      name: 'Ada Lovelace',
      email: 'ada@example.org',
      status: 'confirmed',
      type: 'student',
      sequence: 1,
      confirmedAt: new Date(),
    })
    await feedback('   ').expect(400)
    const first = await feedback(
      'Ada Lovelace enjoyed the labs. ada@example.org +91 98765 43210 @ada https://example.org',
    ).expect(201)
    const second = await feedback('Great labs').expect(201)
    const ids = [first.body.id, second.body.id]
    expect(ids[0]).not.toEqual(ids[1])
    await post(path + '/themes', staff)
      .send({ revision: 0 })
      .expect(403)
    await request(app).get(recap).set('Cookie', other).expect(404)
    analyze.mockResolvedValueOnce({ themes: [{ title: 'Labs were helpful', ids }] })
    const result = await generate().expect(200)
    const data = analyze.mock.calls.at(-1)![0]
    expect(data).toHaveLength(2)
    expect(Object.keys(data[0]!).sort()).toEqual(['id', 'text'])
    expect(JSON.stringify(data.map((row) => row.text))).not.toMatch(
      /Ada|Lovelace|example|98765|https/i,
    )
    expect(result.body.themes[0].evidence).toEqual(data)
    expect(result.body.narrative).toBe('Labs were helpful.')
    expect(result.body.figures).toMatchObject({ registered: 1, feedback: 2 })
    const dashboard = await request(app).get('/api/dashboard').set('Cookie', owner).expect(200)
    const row = dashboard.body.events.find((item: ManagedEvent) => item.id === event.id)
    expect(result.body.figures).toMatchObject({
      registered: row.registered,
      checkedIn: row.checkedIn,
      attendance: row.attendance,
      feedback: row.feedback,
    })
    await edit({ revision: 1, narrative: 'Updated', figures: { registered: 100 } }).expect(400)
    await edit({ revision: 1, narrative: 'Updated' }).expect(200)
    await edit({ revision: 1, narrative: 'Stale' }).expect(409)
    await feedback('More practice please').expect(201)
    const read = await request(app).get(recap).set('Cookie', owner).expect(200)
    expect(read.body).toMatchObject({
      revision: 2,
      narrative: 'Updated',
      analyzed: 2,
      figures: { feedback: 3 },
    })
  })
  it('rejects incomplete, duplicate, invented and foreign references and metric claims without overwriting edits', async () => {
    const { event, feedback, recap, generate, edit } = await setup()
    const local = (await feedback('Great demos').expect(201)).body.id
    const foreign = await Feedback.create({
      eventId: new mongoose.Types.ObjectId(),
      text: 'Different event',
    })
    await edit({ revision: 0, narrative: 'Original' }).expect(200)
    for (const ids of [
      undefined,
      [],
      [local, local],
      [local, 'F000000000000'],
      [foreign.responseId],
    ]) {
      analyze.mockResolvedValueOnce({
        themes: [
          { title: 'Great demos', ids: [local] },
          { title: 'Unsupported', ids },
        ],
      })
      await generate(1).expect(422)
    }
    analyze.mockResolvedValueOnce({ themes: [{ title: 'Attendance hit 90%', ids: [local] }] })
    await generate(1).expect(422)
    analyze.mockRejectedValueOnce(new Error('private provider details'))
    const error = await generate(1).expect(502)
    expect(error.text).not.toContain('private provider')
    analyze.mockImplementationOnce(async () => {
      await Feedback.deleteOne({ eventId: event.id, responseId: local })
      return { themes: [{ title: 'Great demos', ids: [local] }] }
    })
    await generate(1).expect(422)
    const read = await request(app).get(recap).set('Cookie', owner).expect(200)
    expect(read.body).toMatchObject({ revision: 1, narrative: 'Original', themes: [] })
    expect(await Recap.countDocuments({ eventId: event.id })).toBe(1)
  })
})

it('traces both emailed tickets through one arrival, QR verification and an evidence-backed recap', async () => {
  const reviewer = await account('release')
  const send = vi.fn<Mailer>(async () => undefined)
  const themes = vi.fn<Analyze>()
  const local = createApp(config, false, store, send, assets, themes)
  const write = (path: string, body: object) =>
    request(local)
      .post('/api/' + path)
      .set('Cookie', reviewer)
      .set('Origin', origin)
      .send(body)
  const publish = async (): Promise<ManagedEvent> => {
    const draft = (await write('events', fields).expect(201)).body.event
    return (await write('events/' + draft.id + '/publish', { revision: 0 }).expect(200)).body.event
  }
  const event = await publish()
  const path = 'events/' + event.id
  const register = async (target: ManagedEvent, name: string, type: string) =>
    (
      await write('public/events/' + target.slug + '/registrations', {
        type,
        name,
        email: name + '@example.org',
      }).expect(201)
    ).body
  const student = await register(event, 'student', 'student')
  const guest = await register(event, 'visitor', 'external')
  expect(student.code).not.toEqual(guest.code)
  expect(send).toHaveBeenCalledTimes(2)
  for (const ticket of [student, guest]) {
    const message = send.mock.calls.find(([item]) => item.to === ticket.email)![0]
    const png = message.attachments[0]!.content
    expect(ticket.qr).toBe('data:image/png;base64,' + png.toString('base64'))
    const { width, height, data } = PNG.sync.read(png)
    expect(jsQR(new Uint8ClampedArray(data), width, height)?.data).toBe(ticket.code)
  }
  const foreign = await register(await publish(), 'foreign', 'student')
  const scan = (code: string) => write('check-in/' + event.id, { code, source: 'camera' })
  expect((await scan(student.code).expect(201)).body.status).toBe('accepted')
  expect((await scan(student.code).expect(200)).body.status).toBe('used')
  await scan(foreign.code).expect(200, { status: 'wrong-event' })
  const dashboard = async () =>
    (await request(local).get('/api/dashboard').set('Cookie', reviewer).expect(200)).body
  expect((await dashboard()).totals.checkedIn).toBe(1)
  expect((await dashboard()).totals.notCheckedIn).toBe(2)
  await write(path + '/close', { revision: event.revision }).expect(200)
  send.mockClear()
  await write(path + '/certificates/issue', { revision: 0 }).expect(200)
  expect(send).toHaveBeenCalledTimes(1)
  const message = send.mock.calls[0]![0]
  expect(message.to).toBe(student.email)
  expect(await Certificate.countDocuments({ eventId: event.id })).toBe(1)
  const pdf = getDocument({
    data: new Uint8Array(message.attachments[0]!.content),
    useSystemFonts: true,
  })
  try {
    const page = await (await pdf.promise).getPage(1)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = createCanvas(viewport.width, viewport.height)
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    const url = new URL(jsQR(pixels.data, canvas.width, canvas.height)!.data)
    expect(url.origin).toBe(origin)
    const verified = await request(local)
      .get('/api' + url.pathname)
      .expect(200)
    expect(verified.body).toMatchObject({ status: 'valid', recipient: student.name })
  } finally {
    await pdf.destroy()
  }
  const texts = ['Great practical labs', 'More labs please', 'The venue was quiet']
  const ids: string[] = []
  for (const text of texts)
    ids.push(
      (await write('public/events/' + event.slug + '/feedback', { text }).expect(201)).body.id,
    )
  const supported = { title: 'Attendees valued practical labs', ids: ids.slice(0, 2) }
  themes.mockResolvedValueOnce({
    themes: [supported, { title: 'Lunch was excellent', ids: ['F000000000000'] }],
  })
  await write(path + '/themes', { revision: 0 }).expect(422)
  themes.mockResolvedValueOnce({ themes: [supported] })
  const recap = (await write(path + '/themes', { revision: 0 }).expect(200)).body
  expect(recap.themes[0].evidence).toEqual(ids.slice(0, 2).map((id, i) => ({ id, text: texts[i] })))
  const row = (await dashboard()).events.find((item: ManagedEvent) => item.id === event.id)
  const figures = {
    registered: 2,
    student: 1,
    external: 1,
    checkedIn: 1,
    issued: 1,
    feedback: 3,
    attendance: 50,
  }
  expect(row).toMatchObject(figures)
  expect(recap.figures).toMatchObject(figures)
}, 30000)
