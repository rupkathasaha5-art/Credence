import { lazy, Suspense, useState, type FormEvent } from 'react'
import {
  defaults,
  type Branding,
  type Template,
  type CertificatePanelData,
  type Batch,
  type Recipient,
} from '../../../shared/certificates.js'
import { api, errorMessage } from '../api.js'
import { EventData } from '../events/EventData.js'
const Preview = lazy(() => import('./Preview.js'))
const labels: Record<Recipient['state'], string> = {
  ready: 'Ready to issue',
  sent: 'Emailed',
  revoked: 'Revoked',
  unconfigured: 'Issued · Email unavailable',
  processing: 'Processing',
  interrupted: 'Interrupted · Retry',
  'email-failed': 'Issued · Email failed',
  'generation-failed': 'PDF or upload failed',
  'unsupported-text': 'Unsupported characters',
}

export function Certificates({
  id,
  closed,
  onIssue,
}: {
  id: string
  closed: boolean
  onIssue: () => void
}) {
  const [open, setOpen] = useState(false)
  const path = '/events/' + id + '/certificates'
  return (
    <article className="card event-info">
      <div className="section-head">
        <div>
          <h3>Certificates</h3>
          <span>
            {closed ? 'Only checked-in attendees qualify.' : 'Preview now and issue after closure.'}
          </span>
        </div>
        <button className="btn secondary small" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide certificates' : closed ? 'Manage certificates' : 'Certificate template'}
        </button>
      </div>
      {open && (
        <EventData<CertificatePanelData> path={path}>
          {(data) => <Editor path={path} initial={data} closed={closed} onIssue={onIssue} />}
        </EventData>
      )}
    </article>
  )
}

