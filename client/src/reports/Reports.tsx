import { FeedbackPanel } from './Feedback.js'
import type { EventRecap } from '../../../shared/feedback.js'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Report, Summary, Roster } from '../../../shared/reports.js'
import { EventData, eventDate } from '../events/EventData.js'
import './reports.css'
const Chart = lazy(() => import('./Chart.js'))

export function Status({ status }: Pick<Summary, 'status'>) {
  return (
    <span className={'status ' + (status === 'draft' ? 'orange' : status)}>
      {{ draft: '◷ Draft', published: '● Published', closed: '● Closed' }[status]}
    </span>
  )
}
function Stat({
  icon,
  label,
  value,
  children,
}: {
  icon: string
  label: string
  value: number
  children: ReactNode
}) {
  return (
    <article className="card stat">
      <span className="stat-icon">{icon}</span>
      <div className="label">{label}</div>
      <div className="value">{value.toLocaleString('en-US')}</div>
      <div className="trend">{children}</div>
    </article>
  )
}
function AttendanceStat({
  counts,
}: {
  counts: Pick<Summary, 'checkedIn' | 'notCheckedIn' | 'attendance'>
}) {
  return (
    <Stat icon="✓" label="Checked in" value={counts.checkedIn}>
      {counts.attendance}% attendance
      <span className="not-checked-in">{counts.notCheckedIn} not checked in</span>
    </Stat>
  )
}

function Rows({ events, compact = false }: { events: Summary[]; compact?: boolean }) {
  const rows = compact ? events.filter((row) => row.upcoming).slice(0, 3) : events
  return (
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
      {rows.length ? (
        <div className="event-list">
          {rows.map((row) => (
            <Link key={row.id} className="event-row" to={'/manage/' + row.id}>
              <div className="date-tile">
                {eventDate(row, { month: 'short' }).toUpperCase()}
                <b>{eventDate(row, { day: '2-digit' })}</b>
              </div>
              <div>
                <strong>{row.name}</strong>
                <small>
                  {row.type} ·{' '}
                  {eventDate(row, {
                    ...(!compact && { year: 'numeric', month: 'short', day: 'numeric' }),
                    hour: 'numeric',
                    minute: '2-digit',
                  })}{' '}
                  · {row.registered} registered
                </small>
                {!compact && (
                  <small>
                    {row.checkedIn} checked in · {row.notCheckedIn} not checked in ·{' '}
                    {row.attendance}% attendance · {row.issued} certificates issued
                  </small>
                )}
              </div>
              <Status status={row.status} />
            </Link>
          ))}
        </div>
      ) : (
        <p className="sub">
          {events.length
            ? 'No upcoming events.'
            : 'No events yet. Create your first event to get started.'}
        </p>
      )}
    </article>
  )
}
function Spotlight({ event }: { event?: Summary }) {
  return (
    <article className="card">
      <div className="section-head">
        <div>
          <h3>Event spotlight</h3>
          <span>{event?.name}</span>
        </div>
        {event && (
          <span className="pill">
            {eventDate(event, { month: 'short', day: 'numeric' }).toUpperCase()}
          </span>
        )}
      </div>
      {event ? (
        <Link to={'/manage/' + event.id}>
          <div className="event-art">{'✦\u3000⌘\u3000✧'}</div>
          <div className="mini-meta">
            <span>Registration progress</span>
            <b style={{ color: 'var(--ink)' }}>
              {event.registered} / {event.capacity ?? 'Unlimited'}
            </b>
          </div>
          <div className="progress">
            <i style={{ width: (event.filled ?? 0) + '%' }} />
          </div>
          <div className="mini-meta">
            <span>
              {event.remaining === null ? 'Unlimited seats' : event.remaining + ' spots remaining'}
            </span>
            <span>{event.filled !== null && event.filled + '% full'}</span>
          </div>
        </Link>
      ) : (
        <p className="sub">Publish an event to track registration progress.</p>
      )}
    </article>
  )
}
function Recent({ activity }: { activity: Report['activity'] }) {
  const [all, setAll] = useState(false)
  return (
    <article className="card">
      <div className="section-head">
        <div>
          <h3>Recent activity</h3>
          <span>Little things happening</span>
        </div>
        {activity.length > 3 && (
          <button className="btn ghost small" onClick={() => setAll(!all)}>
            {all ? 'Show less' : 'See all'}
          </button>
        )}
      </div>
      <div className="activity">
        {activity.slice(0, all ? 10 : 3).map((item, i) => (
          <Link key={i} to={'/manage/' + item.id} className="activity-item">
            <div className="activity-icon">{item.kind === 'arrival' ? '✓' : '✉'}</div>
            <p>
              <b>{item.kind === 'arrival' ? 'Check-in' : 'New registration'}</b> for {item.name}
              <small>
                {new Date(item.at).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </small>
            </p>
          </Link>
        ))}
        {!activity.length && <p className="sub">No registrations or check-ins yet.</p>}
      </div>
    </article>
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
            <p className="sub">Choose an event to view its report or manage attendees.</p>
          </div>
          <Link className="btn" to="/events/new">
            ＋ Create event
          </Link>
        </div>
      )}
      <EventData<Report> path="/dashboard">
        {({ events, totals: t, series, activity }) =>
          compact ? (
            <div className="reports">
              <div className="stats dashboard-stats">
                <Stat icon="♧" label="Total registrations" value={t.registered}>
                  {t.student} students · {t.external} external
                </Stat>
                <AttendanceStat counts={t} />
                <Stat icon="▤" label="Certificates issued" value={t.issued}>
                  {t.eligible} eligible
                </Stat>
                <Stat icon="✦" label="Active events" value={t.active}>
                  {t.upcoming} coming up
                </Stat>
              </div>
              <div className="layout-two">
                <Rows events={events} compact />
                <Suspense fallback={<p role="status">Loading chart…</p>}>
                  <Chart series={series} />
                </Suspense>
              </div>
              <div className="layout-even" style={{ marginTop: 17 }}>
                <Spotlight
                  event={
                    events.find((e) => e.status === 'published' && e.upcoming) ??
                    events.find((e) => e.status === 'published')
                  }
                />
                <Recent activity={activity} />
              </div>
            </div>
          ) : (
            <Rows events={events} />
          )
        }
      </EventData>
    </>
  )
}

