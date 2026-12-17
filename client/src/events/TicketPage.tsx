import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Ticket } from '../../../shared/registration.js'
import { api, errorMessage } from '../api.js'
import './ticket.css'

export function TicketPage({
  ticket,
  update,
}: {
  ticket: Ticket
  update: (ticket: Ticket) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { slug, eventName, venue, date, time, name, type, email, code, qr, delivery, statusKey } =
    ticket
  const sending = delivery === 'sending'
  async function retry() {
    setBusy(true)
    setError('')
    try {
      const latest = await api<Ticket>(
        '/public/events/' + slug + '/registrations/' + (sending ? 'status' : 'retry'),
        { statusKey },
      )
      update(latest)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="headrow">
        <div>
          <span className="eyebrow">
            <i className="dot" /> YOU’RE ON THE LIST
          </span>
          <h1>Your ticket is ready</h1>
          <p className="sub">We’ve saved your seat. Keep this QR code handy for check-in.</p>
        </div>
        <Link className="btn ghost small" to={'/events/' + slug}>
          View event page
        </Link>
      </div>
      <div className="ticket-card">
        <div className="ticket-top">
          <div>
            <span className="pill">ATTENDEE TICKET · #{code}</span>
            <h2>{eventName}</h2>
            <p className="sub">{venue}</p>
          </div>
          <span className="status">● Confirmed</span>
        </div>
        <div className="ticket-body">
          <div>
            <div className="layout-even">
              <div>
                <small className="fine">ATTENDEE</small>
                <p>{name}</p>
              </div>
              <div>
                <small className="fine">TICKET TYPE</small>
                <p>{type === 'student' ? 'Student' : 'External'} pass</p>
              </div>
              <div>
                <small className="fine">DATE</small>
                <p>{date}</p>
              </div>
              <div>
                <small className="fine">START TIME</small>
                <p>{time}</p>
              </div>
            </div>
            <div className="chips" role="status">
              <span className="pill">✓ One-time check-in</span>
              <span className="pill">
                {delivery === 'sent'
                  ? '✉ Sent to ' + email
                  : sending
                    ? 'Sending email…'
                    : delivery === 'unconfigured'
                      ? 'Email unavailable. Save before leaving.'
                      : 'Email failed. Save your ticket or retry.'}
              </span>
              {delivery !== 'sent' && delivery !== 'unconfigured' && (
                <button className="btn ghost small" disabled={busy} onClick={retry}>
                  {busy ? 'Please wait…' : sending ? 'Check delivery' : 'Retry email'}
                </button>
              )}
            </div>
            {error && <p role="alert">{error}</p>}
          </div>
          <div>
            <img className="qr" src={qr} alt="Attendee ticket QR code" />
            <div className="qr-note">
              Show this at the check-in desk
              <br />
              or use the ticket code above
            </div>
          </div>
        </div>
        <hr className="divider" />
        <div className="ticket-footer">
          <span className="fine">Your ticket is unique to this registration.</span>
          <button className="btn secondary small" onClick={() => window.print()}>
            ↓ Save ticket
          </button>
        </div>
      </div>
    </>
  )
}
