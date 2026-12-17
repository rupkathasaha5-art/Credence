export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message)
  }
}

export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  options?: {
    method?: 'POST' | 'PATCH' | 'DELETE'
    revision?: number
  },
): Promise<T> {
  const response = await fetch('/api' + path, {
    signal,
    credentials: 'same-origin',
    ...(body === undefined
      ? {}
      : {
          method: options?.method ?? 'POST',
          headers: {
            'Content-Type': body instanceof File ? body.type : 'application/json',
            ...(options?.revision === undefined
              ? {}
              : { 'If-Match': '"' + options.revision + '"' }),
          },
          body: body instanceof File ? body : JSON.stringify(body),
        }),
  })
  if (response.status === 204) return undefined as T
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    throw new ApiError(
      response.status,
      result?.message ?? 'Service unavailable. Try again shortly.',
      result?.code,
    )
  }
  return result
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Check your connection and try again.'
}
