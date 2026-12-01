/**
 * Click-to-call through Africa's Talking Voice: the platform rings the
 * rep's own phone first, and when they answer it connects them to the
 * parent. The parent sees the company number, and every call is logged
 * with its length, cost and (optionally) a recording.
 *
 *   AT_USERNAME, AT_API_KEY  the same Africa's Talking account as SMS.
 *   AT_VOICE_NUMBER          the virtual number bought in the AT dashboard,
 *                            e.g. +254711082XXX.
 *   AT_VOICE_CALLBACK_TOKEN  a long random string. In the AT dashboard, set
 *                            the number's callback URL to
 *                            https://<site>/api/calls/voice?token=<this>.
 *   AT_VOICE_RECORD          optional; "true" records calls.
 *
 * Until these are set, the Call button opens the phone's dialler (tel:) and
 * the rep logs the outcome, which costs nothing.
 */
import { textAt } from './jsonFields'

const env = (name: string) => process.env[name]?.trim() || undefined

export type VoiceConfig = {
  username: string
  apiKey: string
  number: string
  callbackToken: string
  record: boolean
}

export function voiceConfig(): VoiceConfig | null {
  const username = env('AT_USERNAME')
  const apiKey = env('AT_API_KEY')
  const number = env('AT_VOICE_NUMBER')
  const callbackToken = env('AT_VOICE_CALLBACK_TOKEN')
  if (
    !username ||
    !apiKey ||
    !number ||
    !callbackToken ||
    callbackToken.length < 16
  )
    return null
  return {
    username,
    apiKey,
    number,
    callbackToken,
    record: env('AT_VOICE_RECORD') === 'true',
  }
}

export class VoiceCallError extends Error {}

/** Asks Africa's Talking to ring `agentPhone`; returns the call's session ID. */
export async function startAgentCall(
  config: VoiceConfig,
  agentPhone: string,
): Promise<string> {
  const host =
    config.username === 'sandbox'
      ? 'voice.sandbox.africastalking.com'
      : 'voice.africastalking.com'
  let response: Response
  try {
    response = await fetch(`https://${host}/call`, {
      method: 'POST',
      headers: {
        apiKey: config.apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        username: config.username,
        from: config.number,
        to: agentPhone,
      }).toString(),
      signal: AbortSignal.timeout(20_000),
    })
  } catch (error) {
    throw new VoiceCallError(
      `Couldn’t reach Africa’s Talking: ${error instanceof Error ? error.message : 'network error'}`,
    )
  }
  const body: unknown = await response.json().catch(() => null)
  const sessionId = textAt(body, 'entries', 0, 'sessionId')
  const status = textAt(body, 'entries', 0, 'status')
  if (
    !response.ok ||
    !sessionId ||
    (status && !/queued|success/i.test(status))
  ) {
    throw new VoiceCallError(
      `The call couldn’t start: ${status ?? textAt(body, 'errorMessage') ?? `HTTP ${response.status}`}.`,
    )
  }
  return sessionId
}

const xmlAttr = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

/** The instruction Africa's Talking follows once the rep answers. */
export function dialXml(
  parentPhone: string,
  record: boolean,
  callerId: string,
): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial phoneNumbers="${xmlAttr(parentPhone)}" record="${record}" sequential="true" callerId="${xmlAttr(callerId)}"/></Response>`
}

export function sayXml(text: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say>${xmlAttr(text)}</Say></Response>`
}
