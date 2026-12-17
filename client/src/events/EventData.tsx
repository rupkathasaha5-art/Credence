import { useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, errorMessage } from '../api.js'
import type { EventDetails, ManagedEvent } from '../../../shared/events.js'

export type EventResponse = { event: ManagedEvent }
export type Notify = (text: string) => void

export function EventData<T>({
  path,
  children,
}: {
  path: string
  children: (data: T) => ReactNode
}) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    api<T>(path, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          window.location.replace('/login')
          return
        }
        setError(errorMessage(error))
      })
    return () => controller.abort()
  }, [path, attempt])
  if (error)
    return (
      <article className="card">
        <p role="alert">{error}</p>
        <button
          className="btn small"
          onClick={() => {
            setError('')
            setAttempt((value) => value + 1)
          }}
        >
          Try again
        </button>
      </article>
    )
  if (!data)
    return (
      <p role="status" className="sub">
        Loading event details…
      </p>
    )
  return children(data)
}

export function eventDate(
  event: Pick<EventDetails, 'startAt' | 'timeZone'>,
  options: Intl.DateTimeFormatOptions,
) {
  return new Date(event.startAt).toLocaleString('en-US', { ...options, timeZone: event.timeZone })
}

export const audienceNames = { student: 'Students', external: 'External participants' }
