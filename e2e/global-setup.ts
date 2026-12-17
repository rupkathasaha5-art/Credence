import { startTemporaryServer } from '../scripts/temporary.js'

// Playwright awaits the returned cleanup on success, failure and interruption.
export default function setup() {
  return startTemporaryServer('test')
}
