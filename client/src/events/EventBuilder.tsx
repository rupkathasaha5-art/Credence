import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, errorMessage } from '../api.js'
import {
  audiences,
  eventFields,
  imageTypes,
  maxCoverBytes,
  types,
  type ManagedEvent,
} from '../../../shared/events.js'
import { audienceNames, EventData, type EventResponse, type Notify } from './EventData.js'

export function EventBuilder({ notify }: { notify: Notify }) {
  const { id } = useParams()
  if (!id) return <Editor notify={notify} />
  return (
    <EventData<EventResponse> path={'/events/' + id}>
      {({ event }) =>
        event.status === 'closed' ? (
          <p role="status" className="card">
            This event is closed and can no longer be edited.
          </p>
        ) : (
          <Editor initial={event} notify={notify} />
        )
      }
    </EventData>
  )
}

// Date and time inputs show the organizer's local time, even for a UTC database timestamp.
function localFields(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString()
  return { date: local.slice(0, 10), time: local.slice(11, 16) }
}

function Editor({ initial, notify }: { initial?: ManagedEvent; notify: Notify }) {
  const navigate = useNavigate()
  const picker = useRef<HTMLInputElement>(null)
  const [saved, setSaved] = useState(initial)
  const [name, setName] = useState(initial?.name ?? '')
  const [venue, setVenue] = useState(initial?.venue ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [type, setType] = useState<string>(initial?.type ?? types[0])
  const [capacity, setCapacity] = useState(initial?.capacity?.toString() ?? '')
  const [waitlistEnabled, setWaitlistEnabled] = useState(initial?.waitlistEnabled ?? false)
  const [audience, setAudience] = useState(initial?.audience ?? [...audiences])
  const original = initial && localFields(new Date(initial.startAt))
  const [date, setDate] = useState(original?.date ?? '')
  const [time, setTime] = useState(original?.time ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [cover, setCover] = useState<File>()
  const [preview, setPreview] = useState<string>()
  const isPublished = saved?.status === 'published'
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const start = new Date(date + 'T' + time)
  const validDate = Number.isFinite(start.getTime())

  useEffect(() => {
    if (!cover) return
    const src = URL.createObjectURL(cover)
    setPreview(src)
    return () => URL.revokeObjectURL(src)
  }, [cover])
  const image = cover ? preview : saved?.coverUrl
  function choose(file?: File) {
    if (!file) return
    setError('')
    if (!imageTypes.includes(file.type) || file.size > maxCoverBytes || file.size === 0) {
      setError('Choose a JPEG, PNG or WebP image up to 5 MB.')
      return
    }
    setCover(file)
  }

  async function save(form: FormEvent<HTMLFormElement>) {
    form.preventDefault()
    if (busy || stale) return
    const publish = (form.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish'
    if (!validDate || localFields(start).date !== date || localFields(start).time !== time) {
      setError('Enter a valid date and start time in ' + zone + '.')
      return
    }
    const unchanged = initial && date === original?.date && time === original?.time
    const parsed = eventFields.safeParse({
      name,
      type,
      description,
      venue,
      audience,
      capacity: capacity ? Number(capacity) : null,
      waitlistEnabled: Boolean(capacity) && waitlistEnabled,
      startAt: unchanged ? initial.startAt : start.toISOString(),
      timeZone: unchanged ? initial.timeZone : zone,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the event details.')
      return
    }
    setError('')
    setBusy(true)
    let current = saved
    try {
      const result = current
        ? await api<EventResponse>(
            '/events/' + current.id,
            { ...parsed.data, revision: current.revision },
            undefined,
            { method: 'PATCH' },
          )
        : await api<EventResponse>('/events', parsed.data)
      current = result.event
      // Keep the draft ID if upload or publication fails so a retry edits the same event.
      setSaved(current)
      if (cover) {
        const uploaded = await api<EventResponse>(
          '/events/' + current.id + '/cover',
          cover,
          undefined,
          { revision: current.revision },
        )
        current = uploaded.event
        setSaved(current)
        setCover(undefined)
      }
      if (publish) {
        await api<EventResponse>('/events/' + current.id + '/publish', {
          revision: current.revision,
        })
      }
      notify(publish ? 'Event published!' : isPublished ? 'Event updated.' : 'Draft saved.')
      navigate('/manage/' + current.id, { replace: true })
    } catch (error) {
      setStale(error instanceof ApiError && error.status === 409)
      const partial = current !== saved ? 'Event details saved. ' : ''
      setError(partial + errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="headrow">
        <div>
          <span className="eyebrow">✦ EVENT BUILDER</span>
          <h1>{initial ? 'Edit event' : 'Create an event'}</h1>
          <p className="sub">A few details, and your event is ready to meet its people.</p>
        </div>
        <div className="right">
          <button
            className="btn ghost"
            disabled={busy}
            onClick={() => navigate(saved ? '/manage/' + saved.id : '/dashboard')}
          >
            ← Back
          </button>
        </div>
      </div>
      <div className="layout-two">
        <article className="card lift">
          <div className="section-head">
            <div>
              <h3>Event details</h3>
              <span>These details appear on your public event page.</span>
            </div>
            <span className="pill">{isPublished ? 'PUBLISHED' : 'STEP 1 OF 2'}</span>
          </div>
          <div className="steps" aria-hidden="true">
            <span className="on" />
            <span className="on" />
            <span className={isPublished ? 'on' : ''} />
          </div>
          <form onSubmit={save} aria-busy={busy}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="eventName">Event name</label>
                <input
                  id="eventName"
                  placeholder="e.g. Design for everyone"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="type">Event type</label>
                <select id="type" value={type} onChange={(e) => setType(e.target.value)}>
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <div className="capacity-label">
                  <label htmlFor="capacity">Capacity</label>
                  {capacity && (
                    <button
                      className="btn compact"
                      type="button"
                      role="switch"
                      aria-label="Waitlist"
                      aria-checked={waitlistEnabled}
                      onClick={() => setWaitlistEnabled(!waitlistEnabled)}
                    >
                      Waitlist {waitlistEnabled ? 'on' : 'off'}
                    </button>
                  )}
                </div>
                <input
                  id="capacity"
                  type="number"
                  min="1"
                  max="1000000"
                  placeholder="Unlimited"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="date">Date</label>
                <input
                  id="date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="start">Start time</label>
                <input
                  id="start"
                  type="time"
                  title={zone}
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="venue">Venue</label>
                <input
                  id="venue"
                  required
                  maxLength={180}
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="about">About this event</label>
                <textarea
                  id="about"
                  required
                  maxLength={3000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="field full">
                <label id="who">Who can register?</label>
                <div className="audience" role="group" aria-labelledby="who">
                  {audiences.map((kind) => (
                    <button
                      key={kind}
                      className="pill"
                      type="button"
                      aria-pressed={audience.includes(kind)}
                      onClick={() =>
                        setAudience((list) =>
                          list.includes(kind) ? list.filter((k) => k !== kind) : [...list, kind],
                        )
                      }
                    >
                      {audience.includes(kind) ? '✓ ' : ''}
                      {audienceNames[kind]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              {stale && saved ? (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => navigate('/manage/' + saved.id)}
                >
                  View latest version
                </button>
              ) : (
                <>
                  <button
                    type="submit"
                    className={'btn' + (isPublished ? '' : ' secondary')}
                    disabled={busy}
                    value="save"
                  >
                    {busy ? 'Saving…' : isPublished ? 'Save changes' : 'Save draft'}
                  </button>
                  {!isPublished && (
                    <button type="submit" value="publish" disabled={busy} className="btn">
                      Publish event ↗
                    </button>
                  )}
                </>
              )}
            </div>
          </form>
        </article>
        <aside className="card event-preview" aria-label="Live preview">
          <input
            hidden
            ref={picker}
            type="file"
            accept={imageTypes.join(',')}
            aria-label="Event cover"
            onChange={(e) => {
              choose(e.target.files?.[0])
              e.currentTarget.value = ''
            }}
          />
          <div className="cover-actions">
            <span className="eyebrow">LIVE PREVIEW</span>
            <button
              className="btn compact"
              disabled={busy}
              onClick={() => (cover ? setCover(undefined) : picker.current?.click())}
            >
              {cover ? 'Remove selection' : image ? 'Replace cover' : 'Add cover'}
            </button>
          </div>
          <button
            className="event-art"
            aria-label="Choose cover image"
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            {image ? <img src={image} alt="Event cover preview" /> : '✦　⌘　✧'}
          </button>
          <span className="pill">
            {type.toUpperCase()}
            {validDate &&
              ' · ' +
                start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}
          </span>
          <h2 id="previewName">{name || 'Your event name'}</h2>
          <p className="sub">{description || 'Your event description will appear here.'}</p>
          <hr className="divider" />
          <p className="fine">
            ⌖ {venue || 'Event venue'}
            <br />
            <br />◷{' '}
            {validDate
              ? start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) +
                ' · ' +
                start.toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })
              : 'Date and start time'}
          </p>
        </aside>
      </div>
    </>
  )
}
