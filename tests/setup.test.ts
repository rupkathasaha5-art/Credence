import { randomBytes } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../server/app.js'
import { readConfig } from '../server/config.js'

const env = {
  APP_ORIGIN: 'http://localhost:5173',
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://example.invalid/test',
  JWT_SECRET: randomBytes(32).toString('hex'),
}
const app = createApp(readConfig(env))

describe('server setup', () => {
  it('sets production HTTPS and privacy headers and limits failed login attempts', async () => {
    const origin = 'https://credence.example'
    const production = createApp(readConfig({ ...env, NODE_ENV: 'production', APP_ORIGIN: origin }))
    await request(production)
      .get('/api/health')
      .expect('Strict-Transport-Security', /max-age=[1-9]/)
      .expect('Content-Security-Policy', /upgrade-insecure-requests/)
      .expect('Cache-Control', 'no-store')
      .expect('X-Content-Type-Options', 'nosniff')
      .expect(503)
    const attempt = () => request(production).post('/api/auth/login').set('Origin', origin).send({})
    for (let i = 0; i < 20; i++) await attempt().expect(400)
    await attempt().expect('Retry-After', /\d+/).expect(429)
  })
  it('refuses startup with missing settings, a weak secret or insecure production origin', () => {
    expect(() => readConfig({})).toThrow(/MONGODB_URI/)
    expect(() => readConfig({ ...env, JWT_SECRET: 'weak' })).toThrow(/JWT_SECRET/)
    expect(() => readConfig({ ...env, NODE_ENV: 'production' })).toThrow(/APP_ORIGIN/)
  })
  it('signals database unavailability without exposing connection details', async () => {
    await request(app).get('/api/health').expect(503, { status: 'unavailable' })
  })
  it('keeps JSON errors separate from client routes', async () => {
    await request(app).get('/api/missing').expect('Content-Type', /json/).expect(404)
    await request(app).post('/api/missing').type('json').send('{').expect(400)
  })
})
