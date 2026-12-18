import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { PublicUser } from '../../shared/auth.js'

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        ✦
      </span>
      <span className="text-left">
        credence<small>events, made trustworthy</small>
      </span>
    </span>
  )
}

const pages = [
  ['⌂', 'Overview', '/dashboard'],
  ['＋', 'Create event', '/events/new'],
  ['◉', 'Public event', '/events'],
  ['▤', 'My ticket', '/ticket'],
  ['▦', 'Event management', '/manage'],
  ['⌗', 'Check-in desk', '/check-in'],
  ['✓', 'Verify certificate', '/verify'],
  ['↪', 'Sign in', '/login'],
] as const

const sidebarPreference = 'credence.sidebar.collapsed'

type Props = {
  hasTicket: boolean
  user: PublicUser | null
  message: string
  notify: (message: string) => void
  signOut: () => void
  busy: boolean
  children: ReactNode
}

export function Shell({ hasTicket, user, message, notify, signOut, busy, children }: Props) {
  const navigate = useNavigate()
  const { pathname, hash } = useLocation()
  const browsing =
    pathname === '/' || (pathname.startsWith('/events') && pathname !== '/events/new')
  const menu: readonly (readonly [string, string, string])[] =
    browsing && !user
      ? [
          ['⌂', 'Home', '/'],
          ['◉', 'Explore events', '/events'],
          ['✓', 'Verify certificate', '/verify'],
          ...(hasTicket ? [['▤', 'My ticket', '/ticket'] as const] : []),
          ['＋', 'Create event', '/events/new'],
          ['↪', 'Sign in', '/login'],
        ]
      : pages
  const active = menu.find(([, , path]) => path === pathname || pathname.startsWith(path + '/'))
  const title =
    pathname === '/'
      ? 'Home'
      : pathname === '/events'
        ? 'Explore events'
        : browsing
          ? 'Public event'
          : pathname === '/register'
            ? 'Create an account'
            : pathname.endsWith('/edit')
              ? 'Edit event'
              : (active?.[1] ?? 'Credence')
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(sidebarPreference) === 'true'
    } catch {
      return false
    }
  })
  const toggle = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const side = useRef<HTMLElement>(null)
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width:720px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(max-width:720px)')
    const update = () => {
      setMobile(query.matches)
      setOpen(false)
    }
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (open) {
      side.current?.querySelector('button')?.focus()
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      toggle.current?.focus()
    }
  }, [open])
  useEffect(() => {
    document.title = title + ' · Credence'
    if (pathname === '/' && hash === '#how-it-works')
      document.getElementById('how-it-works')?.focus()
    else window.scrollTo(0, 0)
  }, [title, pathname, hash])
  const name = user?.name ?? 'Guest'
  const initials = user
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => Array.from(word)[0])
        .join('')
        .toUpperCase()
    : 'G'
  const role = !user ? 'Signed out' : user.role === 'staff' ? 'Event staff' : 'Event organizer'
  function closeMenu() {
    restoreFocus.current = true
    setOpen(false)
  }
  function toggleSidebar() {
    if (mobile) {
      setOpen(true)
      return
    }
    setCollapsed(!collapsed)
    try {
      localStorage.setItem(sidebarPreference, String(!collapsed))
    } catch {
      // The current page still works when the browser blocks storage.
    }
  }
  const toggleLabel = mobile ? 'Open menu' : collapsed ? 'Expand sidebar' : 'Collapse sidebar'
  function go(path: string) {
    if (open) closeMenu()
    if (path === '/login' && user) return signOut()
    if (path === '/check-in' && user?.role === 'organizer') {
      navigate('/manage')
      notify('Select a published event to open its check-in desk.')
      return
    }
    if (!user && path === '/events/new') navigate('/register', { state: { createEvent: true } })
    else if (!user && ['/dashboard', '/manage', '/check-in'].includes(path)) {
      navigate('/login')
      notify('Sign in to access your workspace.')
    } else if (['/login', '/dashboard', '/check-in', '/events/new', '/manage'].includes(path)) {
      navigate(path)
    } else if (path === '/' || path === '/events' || path === '/verify') {
      navigate(path)
    } else if (path === '/ticket' && hasTicket) navigate(path)
    else if (path === '/ticket') {
      notify('Your ticket is available after event registration.')
    } else {
      notify('This page is not available yet.')
    }
  }
  return (
    <div
      className={!mobile && collapsed ? 'app sidebar-collapsed' : 'app'}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') closeMenu()
      }}
    >
      {open && <button className="backdrop" aria-label="Close menu" onClick={closeMenu} />}
      <aside
        className={'sidebar' + (open ? ' open' : '')}
        id="sidebar"
        ref={side}
        inert={mobile && !open}
      >
        <Link
          className="home-brand"
          to="/"
          aria-label="Credence home"
          onClick={() => {
            if (open) closeMenu()
          }}
        >
          <Brand />
        </Link>
        <div>
          <div className="nav-label">Workspace</div>
          <nav className="nav" aria-label="Workspace">
            {menu
              .filter(
                ([, , path]) =>
                  user?.role !== 'staff' || ['/check-in', '/verify', '/login'].includes(path),
              )
              .map(([icon, label, path]) => (
                <button
                  key={path}
                  aria-current={active?.[2] === path ? 'page' : undefined}
                  className={active?.[2] === path ? 'active' : ''}
                  onClick={() => go(path)}
                  disabled={busy}
                >
                  <span className="ico" aria-hidden="true">
                    {icon}
                  </span>
                  {user && path === '/login' ? 'Sign out' : label}
                </button>
              ))}
          </nav>
        </div>
        <div className="side-bottom">
          <div className="help-card">
            <span className="pill">QUICK TIP</span>
            <strong>Every scan counts.</strong>
            <p>One valid ticket, one check-in. Your crew can focus on welcoming guests.</p>
            <button
              onClick={() => {
                if (open) closeMenu()
                navigate('/#how-it-works')
              }}
            >
              See how it works ↗
            </button>
          </div>
          <div className="profile">
            <div className="avatar">{initials}</div>
            <div>
              <b>{name}</b>
              <small>{role}</small>
            </div>
            <span className="chevron" aria-hidden="true">
              ⌄
            </span>
          </div>
        </div>
      </aside>
      <main className="main" inert={open}>
        <header className="topbar">
          <div className="flex items-center gap-3">
            <button
              ref={toggle}
              className="icon-btn sidebar-toggle"
              onClick={toggleSidebar}
              aria-expanded={mobile ? open : !collapsed}
              aria-controls="sidebar"
              aria-label={toggleLabel}
              title={toggleLabel}
            >
              {mobile || collapsed ? (
                '☰'
              ) : (
                <svg
                  aria-hidden="true"
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m10 5-7 7 7 7m10-14-7 7 7 7" />
                </svg>
              )}
            </button>
            <div className="crumb">
              Credence <span>/</span> <b>{title}</b>
            </div>
          </div>
          <div className="top-actions">
            <button
              className="icon-btn"
              onClick={() => notify('You’re all caught up!')}
              aria-label="Notifications"
            >
              ♧
            </button>
            <div className="user-chip">
              <div className="avatar">{initials}</div>
              <span>{name.split(' ')[0]}</span>
            </div>
          </div>
        </header>
        <section className="screen active" key={pathname}>
          {children}
        </section>
      </main>
      <div className={'toast' + (message ? ' show' : '')} role="status" aria-live="polite">
        {message}
      </div>
    </div>
  )
}