function Editor({
  path,
  initial,
  closed,
  onIssue,
}: {
  path: string
  initial: CertificatePanelData
  closed: boolean
  onIssue: () => void
}) {
  const [data, setData] = useState(initial)
  const { template, recipients, storage, email } = data
  const [draft, setDraft] = useState<Branding>(template)
  const [remove, setRemove] = useState(false)
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const dirty =
    remove ||
    !!file ||
    Object.keys(defaults).some(
      (key) => draft[key as keyof Branding] !== template[key as keyof Branding],
    )
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { title, issuer, message, accent } = draft
      let saved = await api<Template>(path + '/template', {
        title,
        issuer,
        message,
        accent,
        revision: template.revision,
        removeLogo: remove && !file,
      })
      setData({ ...data, template: saved })
      setDraft(saved)
      setRemove(false)
      if (file) {
        saved = await api<Template>(path + '/logo', file, undefined, { revision: saved.revision })
        setData({ ...data, template: saved })
        setDraft(saved)
        setFile(undefined)
      }
      setMessage('Template saved. Previously issued PDFs stay unchanged.')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  async function revoke(row: Recipient) {
    if (
      !window.confirm(
        'Permanently revoke the certificate for ' +
          row.name +
          '? Anyone checking its code will see Revoked.',
      )
    )
      return
    setBusy(true)
    setConfirm(false)
    setError('')
    setMessage('')
    try {
      await api(path + '/' + row.id + '/revoke', {})
      setData({
        ...data,
        recipients: recipients.map((person) =>
          person.id === row.id ? { ...person, state: 'revoked' } : person,
        ),
      })
      setMessage('Certificate revoked.')
      onIssue()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  async function run(registrationId?: string) {
    setBusy(true)
    setConfirm(false)
    setError('')
    setMessage('Preparing certificates…')
    try {
      let after: string | null = null
      do {
        const batch: Batch = await api<Batch>(path + '/issue', {
          revision: template.revision,
          registrationId,
          after: after ?? undefined,
        })
        after = batch.next
      } while (after)
      const latest = await api<CertificatePanelData>(path)
      setData(latest)
      setMessage(
        latest.recipients.some((r) => !['sent', 'revoked'].includes(r.state))
          ? 'Review the delivery status below.'
          : 'Certificates emailed.',
      )
    } catch (e) {
      setMessage('')
      setError(errorMessage(e))
    } finally {
      setBusy(false)
      onIssue()
    }
  }
  return (
    <>
      <div className="layout-two">
        <form onSubmit={save}>
          <fieldset
            disabled={busy}
            className="form-grid"
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
          >
            {(
              [
                ['title', 'Certificate title', 60],
                ['issuer', 'Issuer', 70],
                ['message', 'Recognition text', 110],
              ] as const
            ).map(([key, label, max]) => (
              <div key={key} className="field full">
                <label htmlFor={'cert-' + key}>{label}</label>
                <input
                  id={'cert-' + key}
                  required
                  maxLength={max}
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
              </div>
            ))}
            <div className="field">
              <label htmlFor="cert-color">Accent</label>
              <select
                id="cert-color"
                value={draft.accent}
                onChange={(e) =>
                  setDraft({ ...draft, accent: e.target.value as Branding['accent'] })
                }
              >
                <option value="violet">Violet</option>
                <option value="coral">Coral</option>
                <option value="forest">Forest</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cert-logo">Logo · PNG or JPEG, 2 MB</label>
              <input
                key={template.revision}
                id="cert-logo"
                type="file"
                accept="image/png,image/jpeg"
                disabled={!storage}
                onChange={(e) => {
                  setFile(e.target.files?.[0])
                  setRemove(false)
                }}
              />
              {file && (
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setFile(undefined)}
                >
                  Clear {file.name}
                </button>
              )}
              {template.hasLogo && !file && (
                <label>
                  <input
                    type="checkbox"
                    checked={remove}
                    onChange={(e) => setRemove(e.target.checked)}
                  />{' '}
                  Remove logo
                </label>
              )}
            </div>
          </fieldset>
          <div className="form-actions">
            <button
              type="button"
              className="btn ghost small"
              disabled={busy}
              onClick={() => {
                setDraft(defaults)
                setFile(undefined)
                setRemove(template.hasLogo)
              }}
            >
              Restore defaults
            </button>
            <button className="btn small" disabled={!dirty || busy}>
              Save & preview
            </button>
          </div>
        </form>
        <aside className="card event-preview">
          <div className="section-head">
            <h3>PDF preview</h3>
            <span className="pill">SAMPLE</span>
          </div>
          <Suspense fallback={<p role="status">Loading preview…</p>}>
            <Preview key={template.revision} url={'/api' + path + '/preview'} />
          </Suspense>
          <p className="fine">
            {dirty
              ? 'Save your changes to refresh the preview.'
              : 'The attendee name, issue date and QR are filled in at issuance.'}
          </p>
        </aside>
      </div>
      {!storage && (
        <p className="fine">Configure Cloudinary to upload a logo or issue certificates.</p>
      )}
      {!email && <p className="fine">Email is unavailable. Configure SMTP to send issued PDFs.</p>}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {message && (
        <p className="sub" role="status">
          {message}
        </p>
      )}
      {closed && (
        <>
          <hr className="divider" />
          <div className="section-head">
            <h3>Eligible attendees</h3>
            {recipients.some((r) => !['sent', 'processing', 'revoked'].includes(r.state)) && (
              <button
                className="btn small"
                disabled={!storage || busy || dirty}
                onClick={() => setConfirm(true)}
              >
                {email ? 'Issue & email certificates' : 'Issue certificates'}
              </button>
            )}
          </div>
          {confirm && (
            <div className="card">
              <p className="sub">
                {email
                  ? 'Issue missing PDFs and email each eligible attendee with pending delivery?'
                  : 'Issue missing PDFs without sending email?'}{' '}
                Existing certificates will be kept.
              </p>
              <div className="form-actions">
                <button className="btn ghost small" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button className="btn small" disabled={busy || dirty} onClick={() => void run()}>
                  Confirm issuance
                </button>
              </div>
            </div>
          )}
          {!recipients.length && <p className="sub">No checked-in attendees.</p>}
          <div className="event-list">
            {recipients.map((row) => (
              <div className="staff-row" key={row.id}>
                <strong>
                  {row.name} · {row.email}
                </strong>
                <span className={'status ' + (row.state === 'sent' ? '' : 'orange')}>
                  {labels[row.state]}
                </span>
                {row.issued && row.state !== 'revoked' && (
                  <>
                    <a
                      className="btn secondary small"
                      href={'/api' + path + '/' + row.id + '/download'}
                      download
                    >
                      Download PDF
                    </a>
                    <button
                      className="btn ghost small danger"
                      disabled={busy || row.state === 'processing'}
                      onClick={() => void revoke(row)}
                    >
                      Revoke
                    </button>
                  </>
                )}
                {!['ready', 'processing', 'sent', 'revoked'].includes(row.state) && (
                  <button
                    className="btn ghost small"
                    disabled={busy || dirty || !storage || (row.issued && !email)}
                    onClick={() => void run(row.id)}
                  >
                    Retry {row.issued ? 'email' : 'issuance'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}
