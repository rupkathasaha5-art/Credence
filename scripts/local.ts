import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { start } from '../server/start.js'

if (!existsSync('dist/client/index.html')) throw new Error('Run npm run build first.')
const test = process.argv.includes('--test')
const port = test ? 4181 : 4180
const db = await MongoMemoryServer.create()
try {
  const close = await start(
    {
      NODE_ENV: test ? 'test' : 'development',
      PORT: port,
      APP_ORIGIN: 'http://127.0.0.1:' + port,
      JWT_SECRET: randomBytes(32).toString('hex'),
      MONGODB_URI: db.getUri(),
    },
    true,
  )
  async function stop() {
    await close()
    await db.stop()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
} catch (error) {
  await db.stop()
  throw error
}
