import { supabase } from '../../supabase'
import { apiUrl } from '../apiUrl'

export type AiTurn = { role: 'user' | 'assistant'; text: string }
export type AiAnswer = { reply: string; handoff: boolean }

/** The server has no ANTHROPIC_API_KEY yet: use the built-in answers. */
export class AiOffError extends Error {}

/**
 * One reply from the classroom AI (server/routes/ai.ts). Signed-in people
 * send their session; trial guests in the room don't have one.
 */
export async function askClassroomAi(
  mode: 'help' | 'student',
  roomId: string,
  turns: AiTurn[],
): Promise<AiAnswer> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  let response: Response
  try {
    response = await fetch(apiUrl('/api/ai/chat'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ mode, roomId, messages: turns }),
    })
  } catch {
    throw new AiOffError('The AI helper isn’t reachable right now.')
  }
  const body: unknown = await response.json().catch(() => null)
  const field = (name: string): unknown =>
    typeof body === 'object' && body !== null
      ? Object.entries(body).find(([key]) => key === name)?.[1]
      : undefined
  if (response.status === 503 || response.status === 404) {
    throw new AiOffError(
      typeof field('error') === 'string'
        ? String(field('error'))
        : 'The AI helper isn’t switched on yet.',
    )
  }
  if (!response.ok) {
    throw new Error(
      typeof field('error') === 'string'
        ? String(field('error'))
        : 'The AI helper couldn’t answer. Try again in a moment.',
    )
  }
  const reply = field('reply')
  if (typeof reply !== 'string') throw new Error('The AI helper sent no reply.')
  return { reply, handoff: field('handoff') === true }
}

/** Whether the server has the AI helper switched on. */
export async function aiStatus(): Promise<boolean> {
  try {
    const response = await fetch(apiUrl('/api/ai/status'))
    const body: unknown = await response.json()
    return (
      typeof body === 'object' &&
      body !== null &&
      'configured' in body &&
      body.configured === true
    )
  } catch {
    return false
  }
}
