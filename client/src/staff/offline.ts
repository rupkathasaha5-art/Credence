import { scan, type ScanResult } from '../../../shared/checkin.js'

type Entry = {
  id: string
  at: string
  ending: string
  source: 'camera' | 'manual'
} & ({ code: string; status: 'pending' } | { status: ScanResult['status']; confirmedAt?: string })

export type Queue = { enabled: boolean; entries: Entry[] }

// Read and mutate the same desk in one transaction so concurrent tabs cannot lose scans.
export async function deskQueue(scope: string, change?: (queue: Queue) => void): Promise<Queue> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('credence-check-in', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('queues')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<Queue>((resolve, reject) => {
      const tx = db.transaction('queues', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('queues')
      const request = store.get(scope)
      let state: Queue
      tx.oncomplete = () => resolve(state)
      tx.onabort = () => reject(tx.error)
      request.onsuccess = () => {
        state = request.result ?? { enabled: false, entries: [] }
        if (!change) return
        try {
          change(state)
          if (state.enabled || state.entries.length) store.put(state, scope)
          else store.delete(scope)
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
    })
  } finally {
    db.close()
  }
}

export class QueueWarning extends Error {}

export function enqueue(scope: string, value: string, source: 'camera' | 'manual') {
  const parsed = scan.safeParse({ code: value, source })
  if (!parsed.success) throw new QueueWarning('Invalid ticket format. Nothing queued.')
  const { code } = parsed.data
  return deskQueue(scope, (state) => {
    if (!state.enabled) throw new QueueWarning('Offline check-in is off. Nothing queued.')
    if (state.entries.some((entry) => entry.status === 'pending' && entry.code === code))
      throw new QueueWarning('Already queued on this device. Review the pending scan.')
    state.entries.push({
      id: crypto.randomUUID(),
      code,
      source,
      ending: code.slice(-4),
      at: new Date().toISOString(),
      status: 'pending',
    })
  })
}

export function settle(scope: string, id: string, result: ScanResult) {
  return deskQueue(scope, (state) => {
    const index = state.entries.findIndex((entry) => entry.id === id && entry.status === 'pending')
    if (index < 0) return
    const { at, ending, source } = state.entries[index]!
    // Discard the ticket secret immediately. Never persist the attendee identity.
    state.entries[index] = {
      id,
      at,
      ending,
      source,
      status: result.status,
      confirmedAt: 'at' in result ? result.at : undefined,
    }
  })
}
