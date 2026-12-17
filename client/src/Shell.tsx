import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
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

type Props = {
  user: PublicUser | null
  message: string
  notify: (message: string) => void
  signOut: () => void
  busy: boolean
  children: ReactNode
}

export function Shell({ user, message, notify, signOut, busy, children }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = pages.find(([, , path]) => path === pathname || pathname.startsWith(path + '/'))
  const title =
    pathname === '/register'
      ? 'Create an account'
      : pathname.endsWith('/edit')
        ? 'Edit event'
        : (active?.[1] ?? 'Credence')
  const [open, setOpen] = useState(false)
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
    window.scrollTo(0, 0)
  }, [title])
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
  function go(path: string) {
    if (open) closeMenu()
    if (path === '/login' && user) return signOut()
    if (!user && ['/dashboard', '/events/new', '/manage', '/check-in'].includes(path)) {
      navigate(path === '/events/new' ? '/register' : '/login')
      notify('Sign in to access your workspace.')
    } else if (['/login', '/dashboard', '/check-in', '/events/new', '/manage'].includes(path)) {
      navigate(path)
    } else if (path === '/events') {
      if (user?.role === 'organizer') navigate('/manage')
      notify('Open a published event using its public link.')
    } else if (path === '/ticket') {
      notify('Your ticket is available after event registration.')
    } else {
      notify('This page is not available yet.')
    }
  }
  return (
    <div
      className="app"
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
        <Brand />
        <div>
          <div className="nav-label">Workspace</div>
          <nav className="nav" aria-label="Workspace">
            {pages
              .filter(
                ([, , path]) => user?.role !== 'staff' || ['/check-in', '/login'].includes(path),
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
                notify(
                  'Register for an event, show your ticket at check-in, then verify your certificate using its QR code.',
                )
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
              className="icon-btn mobile-menu"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="sidebar"
              aria-label="Open menu"
            >
              ☰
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
