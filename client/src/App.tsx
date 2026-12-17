import { TicketPage } from './events/TicketPage.js'
import { Verify } from './certificates/Verify.js'
import { CheckInDesk } from './staff/CheckInDesk.js'
import type { Ticket } from '../../shared/registration.js'
import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { Identity, PublicUser } from '../../shared/auth.js'
import { api, ApiError, errorMessage } from './api.js'
import { Shell } from './Shell.js'
import { AccountForm } from './AccountForm.js'
import { EventBuilder } from './events/EventBuilder.js'
import { Home, Discover } from './events/Discover.js'
import { StaffDesks, Invitation } from './staff/Staff.js'
import { EventList } from './reports/Reports.js'
import { ManageEvent, PublicEvent } from './events/EventPages.js'

function workspace(user: PublicUser | null) {
  if (!user) return '/login'
  return user.role === 'staff' ? '/check-in' : '/dashboard'
}

function Workspace({
  user,
  signOut,
  busy,
}: {
  user: PublicUser
  signOut: () => void
  busy: boolean
}) {
  const organizer = user.role === 'organizer'
  return (
    <>
      <div className="headrow">
        <div>
          <span className="eyebrow">
            <i className="dot" />
            {organizer ? 'YOUR EVENT SPACE' : 'STAFF CHECK-IN'}
          </span>
          <h1>
            {organizer ? (
              <>
                Good{' '}
                {new Date().getHours() < 12
                  ? 'morning'
                  : new Date().getHours() < 18
                    ? 'afternoon'
                    : 'evening'}
                , {user.name.split(' ')[0]} <span className="accent">✦</span>
              </>
            ) : (
              'Welcome them in.'
            )}
          </h1>
          <p className="sub">
            {organizer
              ? 'A little planning today makes event day feel easy.'
              : 'Check each valid ticket in once.'}
          </p>
        </div>
        <div className="right">
          {organizer ? (
            <Link className="btn secondary" to="/manage">
              View reports
            </Link>
          ) : (
            <button className="btn secondary" onClick={signOut} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          )}
          {organizer && (
            <Link className="btn" to="/events/new">
              ＋ Create event
            </Link>
          )}
        </div>
      </div>
      {organizer ? (
        <>
          <EventList compact />
          <div className="center" style={{ marginTop: 17 }}>
            <button className="btn ghost small" onClick={signOut} disabled={busy}>
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </>
      ) : (
        <StaffDesks />
      )}
    </>
  )
}

export function App() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [user, setUser] = useState<PublicUser | null>()
  const [ticket, setTicket] = useState<Ticket>()
  function showTicket(value: Ticket) {
    setTicket(value)
    navigate('/ticket')
  }
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, notify] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api<Identity>('/auth/me', undefined, controller.signal)
      .then(({ user }) => setUser(user))
      .catch((error) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) setUser(null)
        else setFailure(errorMessage(error))
      })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => notify(''), 3500)
    return () => window.clearTimeout(timer)
  }, [message])
  function destination(identity: PublicUser | null) {
    return identity?.role === 'organizer' && state?.createEvent
      ? '/events/new'
      : workspace(identity)
  }
  function signedIn(identity: PublicUser) {
    setTicket(undefined)
    setUser(identity)
    navigate(destination(identity), { replace: true })
    notify('Signed in successfully.')
  }
  async function signOut() {
    if (busy) return
    setBusy(true)
    try {
      await api<void>('/auth/logout', {})
      setTicket(undefined)
      setUser(null)
      navigate('/login', { replace: true })
      notify('You’re signed out.')
    } catch (error) {
      notify(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  if (user === undefined) {
    return (
      <main className="grid min-h-screen place-items-center">
        {failure ? (
          <article className="card">
            <p role="alert">{failure}</p>
            <button className="btn" onClick={() => location.reload()}>
              Try again
            </button>
          </article>
        ) : (
          <p role="status">Checking your session…</p>
        )}
      </main>
    )
  }
  const redirect = <Navigate replace to={destination(user)} />
  const organizer = user?.role === 'organizer'
  const content = user && <Workspace user={user} signOut={signOut} busy={busy} />
  return (
    <Shell
      hasTicket={!!ticket}
      user={user}
      notify={notify}
      message={message}
      signOut={signOut}
      busy={busy}
    >
      <Routes>
        <Route path="/" element={<Home user={user} />} />
        <Route path="/events" element={<Discover />} />
        <Route path="/verify/:code?" element={<Verify />} />
        <Route
          path="/login"
          element={user ? redirect : <AccountForm registering={false} onSuccess={signedIn} />}
        />
        <Route
          path="/register"
          element={user ? redirect : <AccountForm registering onSuccess={signedIn} />}
        />
        <Route path="/dashboard" element={user?.role === 'organizer' ? content : redirect} />
        <Route
          path="/events/new"
          element={organizer ? <EventBuilder notify={notify} /> : redirect}
        />
        <Route
          path="/events/:slug"
          element={<PublicEvent organizer={organizer} onTicket={showTicket} />}
        />
        <Route
          path="/ticket"
          element={
            ticket ? (
              <TicketPage
                ticket={ticket}
                update={(latest) =>
                  setTicket((current) =>
                    current?.statusKey === latest.statusKey ? latest : current,
                  )
                }
              />
            ) : (
              <Navigate to="/events" replace />
            )
          }
        />
        <Route path="/manage" element={organizer ? <EventList /> : redirect} />
        <Route
          path="/manage/:id"
          element={organizer ? <ManageEvent notify={notify} /> : redirect}
        />
        <Route
          path="/manage/:id/edit"
          element={organizer ? <EventBuilder notify={notify} /> : redirect}
        />
        <Route path="/invite" element={<Invitation onSuccess={signedIn} />} />
        <Route path="/check-in" element={user?.role === 'staff' ? content : redirect} />
        <Route
          path="/check-in/:id"
          element={user ? <CheckInDesk organizer={organizer} operatorId={user.id} /> : redirect}
        />
        <Route path="*" element={redirect} />
      </Routes>
    </Shell>
  )
}