function Attendees({ row }: { row: Summary }) {
  const [q, setQ] = useState('')
  const [attendance, setAttendance] = useState('')
  const [page, setPage] = useState(1)
  const query = new URLSearchParams({
    q,
    page: String(page),
    ...(attendance && { attendance }),
  }).toString()
  return (
    <article className="card roster">
      <div className="section-head">
        <div>
          <h3>Registered attendees</h3>
          <span>
            {row.registered} registered · {row.checkedIn} checked in · {row.notCheckedIn} not
            checked in
          </span>
        </div>
        <div className="roster-filters">
          <select
            aria-label="Attendance filter"
            value={attendance}
            onChange={(e) => {
              setPage(1)
              setQ('')
              setAttendance(e.target.value)
            }}
          >
            <option value="">All attendees</option>
            <option value="in">Checked in</option>
            <option value="out">Not checked in</option>
          </select>
          <input
            aria-label="Search attendees"
            type="search"
            maxLength={100}
            placeholder="Search attendees"
            value={q}
            onChange={(e) => {
              setPage(1)
              setQ(e.target.value)
            }}
          />
        </div>
      </div>
      <EventData<Roster> key={query} path={'/events/' + row.id + '/registrations?' + query}>
        {({ rows, total, hasNext }) => (
          <>
            <p className="sub" role="status">
              {total} {total === 1 ? 'attendee' : 'attendees'}
              {attendance === 'out' && ' not checked in'}
              {attendance === 'in' && ' checked in'}
              {q.trim() && ' matching “' + q.trim() + '”'}
            </p>
            {rows.length ? (
              <div className="table-wrap" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {['Attendee', 'Type', 'Ticket', 'Check-in', 'Certificate'].map((title) => (
                        <th key={title}>{title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((person) => (
                      <tr key={person.id}>
                        <td>
                          <b>{person.name}</b>
                          <small>{person.email}</small>
                        </td>
                        <td>{person.type === 'student' ? 'Student' : 'External'}</td>
                        <td>{person.ending ? '…' + person.ending : '—'}</td>
                        <td>
                          <span className={'status ' + (person.at ? '' : 'orange')}>
                            {person.at ? 'Checked in' : 'Not checked in'}
                          </span>
                          {person.at && (
                            <small>
                              {eventDate(
                                { ...row, startAt: person.at },
                                { dateStyle: 'short', timeStyle: 'short' },
                              )}
                            </small>
                          )}
                        </td>
                        <td>
                          {person.revoked
                            ? 'Revoked'
                            : person.issued
                              ? 'Issued'
                              : person.eligible
                                ? 'Eligible'
                                : person.at
                                  ? 'Awaiting closure'
                                  : 'Not eligible'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sub">
                {q || attendance ? 'No matching attendees.' : 'No confirmed registrations yet.'}
              </p>
            )}
            {(page > 1 || hasNext) && (
              <div className="form-actions">
                <button
                  className="btn secondary small"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <span className="fine">
                  Page {page} · {total} results
                </span>
                <button
                  className="btn secondary small"
                  disabled={!hasNext}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </EventData>
    </article>
  )
}

export function ReportTabs({
  id,
  version,
  children,
  actions,
}: {
  id: string
  version: number
  children: ReactNode
  actions: ReactNode
}) {
  const [tab, setTab] = useState('Overview')
  return (
    <div className="reports">
      <div className="tabs" role="group" aria-label="Event views">
        {['Overview', 'Attendees', 'Feedback & recap'].map((label) => (
          <button
            key={label}
            aria-pressed={tab === label}
            className={tab === label ? 'active' : ''}
            onClick={() => setTab(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'Feedback & recap' ? (
        <EventData<EventRecap> key={id + version} path={'/events/' + id + '/recap'}>
          {(initial) => <FeedbackPanel initial={initial} id={id} />}
        </EventData>
      ) : (
        <EventData<Report> key={tab + version} path={'/events/' + id + '/report'}>
          {({ events, series }) => {
            const row = events[0]
            if (!row) return <p role="alert">Event unavailable.</p>
            if (tab === 'Attendees') return <Attendees row={row} />
            return (
              <>
                <div className="stats">
                  <Stat icon="♧" label="Registrations" value={row.registered}>
                    {row.capacity ? 'of ' + row.capacity + ' seats' : 'Unlimited seats'}
                  </Stat>
                  <AttendanceStat counts={row} />
                  <Stat icon="▤" label="Certificates issued" value={row.issued}>
                    {row.eligible} eligible
                  </Stat>
                  <Stat icon="✉" label="Feedback responses" value={row.feedback}>
                    After-event survey
                  </Stat>
                </div>
                <div className="layout-two">
                  <Suspense fallback={<p role="status">Loading chart…</p>}>
                    <Chart hourly series={series} />
                  </Suspense>
                  <article className="card">
                    <div className="section-head">
                      <div>
                        <h3>Event status</h3>
                        <span>
                          {row.student} students · {row.external} external
                        </span>
                      </div>
                      <Status status={row.status} />
                    </div>
                    <div className="activity">
                      {[
                        [
                          '✓',
                          'Registration',
                          row.status === 'published'
                            ? row.remaining === 0
                              ? 'At capacity'
                              : 'Open'
                            : row.status === 'draft'
                              ? 'Awaiting publication'
                              : 'Closed',
                        ],
                        ['⌗', 'Staff check-in', row.staff + ' staff assigned'],
                        [
                          '▤',
                          'Certificates',
                          row.status === 'closed'
                            ? row.eligible + ' eligible attendees'
                            : 'Eligible after closure',
                        ],
                      ].map(([icon, label, detail]) => (
                        <div className="activity-item" key={label}>
                          <div className="activity-icon">{icon}</div>
                          <p>
                            <b>{label}</b>
                            <small>{detail}</small>
                          </p>
                        </div>
                      ))}
                    </div>
                    {actions}
                  </article>
                </div>
              </>
            )
          }}
        </EventData>
      )}
      {tab === 'Overview' && children}
    </div>
  )
}
