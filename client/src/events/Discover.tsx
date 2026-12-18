import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  types,
  discoveryQuery,
  type PublicListing,
  type EventDetails,
} from '../../../shared/events.js'
import type { PublicUser } from '../../../shared/auth.js'
import { EventData, eventDate } from './EventData.js'
import { schedule } from './EventPages.js'
import './discovery.css'

const steps = [
  [
    '▤',
    'Register for an event',
    'Choose a workshop, talk or fest. When registration opens, sign up to get your personal QR ticket.',
  ],
  [
    '⌗',
    'Check in at the venue',
    'Show your QR ticket at the desk. Staff can also enter your ticket code by hand.',
  ],
  [
    '✓',
    'Verify a certificate',
    'After check-in, scan the QR on your issued certificate to confirm your name and event.',
  ],
]

function Listings({ events }: { events: EventDetails[] }) {
  return (
    <div className="event-list discovery-list">
      {events.map((event) => (
        <Link className="event-row" key={event.slug} to={'/events/' + event.slug}>
          <div className="date-tile">
            {eventDate(event, { month: 'short' }).toUpperCase()}
            <b>{eventDate(event, { day: '2-digit' })}</b>
          </div>
          <div>
            <strong>{event.name}</strong>
            <small>
              {event.type} · {schedule(event)}
            </small>
            <small>⌖ {event.venue}</small>
          </div>
          <span className="pill">View event →</span>
        </Link>
      ))}
    </div>
  )
}

export function Home({ user }: { user: PublicUser | null }) {
  return (
    <div className="discovery">
      <div className="banner welcome">
        <div>
          <span className="eyebrow">
            <i className="dot" /> CREDENCE · CAMPUS EVENTS
          </span>
          <h1>
            Find your next <span>campus event.</span>
          </h1>
          <p className="sub">
            Explore workshops, talks and fests. Hosting one? Publish your event and share a single
            link with your community.
          </p>
          <div className="welcome-actions">
            <Link className="btn" to="/events">
              Explore events →
            </Link>
            {user?.role !== 'staff' && (
              <Link
                className="btn secondary"
                state={{ createEvent: true }}
                to={user ? '/events/new' : '/register'}
              >
                ＋ Create event
              </Link>
            )}
            <Link
              className="btn ghost"
              to={!user ? '/login' : user.role === 'staff' ? '/check-in' : '/dashboard'}
            >
              {user ? 'My workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
        <div className="ticket-art" aria-hidden="true">
          <div className="ticket-back" />
          <div className="ticket-front">
            <span>
              ✦ <b>credence</b>
            </span>
            <div>✧ &emsp;⌘&emsp; ✧</div>
            <i />
          </div>
          <span className="ticket-seal">✓</span>
        </div>
      </div>
      <section id="how-it-works" tabIndex={-1} aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <div className="feature-steps">
          {steps.map(([icon, title, copy]) => (
            <article className="card" key={title}>
              <span className="avatar" aria-hidden="true">
                {icon}
              </span>
              <h3>{title}</h3>
              <p className="sub">{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="card upcoming">
        <div className="section-head">
          <h2>Upcoming events</h2>
          <Link to="/events" className="btn ghost small">
            All events →
          </Link>
        </div>
        <EventData<PublicListing> path="/public/events?upcoming=yes">
          {({ events }) =>
            events.length ? (
              <Listings events={events} />
            ) : (
              <p className="sub">
                No upcoming events yet. Check back when organizers publish new dates.
              </p>
            )
          }
        </EventData>
      </section>
    </div>
  )
}

export function Discover() {
  const [params, setParams] = useSearchParams()
  const parsed = discoveryQuery.safeParse({
    q: params.get('q') ?? undefined,
    type: params.get('type') ?? undefined,
    page: params.get('page') ?? undefined,
  })
  const { q, type, page = 1 } = parsed.success ? parsed.data : {}
  const [draft, setDraft] = useState<{ params: URLSearchParams; value: string }>()
  const search = draft?.params === params ? draft.value : (params.get('q') ?? '')
  const applyFilters = useCallback(
    (value: string, category = '') => {
      setDraft(undefined)
      const next = new URLSearchParams()
      if (value.trim()) next.set('q', value)
      if (category) next.set('type', category)
      if (next.toString() !== params.toString()) setParams(next, { replace: true })
    },
    [params, setParams],
  )
  useEffect(() => {
    if (draft?.params !== params) return
    const timer = window.setTimeout(() => applyFilters(draft.value, type), 250)
    return () => window.clearTimeout(timer)
  }, [applyFilters, draft, params, type])
  const filters = new URLSearchParams()
  if (q) filters.set('q', q)
  if (type) filters.set('type', type)
  const pageURL = (number: number) => {
    const next = new URLSearchParams(filters)
    if (number > 1) next.set('page', String(number))
    return '/events' + (next.size ? '?' + next.toString() : '')
  }
  const path = '/public' + pageURL(page)
  return (
    <div className="discovery">
      <div className="headrow">
        <div>
          <span className="eyebrow">
            <i className="dot" /> CAMPUS EVENTS
          </span>
          <h1>Explore events</h1>
          <p className="sub">Browse published events by date, or search by name and venue.</p>
        </div>
        <Link className="btn ghost small" to="/">
          ← Home
        </Link>
      </div>
      <article className="card">
        <form
          className="search-events"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            applyFilters(search.trim(), type)
          }}
        >
          <div className="field">
            <label htmlFor="event-query">Event or venue</label>
            <input
              type="search"
              maxLength={80}
              id="event-query"
              name="q"
              value={search}
              onChange={(event) => {
                const value = event.target.value
                if (value.trim()) setDraft({ params, value })
                else applyFilters('', type)
              }}
              placeholder="Search events"
            />
          </div>
          <div className="field">
            <label htmlFor="category">Event type</label>
            <select
              name="type"
              id="category"
              value={type ?? ''}
              onChange={(event) => applyFilters(search.trim(), event.target.value)}
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <button className="btn">Search</button>
          {params.size > 0 && (
            <Link className="btn ghost" to="/events" onClick={() => setDraft(undefined)}>
              Clear
            </Link>
          )}
        </form>
        <hr className="divider" />
        <EventData<PublicListing> key={path} path={path}>
          {({ events, hasNext }) => (
            <>
              {events.length ? (
                <Listings events={events} />
              ) : (
                <p className="sub" role="status">
                  {params.size
                    ? 'No events found. Try another name, venue or event type.'
                    : 'No events have been published yet.'}
                </p>
              )}
              {(page > 1 || hasNext) && (
                <nav className="form-actions" aria-label="Event pages">
                  {page > 1 && (
                    <Link className="btn secondary small" to={pageURL(page - 1)}>
                      ← Previous
                    </Link>
                  )}
                  {hasNext && (
                    <Link className="btn small" to={pageURL(page + 1)}>
                      Next →
                    </Link>
                  )}
                </nav>
              )}
            </>
          )}
        </EventData>
      </article>
    </div>
  )
}
