import { Feedback, Recap } from './feedback/model.js'
import { once } from 'node:events'
import { CheckIn } from './checkin/model.js'
import { Certificate, CertificateTemplate } from './certificates/model.js'
import mongoose from 'mongoose'
import { createApp } from './app.js'
import { Session, User } from './auth/models.js'
import { Event } from './events/model.js'
import { Assignment } from './staff/model.js'
import { Registration } from './registrations/model.js'
import type { Config } from './config.js'

export async function start(config: Config, serveClient: boolean) {
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 })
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
  const server = createApp(config, serveClient).listen(
    config.PORT,
    config.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1',
  )
  await once(server, 'listening')
  console.log('Credence is ready at ' + config.APP_ORIGIN)
  return async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await mongoose.disconnect()
  }
}
