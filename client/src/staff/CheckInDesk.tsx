import { useEffect, useRef, useState, useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import ScannerModule from 'qr-scanner'
import type { DeskView, ScanResult } from '../../../shared/checkin.js'
import { api, ApiError, errorMessage } from '../api.js'
import { Reconciliation, useOfflineDesk } from './Reconciliation.js'
import { QueueWarning } from './offline.js'
import './checkin.css'

// Vite uses the ESM default export. NodeNext sees the package as CommonJS.
const QrScanner = ScannerModule as unknown as typeof import('qr-scanner').default

function Camera({ read, fail }: { read: (code: string) => void; fail: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const element = video.current!
    let active = true
    const scanner = new QrScanner(
      element,
      ({ data }) => {
        if (active) {
          active = false
          read(data)
        }
      },
      {
        preferredCamera: 'environment',
        returnDetailedScanResult: true,
        onDecodeError: (error) => {
          if (active && error !== QrScanner.NO_QR_CODE_FOUND) {
            active = false
            fail()
          }
        },
      },
    )
    scanner.start().catch(() => {
      if (active) fail()
    })
    return () => {
      active = false
      scanner.destroy()
    }
  }, [read, fail])
  return <video ref={video} aria-label="Ticket scanner" playsInline muted />
}

type Props = { organizer: boolean; operatorId: string }
export function CheckInDesk(props: Props) {
  const { id } = useParams()
  return <Desk key={props.operatorId + ':' + id} {...props} id={id!} />
}

