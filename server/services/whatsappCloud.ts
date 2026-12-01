import { createHmac, timingSafeEqual } from 'node:crypto'
import { numberAt, textAt } from './jsonFields'

/**
 * WhatsApp Cloud API, straight from Meta: no middleman, so no markup on
 * Meta's per-message price.
 *
 *   WHATSAPP_ACCESS_TOKEN     a System User's permanent token (Business
 *                             Settings → System users), with the
 *                             whatsapp_business_messaging permission.
 *   WHATSAPP_PHONE_NUMBER_ID  the sending number's ID (not the number), from
 *                             WhatsApp → API Setup.
 *   WHATSAPP_APP_SECRET       the Meta app's secret; checks that webhook calls
 *                             really come from Meta.
 *   WHATSAPP_VERIFY_TOKEN     any long random string; typed into the webhook
 *                             settings once so Meta can confirm the URL.
 *   WHATSAPP_API_VERSION      optional; defaults to v23.0.
 *   WHATSAPP_DEFAULT_COUNTRY  optional; country code for local numbers such
 *                             as 0712 345 678. Defaults to 254 (Kenya).
 *
 * Without the first two, nothing is sent from here: the engine hands each
 * message to the sales team's WhatsApp queue to send by hand, as before.
 */

const env = (name: string) => process.env[name]?.trim() || undefined

export type WhatsAppConfig = {
  token: string
  phoneNumberId: string
  version: string
}

export function whatsAppConfig(): WhatsAppConfig | null {
  const token = env('WHATSAPP_ACCESS_TOKEN')
  const phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID')
  if (!token || !phoneNumberId || !/^\d{6,20}$/.test(phoneNumberId)) return null
  return {
    token,
    phoneNumberId,
    version: env('WHATSAPP_API_VERSION') ?? 'v23.0',
  }
}

export function whatsAppWebhookReady(): boolean {
  return Boolean(env('WHATSAPP_APP_SECRET') && env('WHATSAPP_VERIFY_TOKEN'))
}

/**
 * Digits with the country code ("254712345678"), or null when it can't be a
 * phone number. "0712 345 678" becomes 254712345678.
 */
export function whatsAppNumber(
  phone: string | null | undefined,
): string | null {
  if (!phone) return null
  let digits = phone.replace(/\D/g, '')
  if (phone.trim().startsWith('00')) digits = digits.slice(2)
  const country = (env('WHATSAPP_DEFAULT_COUNTRY') ?? '254').replace(/\D/g, '')
  if (
    !phone.trim().startsWith('+') &&
    digits.startsWith('0') &&
    digits.length <= 11
  ) {
    digits = country + digits.slice(1)
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null
}

export class WhatsAppSendError extends Error {
  constructor(
    message: string,
    /** Meta's error code, e.g. 131047 = outside the 24-hour window. */
    readonly code: number | null,
    /** Worth trying again later (rate limits, Meta outages). */
    readonly retryable: boolean,
  ) {
    super(message)
  }
}

/** Codes where sending free text can't work and a template is needed. */
export const NEEDS_TEMPLATE_CODES = new Set([131047, 131026, 470])

const RETRYABLE_CODES = new Set([
  1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131048, 131056, 133004,
])

async function send(
  config: WhatsAppConfig,
  to: string,
  message: Record<string, unknown>,
): Promise<{ id: string }> {
  let response: Response
  try {
    response = await fetch(
      `https://graph.facebook.com/${config.version}/${config.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          ...message,
        }),
        signal: AbortSignal.timeout(20_000),
      },
    )
  } catch (error) {
    throw new WhatsAppSendError(
      `Couldn’t reach WhatsApp: ${error instanceof Error ? error.message : 'network error'}`,
      null,
      true,
    )
  }
  const body: unknown = await response.json().catch(() => null)
  const id = textAt(body, 'messages', 0, 'id')
  if (response.ok && id) return { id }
  const code = numberAt(body, 'error', 'code')
  const detail =
    textAt(body, 'error', 'error_data', 'details') ??
    textAt(body, 'error', 'message') ??
    `HTTP ${response.status}`
  throw new WhatsAppSendError(
    `WhatsApp: ${detail}${code ? ` (code ${code})` : ''}`,
    code,
    response.status >= 500 ||
      response.status === 429 ||
      (code !== null && RETRYABLE_CODES.has(code)),
  )
}

/** Free text: only allowed within 24 hours of the parent's last message. */
export function sendWhatsAppText(
  config: WhatsAppConfig,
  to: string,
  body: string,
) {
  return send(config, to, {
    type: 'text',
    text: { body: body.slice(0, 4096), preview_url: true },
  })
}

/** An approved template, with its {{1}}, {{2}}... filled in order. */
export function sendWhatsAppTemplate(
  config: WhatsAppConfig,
  to: string,
  name: string,
  language: string,
  params: string[],
) {
  return send(config, to, {
    type: 'template',
    template: {
      name,
      language: { code: language || 'en' },
      components: params.length
        ? [
            {
              type: 'body',
              parameters: params.map((text) => ({
                type: 'text',
                // Meta rejects empty values and line breaks in parameters.
                text: (text || '-').replace(/\s*\n+\s*/g, ' ').slice(0, 1000),
              })),
            },
          ]
        : [],
    },
  })
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function validWebhookSignature(
  rawBody: Buffer,
  header: string | undefined,
): boolean {
  const secret = env('WHATSAPP_APP_SECRET')
  if (!secret || !header?.startsWith('sha256=')) return false
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
  const given = header.slice('sha256='.length)
  if (given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

export function webhookVerifyToken(): string | undefined {
  return env('WHATSAPP_VERIFY_TOKEN')
}
