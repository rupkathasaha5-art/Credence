import { useCallback, useEffect, useState, useRef } from 'react'
import type { ScanResult } from '../../../shared/checkin.js'
import { api, errorMessage } from '../api.js'
import { deskQueue, enqueue, QueueWarning, settle, type Queue } from './offline.js'

const storageError =
  'Local storage unavailable. Check this browser’s storage settings before scanning offline.'
const labels = {
  pending: 'Pending',
  accepted: 'Accepted',
  used: 'Needs review · Already checked in',
  invalid: 'Rejected · Invalid ticket',
  'wrong-event': 'Rejected · Wrong event',
}

export function useOfflineDesk(scope: string) {
  const [queue, setQueue] = useState<Queue>()
  const [warning, setWarning] = useState('')
  const reload = useCallback(async () => {
    try {
      setQueue(await deskQueue(scope))
      setWarning('')
    } catch {
      setWarning(storageError)
    }
  }, [scope])
  useEffect(() => {
    const refresh = () => void reload()
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [reload])
  const record = useCallback(
    async (value: string, source: 'camera' | 'manual') => {
      try {
        setQueue(await enqueue(scope, value, source))
        setWarning('')
        return 'Queued locally · Awaiting validation'
      } catch (error) {
        throw new QueueWarning(error instanceof QueueWarning ? error.message : storageError)
      }
    },
    [scope],
  )
  return { queue, warning, setQueue, setWarning, record }
}

export function Reconciliation({
  state,
  scope,
  path,
  operatorId,
  available,
  offline,
  refresh,
  busy,
}: {
  state: ReturnType<typeof useOfflineDesk>
  scope: string
  path: string
  operatorId: string
  available: boolean
  offline: boolean
  refresh: () => Promise<void>
  busy: boolean
}) {
  const { queue, setQueue, warning, setWarning } = state
  const [syncing, setSyncing] = useState(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const entries = queue?.entries ?? []
  const pending = entries.filter((row) => row.status === 'pending').length
  async function change(edit: (queue: Queue) => void) {
    try {
      setQueue(await deskQueue(scope, edit))
      setWarning('')
    } catch {
      setWarning(storageError)
    }
  }
  async function replay() {
    const current = await deskQueue(scope)
    for (const row of current.entries) {
      if (row.status !== 'pending') continue
      if (!active.current) return
      let result: ScanResult
      try {
        result = await api<ScanResult>(
          path,
          { code: row.code, source: row.source, operatorId },
          AbortSignal.timeout(12000),
        )
        if (!['accepted', 'used', 'invalid', 'wrong-event'].includes(result.status))
          throw new Error('Unconfirmed scan')
      } catch (error) {
        setWarning(
          'Sync paused. ' + errorMessage(error) + ' Unconfirmed scans remain on this device.',
        )
        return
      }
      setQueue(await settle(scope, row.id, result))
    }
  }
  async function sync() {
    setSyncing(true)
    setWarning('')
    try {
      if (navigator.locks) await navigator.locks.request('credence:' + scope, replay)
      else await replay()
    } catch {
      setWarning(storageError)
    } finally {
      if (active.current) {
        await refresh()
        setSyncing(false)
      }
    }
  }
  if (!available && !entries.length) return null
  return (
    <article className="card reconciliation" style={{ marginTop: 17 }}>
      <div className="section-head">
        <div>
          <h3>Offline check-in</h3>
          <span>{pending} pending · This browser only</span>
        </div>
        {available && (
          <button
            className="btn compact"
            role="switch"
            aria-label="Offline check-in"
            aria-checked={!!queue?.enabled}
            disabled={!queue || syncing || busy}
            onClick={() =>
              change((state) => {
                state.enabled = !state.enabled
              })
            }
          >
            Offline check-in {queue?.enabled ? 'on' : 'off'}
          </button>
        )}
      </div>
      <p className="fine">
        Enable on a trusted device before losing connection. Keep this desk open. Saved scans count
        only after the server accepts them.
      </p>
      {entries.length > 0 && (
        <>
          <hr className="divider" />
          <div className="section-head">
            <div>
              <h3>Reconcile scans</h3>
              <span>Check ticket endings and scan times before syncing.</span>
            </div>
            {pending > 0 && (
              <button
                className="btn small"
                disabled={busy || syncing || offline || !available}
                onClick={sync}
              >
                {syncing ? 'Syncing…' : 'Sync pending'}
              </button>
            )}
          </div>
          {!available && pending > 0 && (
            <p role="alert">
              Needs review · Desk unavailable. Pending scans cannot sync until access is restored.
            </p>
          )}
          {entries.map((row) => (
            <div className="activity-item" key={row.id}>
              <div className="avatar">
                {row.status === 'accepted' ? '✓' : row.status === 'pending' ? '◷' : '!'}
              </div>
              <p>
                <b>
                  …{row.ending} · {row.source}
                </b>
                <small>Scanned {new Date(row.at).toLocaleString()}</small>
                {row.status !== 'pending' && row.confirmedAt && (
                  <small>Server check-in {new Date(row.confirmedAt).toLocaleString()}</small>
                )}
              </p>
              <span className={'status ' + (row.status === 'accepted' ? '' : 'orange')}>
                {labels[row.status]}
              </span>
            </div>
          ))}
          <div className="reconcile-actions">
            {entries.length > pending && (
              <button
                className="btn ghost small"
                disabled={syncing}
                onClick={() =>
                  change((state) => {
                    state.entries = state.entries.filter((row) => row.status === 'pending')
                  })
                }
              >
                Clear results
              </button>
            )}
            {pending > 0 && (
              <button
                className="btn compact"
                disabled={busy || syncing}
                onClick={() => {
                  if (
                    !window.confirm(
                      'Discard these unsynced scans from this browser? This cannot be undone.',
                    )
                  )
                    return
                  const ids = new Set(
                    entries.filter((row) => row.status === 'pending').map((row) => row.id),
                  )
                  void change((state) => {
                    state.entries = state.entries.filter(
                      (row) => row.status !== 'pending' || !ids.has(row.id),
                    )
                  })
                }}
              >
                Discard pending
              </button>
            )}
          </div>
        </>
      )}
      {warning && <p role="alert">{warning}</p>}
    </article>
  )
}
