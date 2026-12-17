import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import cookieParser from 'cookie-parser'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.js'
import { Session, User } from '../server/auth/models.js'
import { requireUser } from '../server/auth/session.js'
import type { Config } from '../server/config.js'

const origin = 'https://credence.example'
const organizer = {
  name: 'Test Organizer',
  email: 'Owner@Example.org',
  password: randomBytes(18).toString('hex'),
}
let db: MongoMemoryServer
let config: Config
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  db = await MongoMemoryServer.create()
  config = {
    APP_ORIGIN: origin,
    PORT: 4000,
    MONGODB_URI: db.getUri(),
    JWT_SECRET: randomBytes(32).toString('hex'),
    NODE_ENV: 'production',
  }
  await mongoose.connect(config.MONGODB_URI)
  await Promise.all([User.init(), Session.init()])
  app = createApp(config)
})
afterAll(async () => {
  await mongoose.disconnect()
  await db?.stop()
})

function post(path: string) {
  return request(app)
    .post('/api/auth/' + path)
    .set('Origin', origin)
}
function cookieOf(response: request.Response) {
  const cookie = response.get('Set-Cookie')?.[0]
  expect(cookie).toMatch(/HttpOnly/)
  expect(cookie).toMatch(/Secure/)
  expect(cookie).toMatch(/SameSite=Lax/)
  return cookie!.split(';')[0]!
}

describe('authentication', () => {
  it('only accepts same-origin requests and valid organizer registrations', async () => {
    await request(app).post('/api/auth/register').send(organizer).expect(403)
    await post('register').set('Origin', 'https://other.example').send(organizer).expect(403)
    for (const invalid of [
      { role: 'staff' },
      { email: 'incorrect' },
      { password: 'weak' },
      { name: '  ' },
      { password: 'é'.repeat(37) },
      { email: { $ne: '' } },
    ]) {
      await post('register')
        .send({ ...organizer, ...invalid })
        .expect(400)
    }
    expect(await User.countDocuments()).toBe(0)
  })

  it('protects credentials and only creates one organizer for a concurrent signup', async () => {
    const results = await Promise.all([
      post('register').send(organizer),
      post('register').send({ ...organizer, email: ' owner@example.org ' }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
    const created = results.find((r) => r.status === 201)!
    const stored = await User.findOne().select('+passwordHash').orFail()
    expect(await bcrypt.compare(organizer.password, stored.passwordHash)).toBe(true)
    expect(created.body).toEqual({
      user: { id: stored.id, email: 'owner@example.org', name: organizer.name, role: 'organizer' },
    })
    expect(created.get('Set-Cookie')?.[0]).not.toContain('Max-Age')
    const cookie = cookieOf(created)
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200, created.body)
    await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie + 'bad')
      .expect(401)
    await request(app).get('/api/auth/me').expect(401)
    const logout = await post('logout').set('Cookie', cookie).expect(204)
    expect(logout.get('Set-Cookie')?.[0]).toContain('Expires=Thu, 01 Jan 1970')
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401)
  })

  it('validates login and treats unknown users and wrong passwords consistently', async () => {
    const account = { email: 'known@example.org', password: organizer.password }
    await post('register')
      .send({ name: 'Another Owner', ...account })
      .expect(201)
    await post('login')
      .send({ ...account, role: 'staff' })
      .expect(400)
    const failed = await post('login')
      .send({ ...account, password: 'wrong' })
      .expect(401)
    await post('login')
      .send({ ...account, email: 'unknown@example.org' })
      .expect(401, failed.body)
    const login = await post('login')
      .send({ ...account, rememberMe: true })
      .expect(200)
    expect(login.get('Set-Cookie')?.[0]).toContain('Max-Age=2592000')
    const cookie = cookieOf(login)
    await Session.updateMany({ userId: login.body.user.id }, { expiresAt: new Date(0) })
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401)
  })

  it('allows only the stored role and rechecks it when permissions change', async () => {
    const staff = await User.create({
      email: 'crew@example.org',
      role: 'staff',
      name: 'Test Crew',
      passwordHash: await bcrypt.hash(organizer.password, 4),
    })
    const login = await post('login')
      .send({ email: staff.email, password: organizer.password })
      .expect(200)
    expect(login.body.user.role).toBe('staff')
    const cookie = cookieOf(login)
    const routes = express().use(cookieParser())
    for (const role of ['organizer', 'staff'] as const) {
      routes.get('/' + role, requireUser(config, role), (_req, res) => res.sendStatus(204))
    }
    await request(routes).get('/organizer').expect(401)
    await request(routes).get('/organizer').set('Cookie', cookie).expect(403)
    await request(routes).get('/staff').set('Cookie', cookie).expect(204)
    await User.updateOne({ _id: staff.id }, { role: 'organizer' })
    await request(routes).get('/staff').set('Cookie', cookie).expect(403)
    await request(routes).get('/organizer').set('Cookie', cookie).expect(204)
    await User.deleteOne({ _id: staff.id })
    await request(routes).get('/organizer').set('Cookie', cookie).expect(401)
  })

  it('limits repeated failed authentication attempts', async () => {
    const limited = createApp(config)
    for (let attempt = 1; attempt <= 21; attempt++) {
      await request(limited)
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({})
        .expect(attempt === 21 ? 429 : 400)
    }
  })
})
