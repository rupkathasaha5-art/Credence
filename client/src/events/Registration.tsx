import { FeedbackForm } from '../reports/Feedback.js'
import { useState, type FormEvent } from 'react'
import {
  registrationInput,
  type RegistrationResult,
  type Ticket,
  type Queue,
} from '../../../shared/registration.js'
import type { EventDetails, ManagedEvent } from '../../../shared/events.js'
import { api, ApiError, errorMessage } from '../api.js'
import { EventData, audienceNames, type Notify } from './EventData.js'
import './registration.css'

export function RegistrationForm({
  event,
  onTicket,
}: {
  event: EventDetails
  onTicket: (ticket: Ticket) => void
}) {
  const [availability, setAvailability] = useState(event.availability)
  const [result, setResult] = useState<Extract<RegistrationResult, { status: 'waitlisted' }>>()
  const [update, setUpdate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const path = '/public/events/' + event.slug + '/registrations'
  const waiting = availability === 'waitlist'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const data = registrationInput.safeParse({
      ...Object.fromEntries(new FormData(e.currentTarget)),
      joinWaitlist: waiting,
    })
    if (!data.success) return setError(data.error.issues[0]?.message ?? 'Check your details.')
    setBusy(true)
    setError('')
    try {
      const result = await api<RegistrationResult>(path, data.data)
      if (result.status === 'confirmed') onTicket(result)
      else setResult(result)
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'WAITLIST_ONLY') setAvailability('waitlist')
        if (error.code === 'FULL') setAvailability('full')
        if (error.code === 'EVENT_CLOSED') setAvailability('closed')
      }
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  async function refresh() {
    if (busy || !result) return
    setBusy(true)
    setError('')
    setUpdate('')
    try {
      const latest = await api<
        Ticket | { status: 'closed' } | { status: 'waitlisted'; position: number }
      >(path + '/status', { statusKey: result.statusKey }, AbortSignal.timeout(15000))
      if (latest.status === 'waitlisted') {
        const checkedAt = new Date().toLocaleTimeString()
        const change =
          latest.position === result.position
            ? 'You’re still #' + latest.position + ' on the waitlist.'
            : 'Your position changed from #' + result.position + ' to #' + latest.position + '.'
        setResult({ ...result, position: latest.position })
        setUpdate('Checked at ' + checkedAt + '. ' + change)
      } else if (latest.status === 'confirmed') onTicket(latest)
      else {
        setResult(undefined)
        setAvailability('closed')
      }
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (result)
    return (
      <aside className="card lift">
        <span className="eyebrow">WAITLISTED</span>
        <h2>You’re on the waitlist</h2>
        <p className="sub">
          Your position is <b>#{result.position}</b>. You don’t have a confirmed seat yet. Keep this
          page open to check for updates.
        </p>
        <button
          type="button"
          className="btn secondary small mt-4"
          disabled={busy}
          onClick={refresh}
        >
          {busy ? 'Checking…' : 'Check status'}
        </button>
        <div role="status" aria-atomic="true">
          {update && <p className="mt-4">{update}</p>}
        </div>
        {error && <p role="alert">{error}</p>}
      </aside>
    )
  if (availability === 'closed' || availability === 'full')
    return (
      <aside className="card lift" role="status">
        <span className="eyebrow">REGISTRATION</span>
        <h2>{availability === 'closed' ? 'Event closed' : 'Event full'}</h2>
        <p className="sub">
          {availability === 'closed'
            ? 'This event is closed. Registration has ended.'
            : 'All seats are taken. There is no open waitlist.'}
        </p>
        {availability === 'closed' && <FeedbackForm slug={event.slug} />}
      </aside>
    )
  return (
    <aside className="card lift registration">
      <span className="eyebrow">{waiting ? 'WAITLIST OPEN' : 'SAVE YOUR SEAT'}</span>
      <h2>{waiting ? 'Join the waitlist' : 'Join us'}</h2>
      <p className="sub">
        {waiting
          ? 'All seats are taken. Joining the waitlist does not guarantee a seat.'
          : 'It’s free to attend. Your QR ticket arrives after registration.'}
      </p>
      <form onSubmit={submit} aria-busy={busy}>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="participant">Full name</label>
            <input
              name="name"
              id="participant"
              autoComplete="name"
              placeholder="Your name"
              maxLength={80}
              required
            />
          </div>
          <div className="field full">
            <label htmlFor="participant-email">Email address</label>
            <input
              id="participant-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              maxLength={254}
              required
            />
          </div>
          <div className="field full">
            <label htmlFor="participant-type">I’m attending as</label>
            <select id="participant-type" name="type">
              {event.audience.map((type) => (
                <option value={type} key={type}>
                  {type === 'student' ? 'Student' : 'External participant'}
                </option>
              ))}
            </select>
          </div>
          <div className="field full">
            <label htmlFor="organization">College / organization</label>
            <input
              id="organization"
              name="organization"
              autoComplete="organization"
              maxLength={160}
              placeholder="Optional"
            />
          </div>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button type="submit" className="btn wide" disabled={busy}>
          {busy ? 'Submitting…' : waiting ? 'Join waitlist →' : 'Register for free →'}
        </button>
        <p className="fine center">One registration per email address for this event.</p>
      </form>
    </aside>
  )
}

export function Waitlist({
  event,
  notify,
  onPromote,
}: {
  event: ManagedEvent
  notify: Notify
  onPromote: () => void
}) {
  const [version, reload] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const path = '/events/' + event.id + '/waitlist'
  async function promote(id: string) {
    setPending(true)
    setError('')
    try {
      const { delivery } = await api<{ delivery: string }>(path + '/' + id + '/promote', {})
      onPromote()
      notify(
        delivery === 'sent'
          ? 'Seat confirmed. Ticket emailed.'
          : 'Seat confirmed. Ticket email unavailable. The attendee can use Check status.',
      )
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      reload((v) => v + 1)
      setPending(false)
    }
  }
  return (
    <article className="card event-info">
      <div className="section-head">
        <div>
          <h3>Waitlist</h3>
          <span>
            {event.status === 'closed'
              ? 'Event closed'
              : event.waitlistEnabled
                ? 'New entries enabled'
                : 'New entries disabled'}
          </span>
        </div>
        <button
          className="btn ghost small"
          onClick={() => {
            setError('')
            reload((v) => v + 1)
          }}
        >
          Refresh waitlist
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <EventData<Queue> key={event.status + '-' + version} path={path}>
        {({ entries, canPromote }) =>
          entries.length ? (
            <div className="event-list">
              {!canPromote && event.status === 'published' && (
                <p className="sub">Increase capacity to make a seat available.</p>
              )}
              {entries.map((entry) => (
                <div key={entry.id} className="staff-row">
                  <span className="pill">#{entry.position}</span>
                  <strong>
                    {entry.name} · {entry.email}
                  </strong>
                  <span>{audienceNames[entry.type]}</span>
                  {entry.position === 1 && canPromote && (
                    <button
                      disabled={pending}
                      className="btn small"
                      onClick={() => promote(entry.id)}
                    >
                      Confirm seat
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="sub">No one is waiting.</p>
          )
        }
      </EventData>
    </article>
  )
}
