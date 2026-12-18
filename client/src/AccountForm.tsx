import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { login, signup, type Identity, type PublicUser } from '../../shared/auth.js'
import { api, errorMessage } from './api.js'
import { Brand } from './Shell.js'

type Props = {
  registering: boolean
  onSuccess: (user: PublicUser) => void
}

export function AccountForm({ registering, onSuccess }: Props) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [help, setHelp] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const values = { email: form.get('email'), password: form.get('password') }
    const result = registering
      ? signup.safeParse({ ...values, name: form.get('name') })
      : login.safeParse({ ...values, rememberMe: form.has('rememberMe') })
    if (!result.success) {
      const issue = result.error.issues[0]
      setError(issue?.message ?? 'Check the form fields.')
      const field = event.currentTarget.elements.namedItem(String(issue?.path[0]))
      if (field instanceof HTMLInputElement) field.focus()
      return
    }
    setPending(true)
    setError('')
    try {
      const { user } = await api<Identity>(
        registering ? '/auth/register' : '/auth/login',
        result.data,
      )
      onSuccess(user)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="account center">
      <Brand />
      <article className="card lift">
        <span className="eyebrow">{registering ? 'NEW ORGANIZER' : 'WELCOME BACK'}</span>
        <h1>{registering ? 'Create an account' : 'Good to see you.'}</h1>
        <p className="sub">
          {registering
            ? 'Create and manage events for your community.'
            : 'Sign in to manage your events and check-ins.'}
        </p>
        <form onSubmit={submit} noValidate aria-busy={pending}>
          {registering && (
            <div className="field">
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                name="name"
                autoComplete="name"
                placeholder="Your name"
                required
                maxLength={80}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@college.edu"
              required
              maxLength={254}
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              placeholder={registering ? 'At least 12 characters' : 'Enter your password'}
              autoComplete={registering ? 'new-password' : 'current-password'}
              required
            />
          </div>
          {registering ? (
            <p className="fine password-hint">
              Use at least 12 characters and no more than 72 bytes.
            </p>
          ) : (
            <div className="account-options">
              <label className="fine">
                <input type="checkbox" name="rememberMe" /> Remember me
              </label>
              <button
                type="button"
                className="btn compact"
                aria-expanded={help}
                onClick={() => setHelp(!help)}
              >
                Forgot password?
              </button>
            </div>
          )}
          {help && (
            <p className="fine">
              Password reset by email is not available yet. Staff can contact their event organizer
              for help.
            </p>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button type="submit" disabled={pending} className="btn wide">
            {pending
              ? registering
                ? 'Creating account…'
                : 'Signing in…'
              : registering
                ? 'Create an account →'
                : 'Sign in →'}
          </button>
        </form>
        <hr className="divider" />
        <p className="fine center">
          Staff accounts use the same sign-in and only see assigned event check-in tools.
        </p>
        <p className="fine center account-switch">
          {registering ? 'Already registered? ' : 'New organizer? '}
          <Link to={registering ? '/login' : '/register'}>
            {registering ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </article>
    </div>
  )
}
