import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useLocation } from 'react-router-dom'
import { api, errorMessage } from '../api.js'
import { EventData, eventDate, type Notify } from '../events/EventData.js'
import {
  accept,
  invite,
  type Desk,
  type InviteInfo,
  type StaffEntry,
} from '../../../shared/staff.js'
import type { Identity, PublicUser } from '../../../shared/auth.js'
import { Brand } from '../Shell.js'

export function StaffPanel({
  id,
  closed,
  notify,
}: {
  id: string
  closed: boolean
  notify: Notify
}) {
  const path = '/events/' + id + '/staff'
  return (
    <article className="card event-info">
      <div className="section-head">
        <div>
          <h3>Check-in staff</h3>
          <span>Manage access to this event’s desk.</span>
        </div>
        <span className="pill">EVENT STAFF</span>
      </div>
      <EventData<{ staff: StaffEntry[] }> path={path}>
        {({ staff }) => <Roster initial={staff} path={path} closed={closed} notify={notify} />}
      </EventData>
    </article>
  )
}

function Roster({
  initial,
  path,
  closed,
  notify,
}: {
  initial: StaffEntry[]
  path: string
  closed: boolean
  notify: Notify
}) {
  const [rows, setRows] = useState(initial)
  const [email, setEmail] = useState('')
  const [link, setLink] = useState<{ id: string; url: string }>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function create(e: FormEvent) {
    e.preventDefault()
    const parsed = invite.safeParse({ email })
    if (!parsed.success) return setError('Enter a valid email address.')
    setPending(true)
    setError('')
    try {
      const { member, token } = await api<{ member: StaffEntry; token: string }>(path, parsed.data)
      setRows((list) => [...list, member])
      setEmail('')
      setLink({ id: member.id, url: location.origin + '/invite#' + token })
      notify('Invitation ready. Share the link privately.')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }
  async function remove(row: StaffEntry) {
    if (!window.confirm('Remove desk access and any invitation for ' + row.email + '?')) return
    setPending(true)
    setError('')
    try {
      await api(path + '/' + row.id, {}, undefined, { method: 'DELETE' })
      setRows((list) => list.filter((item) => item.id !== row.id))
      if (row.id === link?.id) setLink(undefined)
      notify('Access removed.')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      {!closed && (
        <form onSubmit={create} className="staff-form">
          <div className="field">
            <label htmlFor="staff-email">Staff email</label>
            <input
              id="staff-email"
              type="email"
              value={email}
              required
              placeholder="crew@college.edu"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <button className="btn" disabled={pending}>
            Create invitation
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {link && !closed && (
        <div className="event-info">
          <div className="field">
            <label htmlFor="invite-url">Private invitation link</label>
            <input id="invite-url" readOnly value={link.url} onFocus={(e) => e.target.select()} />
          </div>
          <p className="fine">
            Share only with the intended staff member. This link works once, expires in 24 hours and
            is shown only here. No email is sent.
          </p>
          <button
            className="btn secondary small"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link.url)
                notify('Invitation link copied.')
              } catch {
                notify('Select and copy the link manually.')
              }
            }}
          >
            Copy invitation
          </button>
        </div>
      )}
      <hr className="divider" />
      {rows.length ? (
        <div className="event-list">
          {rows.map((row) => (
            <div className="staff-row" key={row.id}>
              <strong>{row.email}</strong>
              <span className={'status ' + (row.status === 'active' ? '' : 'orange')}>
                {row.status}
              </span>
              <button
                className="btn secondary small danger"
                disabled={pending}
                onClick={() => remove(row)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="sub">No staff assigned yet.</p>
      )}
    </>
  )
}

export function Invitation({ onSuccess }: { onSuccess: (user: PublicUser) => void }) {
  const token = useLocation().hash.slice(1)
  const [info, setInfo] = useState<InviteInfo>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api<InviteInfo>('/invitations/inspect', { token }, controller.signal)
      .then(setInfo)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error))
      })
    return () => controller.abort()
  }, [token])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const input = accept.safeParse({
      token,
      name: form.get('name') ?? undefined,
      password: form.get('password'),
    })
    if (!input.success) return setError(input.error.issues[0]?.message ?? 'Check your details.')
    setBusy(true)
    setError('')
    try {
      const { user } = await api<Identity>('/invitations/accept', input.data)
      onSuccess(user)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="account center">
      <Brand />
      <article className="card lift">
        <span className="eyebrow">STAFF INVITATION</span>
        <h1>{info?.eventName ?? 'Join the check-in team'}</h1>
        {info ? (
          <form onSubmit={submit}>
            <p className="sub">
              {info.existing ? 'Sign in to accept' : 'Create a staff account for'} {info.email}.
            </p>
            {!info.existing && (
              <div className="field">
                <label htmlFor="crew-name">Full name</label>
                <input id="crew-name" required name="name" autoComplete="name" />
              </div>
            )}
            <div className="field">
              <label htmlFor="crew-password">
                {info.existing ? 'Staff password' : 'Create password'}
              </label>
              <input
                id="crew-password"
                type="password"
                required
                name="password"
                placeholder="At least 12 characters"
                autoComplete={info.existing ? 'current-password' : 'new-password'}
              />
            </div>
            <div className="form-actions">
              <button className="btn wide" disabled={busy}>
                {busy ? 'Joining…' : 'Accept invitation →'}
              </button>
            </div>
          </form>
        ) : (
          !error && <p role="status">Checking invitation…</p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </article>
    </div>
  )
}

export function StaffDesks() {
  const { id } = useParams()
  const [version, refresh] = useState(0)
  useEffect(() => {
    const reload = () => refresh((value) => value + 1)
    window.addEventListener('focus', reload)
    const timer = window.setInterval(reload, 30000)
    return () => {
      window.removeEventListener('focus', reload)
      window.clearInterval(timer)
    }
  }, [])
  return (
    <article className="card">
      <div className="section-head">
        <h3>{id ? 'Check-in desk' : 'Assigned events'}</h3>
        {id ? (
          <Link className="btn ghost small" to="/check-in">
            All assignments
          </Link>
        ) : (
          <button className="btn ghost small" onClick={() => refresh((value) => value + 1)}>
            Refresh
          </button>
        )}
      </div>
      {id ? (
        <EventData<{ desk: Desk }> key={version} path={'/assignments/' + id}>
          {({ desk }) => (
            <>
              <h2>{desk.name}</h2>
              <p className="sub">
                {desk.venue} · {eventDate(desk, { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <hr className="divider" />
              <span className="status">✓ Assigned</span>
              <p className="fine">Ticket scanning is not available yet.</p>
            </>
          )}
        </EventData>
      ) : (
        <EventData<{ desks: Desk[] }> key={version} path="/assignments">
          {({ desks }) =>
            desks.length ? (
              <div className="event-list">
                {desks.map((desk) => (
                  <Link className="event-row" key={desk.id} to={'/check-in/' + desk.id}>
                    <div className="date-tile">
                      {eventDate(desk, { month: 'short' })}
                      <b>{eventDate(desk, { day: 'numeric' })}</b>
                    </div>
                    <div>
                      <strong>{desk.name}</strong>
                      <small>
                        {desk.venue} ·{' '}
                        {eventDate(desk, {
                          hour: 'numeric',
                          minute: '2-digit',
                          timeZoneName: 'short',
                        })}
                      </small>
                    </div>
                    <span className="status">Open desk →</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="sub">No published events assigned yet.</p>
            )
          }
        </EventData>
      )}
    </article>
  )
}
