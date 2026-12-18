import type { Ticket } from '../../../shared/registration.js'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { EventDetails, ManagedEvent } from '../../../shared/events.js'
import { api, ApiError, errorMessage } from '../api.js'
import { StaffPanel } from '../staff/Staff.js'
import { Certificates } from '../certificates/Certificates.js'
import { RegistrationForm, Waitlist } from './Registration.js'
import {
  audienceNames,
  eventDate,
  EventData,
  type EventResponse,
  type Notify,
} from './EventData.js'

import { ReportTabs } from '../reports/Reports.js'

export function schedule(event: EventDetails) {
  return (
    eventDate(event, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) +
    ' · ' +
    eventDate(event, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  )
}

export function ManageEvent({ notify }: { notify: Notify }) {
  const { id } = useParams()
  return (
    <EventData<EventResponse> path={'/events/' + id}>
      {({ event }) => <Controls initial={event} notify={notify} />}
    </EventData>
  )
}

function Controls({ initial, notify }: { initial: ManagedEvent; notify: Notify }) {
  const navigate = useNavigate()
  const [event, setEvent] = useState(initial)
  const [reportVersion, refreshReport] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const path = '/events/' + event.slug
  const url = new URL(path, window.location.origin).href
  const draft = event.status === 'draft'
  const closed = event.status === 'closed'
  async function transition(action: 'publish' | 'close') {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const response = await api<EventResponse>('/events/' + event.id + '/' + action, {
        revision: event.revision,
      })
      setEvent(response.event)
      setConfirming(false)
      notify(action === 'publish' ? 'Event published!' : 'Event closed.')
    } catch (error) {
      setError(errorMessage(error))
      setConflict(error instanceof ApiError && error.status === 409)
    } finally {
      setPending(false)
    }
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(url)
      notify('Public link copied.')
    } catch {
      notify('Select the public link to copy it manually.')
    }
  }
  return (
    <div className="event-management">
      <div className="headrow">
        <div>
          <span className="eyebrow">✦ EVENT CONTROL</span>
          <h1>{event.name}</h1>
          <p className="sub">
            {schedule(event)} · {event.venue}
          </p>
        </div>
        <div className="right">
          {!draft && (
            <Link className="btn secondary small" to={path}>
              View public page ↗
            </Link>
          )}
          {!draft && !closed && (
            <Link className="btn small" to={'/check-in/' + event.id}>
              Open check-in desk
            </Link>
          )}
        </div>
      </div>
      <ReportTabs
        key={event.revision}
        version={reportVersion}
        id={event.id}
        actions={
          <div style={{ marginTop: 18 }}>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {conflict ? (
              <button className="btn small" onClick={() => location.reload()}>
                Reload event
              </button>
            ) : draft ? (
              <button className="btn" disabled={pending} onClick={() => transition('publish')}>
                {pending ? 'Publishing…' : 'Publish event ↗'}
              </button>
            ) : (
              !closed && (
                <>
                  {confirming ? (
                    <>
                      <p className="sub">
                        Closing ends registration and locks editing. This cannot be undone.
                      </p>
                      <div className="form-actions">
                        <button
                          className="btn secondary small"
                          disabled={pending}
                          onClick={() => setConfirming(false)}
                        >
                          Cancel
                        </button>
                        <button
                          className="btn small"
                          disabled={pending}
                          onClick={() => transition('close')}
                        >
                          {pending ? 'Closing…' : 'Confirm closure'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      className="btn secondary small danger"
                      onClick={() => setConfirming(true)}
                    >
                      Close event
                    </button>
                  )}
                </>
              )
            )}
          </div>
        }
      >
        <Certificates id={event.id} closed={closed} onIssue={() => refreshReport((n) => n + 1)} />
        <div className="layout-two">
          <article className="card">
            <div className="section-head">
              <div>
                <h3>Event details</h3>
                <span>{event.type}</span>
              </div>
              <Link to="/manage" className="btn ghost small">
                All events →
              </Link>
            </div>
            {event.coverUrl && <img className="event-art" alt="Event cover" src={event.coverUrl} />}
            <p className="sub event-summary">{event.description}</p>
            <hr className="divider" />
            <div className="layout-even">
              <div>
                <h3>Who can register?</h3>
                <p className="sub">{event.audience.map((key) => audienceNames[key]).join(' · ')}</p>
              </div>
              <div>
                <h3>Capacity</h3>
                <p className="sub">{event.capacity ?? 'Unlimited'}</p>
              </div>
            </div>
          </article>
          <article className="card">
            <div className="section-head">
              <h3>Event settings</h3>
              {!closed && (
                <button
                  className="btn small"
                  disabled={pending}
                  onClick={() => navigate('/manage/' + event.id + '/edit')}
                >
                  Edit event
                </button>
              )}
            </div>
            {draft && <p className="sub">Only you can see this draft.</p>}
            {!draft && (
              <>
                <a className="event-link" href={path}>
                  {url}
                </a>
                <button className="btn secondary small" onClick={share}>
                  Copy link
                </button>
              </>
            )}
          </article>
        </div>
        {!draft && (
          <Waitlist event={event} notify={notify} onPromote={() => refreshReport((n) => n + 1)} />
        )}
        <StaffPanel
          id={event.id}
          closed={closed}
          notify={notify}
          onRemove={() => refreshReport((n) => n + 1)}
        />
      </ReportTabs>
    </div>
  )
}

