import type { Ticket } from '../../../shared/registration.js'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { EventDetails, ManagedEvent } from '../../../shared/events.js'
import { api, ApiError, errorMessage } from '../api.js'
import { StaffPanel } from '../staff/Staff.js'
import { RegistrationForm, Waitlist } from './Registration.js'
import {
  audienceNames,
  eventDate,
  EventData,
  type EventResponse,
  type Notify,
} from './EventData.js'

function Status({ status }: Pick<EventDetails, 'status'>) {
  const label = { draft: '◷ Draft', published: '● Published', closed: '● Closed' }
  return (
    <span className={'status ' + (status === 'draft' ? 'orange' : status)}>{label[status]}</span>
  )
}

export function schedule(event: EventDetails) {
  return (
    eventDate(event, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) +
    ' · ' +
    eventDate(event, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  )
}

export function EventList({ compact = false }: { compact?: boolean }) {
  return (
    <>
      {!compact && (
        <div className="headrow">
          <div>
            <span className="eyebrow">✦ EVENT CONTROL</span>
            <h1>Event management</h1>
            <p className="sub">Choose an event to edit, publish, share or close.</p>
          </div>
          <Link className="btn" to="/events/new">
            ＋ Create event
          </Link>
        </div>
      )}
      <article className="card">
        <div className="section-head">
          <div>
            <h3>{compact ? 'Upcoming events' : 'All events'}</h3>
            {compact && <span>Your next moments, all in one place.</span>}
          </div>
          {compact && (
            <Link className="btn ghost small" to="/manage">
              All events →
            </Link>
          )}
        </div>
        <EventData<{ events: ManagedEvent[] }> path="/events">
          {({ events }) => {
            const visible = compact
              ? events
                  .filter(
                    (event) => event.status !== 'closed' && Date.parse(event.startAt) >= Date.now(),
                  )
                  .slice(0, 3)
              : events
            return visible.length ? (
              <div className="event-list">
                {visible.map((event) => (
                  <Link className="event-row" key={event.id} to={'/manage/' + event.id}>
                    <div className="date-tile">
                      {eventDate(event, { month: 'short' }).toUpperCase()}
                      <b>{eventDate(event, { day: '2-digit' })}</b>
                    </div>
                    <div>
                      <strong>{event.name}</strong>
                      <small>
                        {event.type} · {schedule(event)}
                      </small>
                    </div>
                    <Status status={event.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="sub">
                {compact && events.length ? 'No upcoming events.' : 'No events yet.'}
              </p>
            )
          }}
        </EventData>
      </article>
    </>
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
      </div>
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
            <div>
              <h3>Event status</h3>
              <span>
                {draft
                  ? 'Only you can see this draft.'
                  : closed
                    ? 'Registration is closed.'
                    : 'Your event page is live.'}
              </span>
            </div>
            <Status status={event.status} />
          </div>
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
                <hr className="divider" />
                <Link className="btn secondary small" to={'/check-in/' + event.id}>
                  Open check-in desk
                </Link>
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
        </article>
      </div>
      {!draft && <Waitlist event={event} notify={notify} />}
      <StaffPanel id={event.id} closed={closed} notify={notify} />
    </div>
  )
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
      {({ event }) => (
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
                <h1>{event.name}</h1>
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
                <p className="sub event-summary">{event.description}</p>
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
      )}
    </EventData>
  )
}
