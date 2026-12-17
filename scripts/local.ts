import { startTemporaryServer } from './temporary.js'

const stop = await startTemporaryServer('development')
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