function publicDescription(description: string) {
  const [first, ...rest] = description.trim().split(/\r?\n\s*\r?\n/)
  return first && first.length <= 180 && rest.length
    ? { intro: first, body: rest.join('\n\n') }
    : { intro: '', body: description }
}

export function PublicEvent({
  organizer,
  onTicket,
}: {
  organizer: boolean
  onTicket: (ticket: Ticket) => void
}) {
  const { slug } = useParams()
  return (
    <EventData<{ event: EventDetails }> path={'/public/events/' + slug}>
      {({ event }) => {
        const { intro, body } = publicDescription(event.description)
        const year = event.name.match(/\s+\d{4}$/)?.[0]
        return (
          <>
            <div className="headrow">
              <div className="crumb">
                <Link to="/events">Explore events</Link> <span>/</span> {event.name}
              </div>
              {organizer && (
                <Link className="btn ghost small" to="/manage">
                  ← Organizer view
                </Link>
              )}
            </div>
            <div className="public-layout">
              <article>
                <div className="banner">
                  <span className="eyebrow">
                    <i className="dot" />
                    {
                      {
                        closed: 'EVENT CLOSED',
                        open: 'REGISTRATION OPEN',
                        full: 'EVENT FULL',
                        waitlist: 'WAITLIST OPEN',
                      }[event.availability]
                    }
                  </span>
                  <h1>
                    {year ? (
                      <>
                        {event.name.slice(0, -year.length)}
                        <span style={{ color: 'var(--coral-dark)' }}>{year}</span>
                      </>
                    ) : (
                      event.name
                    )}
                  </h1>
                  {intro && <p className="sub">{intro}</p>}
                  <div className="chips">
                    <span className="pill">✦ {event.type}</span>
                    <span className="pill">◷ {schedule(event)}</span>
                    <span className="pill">⌖ {event.venue}</span>
                  </div>
                  <div className="public-art">
                    {event.coverUrl ? <img alt="Event cover" src={event.coverUrl} /> : '✧　⌘　✧'}
                  </div>
                </div>
                <article className="card event-info">
                  <h3>About the event</h3>
                  <p className="sub event-summary">{body}</p>
                  <hr className="divider" />
                  <div className="layout-even">
                    <div>
                      <b>Capacity</b>
                      <p className="fine">{event.capacity ?? 'Unlimited'}</p>
                    </div>
                    <div>
                      <b>Who can join</b>
                      <p className="fine">
                        {event.audience.map((key) => audienceNames[key]).join(' · ')}
                      </p>
                    </div>
                  </div>
                </article>
              </article>
              <RegistrationForm onTicket={onTicket} event={event} />
            </div>
          </>
        )
      }}
    </EventData>
  )
}
