import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { verificationCode, type Verification } from '../../../shared/certificates.js'
import { api, errorMessage } from '../api.js'
import { eventDate } from '../events/EventData.js'
import './verify.css'

export function Verify() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const [input, setInput] = useState(code)
  const [query, setQuery] = useState(code ? { code } : null)
  return (
    <div className="center verification">
      <span className="eyebrow">CREDENCE · PUBLIC VERIFICATION</span>
      <h1>A certificate you can trust.</h1>
      <p className="sub">
        Scan the certificate QR code or enter its verification code to confirm this credential.
      </p>
      <article className="card lift">
        <form
          className="field"
          onSubmit={(e) => {
            e.preventDefault()
            const normalized = verificationCode.safeParse(input)
            if (normalized.success && normalized.data !== code) {
              navigate('/verify/' + normalized.data, { replace: true })
              return
            }
            setQuery({ code: input })
          }}
        >
          <label htmlFor="certCode">Certificate verification code</label>
          <div className="verify-input">
            <input
              id="certCode"
              value={input}
              autoComplete="off"
              spellCheck={false}
              maxLength={64}
              placeholder="CR-CERT-…"
              required
              onChange={(e) => {
                setInput(e.target.value)
                setQuery(null)
              }}
            />
            <button className="btn small">Verify</button>
          </div>
        </form>
        <p className="fine">Use the code printed beside the QR on your certificate.</p>
      </article>
      <div aria-live="polite">{query && <Lookup query={query} />}</div>
    </div>
  )
}

function Lookup({ query }: { query: { code: string } }) {
  const [response, setResponse] = useState<{
    query: typeof query
    result?: Verification
    error?: string
  }>()
  const parsed = verificationCode.safeParse(query.code)
  const code = parsed.data
  useEffect(() => {
    if (!code) return
    const controller = new AbortController()
    api<Verification>('/verify/' + code, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setResponse({ query, result })
      })
      .catch((e) => {
        if (!controller.signal.aborted) setResponse({ query, error: errorMessage(e) })
      })
    return () => controller.abort()
  }, [query, code])
  if (!code) return <Rejected revoked={false} />
  if (response?.query !== query) return <p role="status">Checking certificate…</p>
  if (!response.result)
    return <p role="alert">Verification unavailable. {response.error} Select Verify to retry.</p>
  const result = response.result
  if (result.status !== 'valid') return <Rejected revoked={result.status === 'revoked'} />
  const { title, recipient, event, issuedAt } = result
  return (
    <article className="card credential">
      <div className="verify-seal" aria-hidden="true">
        ✓
      </div>
      <span className="status">VERIFIED CREDENTIAL</span>
      <h2>{title}</h2>
      <p className="sub">This certificate is valid and was issued by the event organizer.</p>
      <hr className="divider" />
      <div className="layout-even">
        <div>
          <small className="fine">RECIPIENT</small>
          <p>{recipient}</p>
        </div>
        <div>
          <small className="fine">EVENT</small>
          <p>{event.name}</p>
          <small className="fine">
            {eventDate(event, { dateStyle: 'medium' })} · {event.venue}
          </small>
        </div>
        <div>
          <small className="fine">ISSUED</small>
          <p>{eventDate({ startAt: issuedAt, timeZone: event.timeZone }, { dateStyle: 'long' })}</p>
        </div>
        <div>
          <small className="fine">STATUS</small>
          <p style={{ color: 'var(--green)' }}>Valid · Checked-in attendee</p>
        </div>
      </div>
    </article>
  )
}

function Rejected({ revoked }: { revoked: boolean }) {
  return (
    <article className="card credential rejected">
      <div className="verify-seal" aria-hidden="true">
        ×
      </div>
      <span className="status orange">{revoked ? 'REVOKED' : 'INVALID'}</span>
      <h2>{revoked ? 'Certificate revoked' : 'Invalid certificate'}</h2>
      <p className="sub">
        {revoked
          ? 'The organizer revoked this certificate. It is no longer valid.'
          : 'No valid certificate was found. Check the code and try again.'}
      </p>
    </article>
  )
}
