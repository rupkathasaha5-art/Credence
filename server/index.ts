import { existsSync } from 'node:fs'
import mongoose from 'mongoose'
import { readConfig } from './config.js'
import { start } from './start.js'

if (existsSync('.env')) process.loadEnvFile()
const config = readConfig(process.env)
try {
  const close = await start(config, config.NODE_ENV === 'production')
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
} catch {
  console.error('Startup failed. Check MongoDB connectivity and the configured port.')
  await mongoose.disconnect()
  process.exitCode = 1
}
