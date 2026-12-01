import { Resend } from 'resend'
import {
  mailerReady,
  MailerConfigError,
  sendEmail as sendSmtpEmail,
  type OutgoingEmail,
} from './mailer'

/**
 * One way to send email for everything the notification engine sends
 * (invoices, reminders): the SMTP mailbox that already sends trial invites,
 * or Resend, which the old project's invoices used.
 *
 *   EMAIL_PROVIDER   optional; "resend" to prefer Resend. Otherwise SMTP goes
 *                    first and Resend is the fallback.
 *   RESEND_API_KEY   a real key starts with "re_"; anything else is ignored,
 *                    so a placeholder never breaks sending.
 *   RESEND_FROM      optional; a sender on a domain verified in Resend, e.g.
 *                    "Tech Talk Hub <billing@techtalk-hub.com>". Defaults to
 *                    MAIL_FROM, then admin@techtalk-hub.com.
 *
 * Keys stay on the server; the browser never sees them.
 */

export type EmailProvider = 'smtp' | 'resend'

const env = (name: string) => process.env[name]?.trim() || undefined

function resendKey(): string | undefined {
  const key = env('RESEND_API_KEY')
  return key && /^re_[A-Za-z0-9_-]{16,}$/.test(key) ? key : undefined
}

/** The providers that are set up, in the order they're tried. */
export function emailProviders(): EmailProvider[] {
  const smtp = mailerReady().ready
  const resend = Boolean(resendKey())
  const order: EmailProvider[] =
    env('EMAIL_PROVIDER') === 'resend' ? ['resend', 'smtp'] : ['smtp', 'resend']
  return order.filter((provider) => (provider === 'smtp' ? smtp : resend))
}

let resendClient: { key: string; client: Resend } | null = null

async function sendWithResend(
  email: OutgoingEmail,
): Promise<{ messageId: string }> {
  const key = resendKey()
  if (!key) throw new MailerConfigError('RESEND_API_KEY is not set.')
  if (resendClient?.key !== key) {
    resendClient = { key, client: new Resend(key) }
  }
  const from =
    env('RESEND_FROM') ??
    (env('MAIL_FROM')?.includes('@') ? env('MAIL_FROM') : undefined) ??
    'Tech Talk Hub <admin@techtalk-hub.com>'
  const { data, error } = await resendClient.client.emails.send({
    from,
    to: email.to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    replyTo: env('MAIL_REPLY_TO'),
  })
  if (error) throw new Error(`Resend: ${error.message}`)
  return { messageId: data?.id ?? '' }
}

/**
 * Sends through the first provider that works. Throws MailerConfigError
 * when none is set up, or the last provider's error.
 */
export async function deliverEmail(
  email: OutgoingEmail,
): Promise<{ provider: EmailProvider; messageId: string }> {
  const providers = emailProviders()
  if (providers.length === 0) {
    throw new MailerConfigError(
      'Email isn’t set up: add the SMTP_* settings (or a Resend key) to the server environment.',
    )
  }
  let lastError: unknown
  // In order on purpose: the next provider is only a fallback.
  for (const provider of providers) {
    try {
      const result =
        provider === 'smtp'
          ? // oxlint-disable-next-line eslint/no-await-in-loop -- see above
            await sendSmtpEmail(email)
          : // oxlint-disable-next-line eslint/no-await-in-loop -- see above
            await sendWithResend(email)
      return { provider, messageId: result.messageId }
    } catch (error) {
      lastError = error
      console.error(
        `Email via ${provider} failed:`,
        error instanceof Error ? error.message : error,
      )
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Email failed.')
}
