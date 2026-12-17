import { useState } from 'react'
import type { EventRecap } from '../../../shared/feedback.js'
import { api, errorMessage } from '../api.js'

export function FeedbackForm({ slug }: { slug: string }) {
  const [text, setText] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (sent) return <p role="status">Thank you for your feedback.</p>
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        setBusy(true)
        setError('')
        try {
          await api('/public/events/' + slug + '/feedback', { text })
          setSent(true)
        } catch (error) {
          setError(errorMessage(error))
        } finally {
          setBusy(false)
        }
      }}
    >
      <hr className="divider" />
      <div className="field">
        <label htmlFor="feedback">Anonymous feedback</label>
        <textarea
          id="feedback"
          required
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What worked well? What could improve?"
        />
      </div>
      <p className="fine">
        Leave out names and contact details. Organizers may use AI to summarize responses.
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="btn small" disabled={busy || !text.trim()}>
        {busy ? 'Sending…' : 'Send feedback'}
      </button>
    </form>
  )
}

export function FeedbackPanel({ initial, id }: { initial: EventRecap; id: string }) {
  const [recap, setRecap] = useState(initial)
  const [draft, setDraft] = useState(initial.narrative)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { themes, figures, revision, analyzed } = recap
  async function update(generate: boolean) {
    if (busy) return
    if (generate && draft && !window.confirm('Replace your current summary with a new AI draft?'))
      return
    setBusy(generate ? 'themes' : 'save')
    setError('')
    setNotice('')
    try {
      const next = await api<EventRecap>(
        '/events/' + id + (generate ? '/themes' : '/recap'),
        generate ? { revision } : { revision, narrative: draft },
        undefined,
        { method: generate ? 'POST' : 'PATCH' },
      )
      setRecap(next)
      setDraft(next.narrative)
      setNotice(generate ? 'Themes verified. Review your new draft.' : 'Recap saved.')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="layout-two feedback-panel">
      <article className="card">
        <div className="section-head">
          <div>
            <h3>AI-generated themes</h3>
            <span>
              {`${figures.feedback} ${figures.feedback === 1 ? 'response' : 'responses'} · ${themes.length} ${themes.length === 1 ? 'theme' : 'themes'} found`}
            </span>
          </div>
          {themes.length > 0 && <span className="pill">EVIDENCE CHECKED</span>}
        </div>
        {!figures.feedback && (
          <p className="sub">
            Share the public event page after closing the event to collect feedback.
          </p>
        )}
        <div className="activity">
          {themes.map(({ title, evidence }, index) => (
            <div className="activity-item" key={index}>
              <div className="activity-icon">{['✦', '◷', '⌖'][index % 3]}</div>
              <details>
                <summary>
                  <b>{title}</b>
                  <small>
                    {evidence.length} {evidence.length === 1 ? 'response · ID' : 'responses · IDs'}{' '}
                    {evidence
                      .slice(0, 3)
                      .map((row) => '#' + row.id)
                      .join(', ')}
                    {evidence.length > 3 ? ', +' + (evidence.length - 3) + ' more' : ''}
                  </small>
                </summary>
                {evidence.map((row) => (
                  <p key={row.id}>
                    <b>#{row.id}</b> {row.text}
                  </p>
                ))}
              </details>
            </div>
          ))}
        </div>
        <hr className="divider" />
        <p className="fine">
          Each theme is linked to response IDs verified by the server. Unsupported IDs are rejected.
        </p>
        {analyzed > 0 && analyzed < figures.feedback && (
          <p className="sub">New responses are ready for analysis.</p>
        )}
        {figures.feedback > analyzed && (
          <button className="btn ghost small" disabled={!!busy} onClick={() => update(true)}>
            {busy === 'themes'
              ? 'Analyzing…'
              : themes.length
                ? 'Regenerate themes'
                : 'Analyze feedback'}
          </button>
        )}
      </article>
      <article className="card">
        <div className="section-head">
          <div>
            <h3>Event recap</h3>
            <span>{themes.length ? 'AI draft · edit before sharing' : 'Edit before sharing'}</span>
          </div>
          <span className="status">✓ Figures verified</span>
        </div>
        <div className="field">
          <label htmlFor="summary">Editable summary</label>
          <textarea
            id="summary"
            style={{ minHeight: 185 }}
            value={draft}
            disabled={!!busy}
            maxLength={3000}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <p className="fine" style={{ marginTop: 12 }}>
          {figures.registered} registered · {figures.checkedIn} checked in · {figures.attendance}%
          attendance
        </p>
        <p className="fine">
          Registration and attendance totals come from event records; themes cite verified feedback.
        </p>
        <button
          className="btn small"
          disabled={!!busy || !draft.trim()}
          onClick={() => update(false)}
        >
          {busy === 'save' ? 'Saving…' : 'Save recap'}
        </button>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </article>
    </div>
  )
}
