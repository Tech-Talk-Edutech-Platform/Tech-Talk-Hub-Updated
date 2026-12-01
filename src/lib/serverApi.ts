import { supabase } from '../supabase'
import { apiUrl } from './apiUrl'

export class ServerApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/**
 * Calls the API server (`server/`) as the signed-in user. Throws a
 * ServerApiError with the server's own message, or a plain one when the
 * server can't be reached.
 */
export async function serverFetch<T>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token)
    throw new ServerApiError('Your session has ended. Sign in again.', 401)
  let response: Response
  try {
    response = await fetch(apiUrl(path), {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      throw error
    throw new ServerApiError(
      'The server isn’t reachable right now. Try again in a moment.',
      0,
    )
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
        ? body.error
        : `The server answered ${response.status}.`
    throw new ServerApiError(message, response.status)
  }
  // The caller names the shape its server route returns (server/routes).
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
  return body as T
}
