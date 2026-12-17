import { useEffect, useRef, useState, useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import ScannerModule from 'qr-scanner'
import type { DeskView, ScanResult } from '../../../shared/checkin.js'
import { api, ApiError, errorMessage } from '../api.js'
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

export function CheckInDesk({ organizer }: { organizer: boolean }) {
  const { id } = useParams()
  const path = '/check-in/' + id
  const [view, setView] = useState<DeskView>()
  const [failure, setFailure] = useState('')
  const [result, setResult] = useState<ScanResult>()
  const resultPanel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (result) resultPanel.current?.scrollIntoView({ block: 'nearest' })
  }, [result])
  const [error, setError] = useState('')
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
      const next = await api<DeskView>(path, undefined, controller.signal)
      if (!controller.signal.aborted) {
        setView(next)
        setFailure('')
      }
    } catch (e) {
      if (!controller.signal.aborted) {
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
    const hide = () => {
      if (document.hidden) setCamera(false)
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', hide)
    return () => {
      request.current?.abort()
      clearInterval(timer)
      window.removeEventListener('focus', reload)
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
      setError('')
      setCode('')
      try {
        const response = await api<ScanResult>(path, { code: value, source })
        setResult(response)
        if (!request.current?.signal.aborted) await refresh()
      } catch (e) {
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          request.current?.abort()
          setView(undefined)
          setFailure(errorMessage(e))
        } else setError('Could not confirm check-in. ' + errorMessage(e))
      } finally {
        pending.current = false
        setBusy(false)
      }
    },
    [path, refresh],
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
  if (!view)
    return failure ? (
      <article className="card">
        <p role="alert">{failure}</p>
        <button className="btn small" onClick={() => void refresh()}>
          Try again
        </button>
        {back}
      </article>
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
        <span className="status">● Desk open</span>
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
                setResult(undefined)
                setError('')
              }}
            >
              {camera ? 'Stop camera' : '⌗ Start camera scan'}
            </button>
          </div>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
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
              Validate ticket →
            </button>
          </form>
          <hr className="divider" />
          <div
            ref={resultPanel}
            id="scan-result"
            className={rejected ? 'rejected' : ''}
            role="status"
          >
            <div className="avatar">{rejected ? '!' : '✓'}</div>
            <div>
              <b>
                {busy
                  ? 'Checking ticket…'
                  : result
                    ? {
                        accepted: 'Checked in',
                        used: 'Already checked in',
                        invalid: 'Invalid ticket',
                        'wrong-event': 'Wrong event',
                      }[result.status]
                    : 'Ready to check in'}
              </b>
              <div className="fine">
                {result && 'name' in result ? (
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
              <span>Live tally</span>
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
              <small>{percent}% attendance</small>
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
      <div className="center" style={{ marginTop: 17 }}>
        {back}
      </div>
    </>
  )
}
