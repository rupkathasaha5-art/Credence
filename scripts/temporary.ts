import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { start } from '../server/start.js'

export async function startTemporaryServer(mode: 'test' | 'development') {
  if (!existsSync('dist/client/index.html')) throw new Error('Run npm run build first.')
  const port = mode === 'test' ? 4181 : 4180
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  try {
    const close = await start(
      {
        NODE_ENV: mode,
        PORT: port,
        APP_ORIGIN: 'http://127.0.0.1:' + port,
        JWT_SECRET: randomBytes(32).toString('hex'),
        MONGODB_URI: db.getUri(),
      },
      true,
    )
    return async () => {
      try {
        await close()
      } finally {
        await db.stop()
      }
    }
  } catch (error) {
    await db.stop()
    throw error
  }
}