function Desk({ organizer, operatorId, id }: Props & { id: string }) {
  const path = '/check-in/' + id
  const scope = operatorId + ':' + id
  const local = useOfflineDesk(scope)
  const { record } = local
  const enabled = !!local.queue?.enabled
  const [offline, setOffline] = useState(!navigator.onLine)
  const [queuedMessage, setQueued] = useState('')
  const queued = local.queue?.entries.some((entry) => entry.status === 'pending')
    ? queuedMessage
    : ''
  useEffect(() => {
    if (enabled)
      void QrScanner.createQrEngine()
        .then((engine) => {
          if (engine instanceof Worker) engine.terminate()
        })
        .catch(() => {})
  }, [enabled])
  const [view, setView] = useState<DeskView>()
  const [failure, setFailure] = useState('')
  const [result, setResult] = useState<ScanResult>()
  const resultPanel = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (result || queued || error) resultPanel.current?.scrollIntoView({ block: 'nearest' })
  }, [result, queued, error])
  const [camera, setCamera] = useState(false)
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [code, setCode] = useState('')
  const pending = useRef(false)
  const request = useRef<AbortController | null>(null)
  const refresh = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const next = await api<DeskView>(
        path,
        undefined,
        AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      )
      if (!controller.signal.aborted) {
        setOffline(false)
        setView(next)
        setFailure('')
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        if (!(e instanceof ApiError) || e.status >= 500) {
          setOffline(true)
          setFailure(errorMessage(e))
          return
        }
        setCamera(false)
        setResult(undefined)
        setView(undefined)
        setFailure(errorMessage(e))
      }
    }
  }, [path])
  useEffect(() => {
    const reload = () => void refresh()
    reload()
    const timer = setInterval(reload, 15000)
    window.addEventListener('focus', reload)
    const disconnect = () => setOffline(true)
    window.addEventListener('offline', disconnect)
    window.addEventListener('online', reload)
    const hide = () => {
      if (document.hidden) setCamera(false)
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', hide)
    return () => {
      request.current?.abort()
      clearInterval(timer)
      window.removeEventListener('focus', reload)
      window.removeEventListener('offline', disconnect)
      window.removeEventListener('online', reload)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', hide)
    }
  }, [refresh])
  const submit = useCallback(
    async (value: string, source: 'manual' | 'camera') => {
      if (pending.current) return
      pending.current = true
      setBusy(true)
      setCamera(false)
      setResult(undefined)
      setQueued('')
      setError('')
      setCode('')
      try {
        if (!navigator.onLine) throw new TypeError('Offline')
        const response = await api<ScanResult>(
          path,
          { code: value, source, operatorId },
          AbortSignal.timeout(12000),
        )
        setResult(response)
        if (!request.current?.signal.aborted) await refresh()
      } catch (e) {
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          request.current?.abort()
          setView(undefined)
          setFailure(errorMessage(e))
        } else if (!(e instanceof ApiError) || e.status >= 500) {
          setOffline(true)
          if (enabled) {
            try {
              setQueued(await record(value, source))
            } catch (issue) {
              setError(issue instanceof QueueWarning ? issue.message : 'Could not store scan.')
            }
          } else setError('Offline check-in is off. Could not confirm or save this scan.')
        } else setError('Could not confirm check-in. ' + errorMessage(e))
      } finally {
        pending.current = false
        setBusy(false)
      }
    },
    [path, refresh, operatorId, record, enabled],
  )
  const read = useCallback((value: string) => void submit(value, 'camera'), [submit])
  const fail = useCallback(() => {
    setCamera(false)
    setError('Camera unavailable. Allow camera access or enter the ticket code below.')
  }, [])
  const back = (
    <Link className="btn ghost small" to={organizer ? '/manage/' + id : '/check-in'}>
      {organizer ? 'Manage event' : 'All assignments'}
    </Link>
  )
  const reconciliation = (
    <Reconciliation
      state={local}
      scope={scope}
      path={path}
      operatorId={operatorId}
      available={!!view}
      offline={offline}
      refresh={refresh}
      busy={busy}
    />
  )
  if (!view)
    return failure ? (
      <>
        <article className="card">
          <p role="alert">{failure}</p>
          <button className="btn small" onClick={() => void refresh()}>
            Try again
          </button>
          {back}
        </article>
        {reconciliation}
      </>
    ) : (
      <p role="status">Opening desk…</p>
    )
  const { desk, total, registered, percent, recent } = view
  const clock = (at: string) =>
    new Date(at).toLocaleTimeString('en-US', {
      timeZone: desk.timeZone,
      hour: 'numeric',
      minute: '2-digit',
    })
  const rejected = error || (result && result.status !== 'accepted')
  return (
    <>
      <div className="headrow">
        <div>
          <span className="eyebrow">
            <i className="dot" /> STAFF CHECK-IN
          </span>
          <h1>Welcome them in.</h1>
          <p className="sub">{desk.name} · Check each valid ticket in once.</p>
        </div>
        <span className={offline ? 'status orange' : 'status'}>
          {offline ? '● Offline' : '● Desk open'}
        </span>
      </div>
      <div className="layout-two desk">
        <article className="card lift">
          <div className="section-head">
            <div>
              <h3>Scan attendee ticket</h3>
              <span>Allow camera access to scan an attendee’s ticket.</span>
            </div>
            <span className="pill">CAMERA SCANNER</span>
          </div>
          <div className="scanner">
            {camera && <Camera read={read} fail={fail} />}
            <div className="scan-box" />
            <div className="scanner-label">Position the QR code inside the frame</div>
          </div>
          <div className="center" style={{ marginTop: 15 }}>
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                setCamera(!camera)
                setQueued('')
                setResult(undefined)
                setError('')
              }}
            >
              {camera ? 'Stop camera' : '⌗ Start camera scan'}
            </button>
          </div>
        </article>
        <article className="card">
          <span className="eyebrow">MANUAL FALLBACK</span>
          <h2>Enter ticket code</h2>
          <p className="sub" style={{ fontSize: 12, marginBottom: 18 }}>
            Can’t scan? Type the code printed above the QR ticket.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submit(code, 'manual')
            }}
          >
            <div className="field">
              <label htmlFor="ticketCode">Ticket code</label>
              <input
                id="ticketCode"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                maxLength={80}
                autoComplete="off"
                placeholder="CR-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              />
            </div>
            <button className="btn wide" style={{ marginTop: 13 }} disabled={busy}>
              {offline && enabled ? 'Queue ticket →' : 'Validate ticket →'}
            </button>
          </form>
          <hr className="divider" />
          <div
            ref={resultPanel}
            id="scan-result"
            className={rejected ? 'rejected' : ''}
            role={error ? 'alert' : 'status'}
          >
            <div className="avatar">{rejected ? '!' : queued ? '◷' : '✓'}</div>
            <div>
              <b>
                {busy
                  ? 'Checking ticket…'
                  : error ||
                    queued ||
                    (result
                      ? {
                          accepted: 'Checked in',
                          used: 'Already checked in',
                          invalid: 'Invalid ticket',
                          'wrong-event': 'Wrong event',
                        }[result.status]
                      : 'Ready to check in')}
              </b>
              <div className="fine">
                {queued ? (
                  'Pending scans do not count toward attendance.'
                ) : result && 'name' in result ? (
                  <>
                    {result.name} · {result.type} · {clock(result.at)}
                    <br />
                    {desk.name}
                  </>
                ) : result?.status === 'wrong-event' ? (
                  'This ticket belongs to another event.'
                ) : result?.status === 'invalid' ? (
                  'Check the code and try again.'
                ) : (
                  'Checking tickets for ' + desk.name
                )}
              </div>
            </div>
          </div>
          <p className="fine" style={{ marginTop: 16 }}>
            The server confirms the event, attendee, and current check-in status before recording a
            scan. A repeated scan won’t create a second check-in.
          </p>
        </article>
      </div>
      <div className="layout-even desk" style={{ marginTop: 17 }}>
        <article className="card">
          <div className="section-head">
            <div>
              <h3>Event check-ins</h3>
              <span>{offline ? 'Last confirmed tally' : 'Live tally'}</span>
            </div>
            <span className="pill">{total}</span>
          </div>
          <div className="mini-stat">
            <span className="verify-seal">✓</span>
            <div>
              <b>
                {total}{' '}
                <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                  of {registered} registered
                </span>
              </b>
              <small>
                {percent}% attendance · {view.notCheckedIn} not checked in
              </small>
            </div>
          </div>
        </article>
        <article className="card">
          <div className="section-head">
            <div>
              <h3>Recently checked in</h3>
              <span>Latest arrivals</span>
            </div>
            <button className="btn ghost small" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Collapse' : 'View log'}
            </button>
          </div>
          {!recent.length && <p className="fine">No arrivals yet.</p>}
          {recent.slice(0, expanded ? 10 : 1).map((row) => (
            <div key={row.id} className="activity-item">
              <div className="avatar">
                {row.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')}
              </div>
              <p>
                <b>{row.name}</b>
                <small>
                  {clock(row.at)} · …{row.ending}
                </small>
              </p>
              <span className="status" style={{ marginLeft: 'auto' }}>
                ✓ In
              </span>
            </div>
          ))}
        </article>
      </div>
      {reconciliation}
      <div className="center" style={{ marginTop: 17 }}>
        {back}
      </div>
    </>
  )
}
