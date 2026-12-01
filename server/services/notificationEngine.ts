import AfricasTalking from 'africastalking'
import { supabase } from '../supabase'
import { knownZone } from './emailTemplates'
import { deliverEmail } from './emailSender'
import { MailerConfigError } from './mailer'
import {
  messageEmail,
  renderJob,
  RenderError,
  templateParams,
  type NotificationJob,
  type RenderedMessage,
} from './messageRender'
import {
  NEEDS_TEMPLATE_CODES,
  sendWhatsAppTemplate,
  sendWhatsAppText,
  whatsAppConfig,
  whatsAppNumber,
  WhatsAppSendError,
} from './whatsappCloud'

/**
 * The sending half of the notification engine
 * (supabase/migrations/20261202130000_notification_engine.sql). The database
 * decides what to send and when; this claims the WhatsApp, email and SMS
 * jobs that are due and sends them. In-app notifications never come here:
 * the database delivers those itself every minute.
 *
 * Runs every minute from /api/cron/reminders (called by pg_cron, see
 * 20261202150000_server_tick.sql) and node-cron locally. Claiming locks
 * each job, so two runs at once never send the same message; a run that
 * dies mid-send leaves its jobs to be retried after ten minutes.
 */

export type EngineRun = {
  claimed: number
  sent: number
  queuedForManual: number
  deferred: number
  retrying: number
  failed: number
  cancelled: number
}

/** Minutes to wait before each retry. */
const BACKOFF_MINUTES = [1, 5, 15, 60, 180]
/** Messages that can wait go out between these hours, the recipient's time. */
const DAY_STARTS = 8
const DAY_ENDS = 20

class ConfigMissing extends Error {}

async function update(jobId: string, fields: Record<string, unknown>) {
  const { error } = await supabase
    .from('notification_jobs')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', jobId)
  if (error)
    console.error(`Couldn’t update notification ${jobId}:`, error.message)
}

function localHour(at: Date, zone: string): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(at),
  )
}

/** The next DAY_STARTS o'clock in the zone (approximate within the hour). */
function nextMorning(now: Date, zone: string): Date {
  const hour = localHour(now, zone)
  const hoursAhead =
    hour < DAY_STARTS ? DAY_STARTS - hour : 24 - hour + DAY_STARTS
  const at = new Date(now.getTime() + hoursAhead * 3_600_000)
  at.setUTCMinutes(0, 0, 0)
  return at
}

async function optedOut(phone: string | null): Promise<boolean> {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (!digits) return false
  const { data } = await supabase
    .from('contact_preferences')
    .select('marketing_opt_out')
    .eq('phone', digits)
    .maybeSingle()
  return Boolean(data?.marketing_opt_out)
}

/** Whether the parent has written to us in the last 24 hours (free text allowed). */
async function conversationOpen(digits: string): Promise<boolean> {
  const since = new Date(Date.now() - 23.5 * 3_600_000).toISOString()
  const { data } = await supabase
    .from('whatsapp_messages')
    .select('id, phone')
    .eq('direction', 'inbound')
    .gte('created_at', since)
    .limit(200)
  return (data ?? []).some((row) => whatsAppNumber(row.phone) === digits)
}

/**
 * Hands the message to the sales team's WhatsApp queue ("Send on WhatsApp"
 * opens it ready to send). The job stays pending until a rep marks it sent.
 */
async function queueForManualSend(
  job: NotificationJob,
  text: string,
  reason: string,
) {
  let messageId = job.whatsapp_message_id
  if (!messageId) {
    const { data: existing } = await supabase
      .from('whatsapp_messages')
      .select('id')
      .eq('job_id', job.id)
      .maybeSingle()
    messageId = existing?.id ?? null
  }
  if (!messageId) {
    const { data, error } = await supabase
      .from('whatsapp_messages')
      .insert({
        job_id: job.id,
        trial_booking_id: job.trial_booking_id,
        lead_id: job.lead_id,
        direction: 'outbound',
        phone: job.recipient_phone,
        template: job.template_key,
        body: text,
        status: 'queued',
        scheduled_for: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (error)
      throw new Error(`Couldn’t add it to the WhatsApp queue: ${error.message}`)
    messageId = data.id
  }
  await update(job.id, {
    status: 'pending',
    needs_manual: true,
    whatsapp_message_id: messageId,
    provider: 'manual',
    locked_at: null,
    last_error: reason,
  })
}

async function sendWhatsApp(
  job: NotificationJob,
  message: RenderedMessage,
): Promise<'sent' | 'manual'> {
  const to = whatsAppNumber(job.recipient_phone)
  if (!to)
    throw new RenderError(
      `“${job.recipient_phone ?? ''}” isn’t a phone number WhatsApp can use.`,
    )
  const config = whatsAppConfig()
  if (!config) {
    await queueForManualSend(
      job,
      message.text,
      'WhatsApp API keys not set: waiting in the WhatsApp queue.',
    )
    return 'manual'
  }
  const templateName = message.template?.wa_template_name
  if (!templateName && !(await conversationOpen(to))) {
    await queueForManualSend(
      job,
      message.text,
      'No approved WhatsApp template for this message yet, and the parent hasn’t written in 24 hours: waiting in the WhatsApp queue.',
    )
    return 'manual'
  }
  try {
    const result = templateName
      ? await sendWhatsAppTemplate(
          config,
          to,
          templateName,
          message.template?.wa_language ?? 'en',
          templateParams(message),
        )
      : await sendWhatsAppText(config, to, message.text)
    // The conversation view shows what the API sent.
    const { data: logged } = await supabase
      .from('whatsapp_messages')
      .insert({
        job_id: job.id,
        trial_booking_id: job.trial_booking_id,
        lead_id: job.lead_id,
        direction: 'outbound',
        phone: job.recipient_phone,
        template: job.template_key,
        body: message.text,
        status: 'sent',
        provider_message_id: result.id,
        sent_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle()
    await update(job.id, {
      status: 'sent',
      needs_manual: false,
      sent_at: new Date().toISOString(),
      provider: 'whatsapp_cloud',
      provider_message_id: result.id,
      sent_via: templateName ? 'whatsapp_template' : 'whatsapp_text',
      whatsapp_message_id: logged?.id ?? job.whatsapp_message_id,
      locked_at: null,
      last_error: null,
    })
    return 'sent'
  } catch (error) {
    if (error instanceof WhatsAppSendError && !error.retryable) {
      // A person can still send it: never lose a message to an API refusal.
      await queueForManualSend(
        job,
        message.text,
        `${error.message}${error.code !== null && NEEDS_TEMPLATE_CODES.has(error.code) ? ' (needs an approved template)' : ''}: waiting in the WhatsApp queue.`,
      )
      return 'manual'
    }
    throw error
  }
}

async function sendEmailJob(job: NotificationJob, message: RenderedMessage) {
  const email = job.recipient_email?.trim()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RenderError('No valid email address for this message.')
  }
  const rendered = messageEmail(message)
  try {
    const result = await deliverEmail({ to: email, ...rendered })
    await update(job.id, {
      status: 'sent',
      sent_at: new Date().toISOString(),
      provider: result.provider,
      provider_message_id: result.messageId || null,
      sent_via: `email_${result.provider}`,
      subject: rendered.subject,
      locked_at: null,
      last_error: null,
    })
  } catch (error) {
    if (error instanceof MailerConfigError)
      throw new ConfigMissing(error.message)
    throw error
  }
}

async function sendSmsJob(job: NotificationJob, message: RenderedMessage) {
  const username = process.env.AT_USERNAME?.trim()
  const apiKey = process.env.AT_API_KEY?.trim()
  if (!username || !apiKey)
    throw new ConfigMissing('SMS isn’t set up: add AT_USERNAME and AT_API_KEY.')
  const to = whatsAppNumber(job.recipient_phone)
  if (!to) throw new RenderError('No valid phone number for this SMS.')
  const sms = AfricasTalking({ username, apiKey }).SMS
  await sms.send({
    to: `+${to}`,
    message: message.text.slice(0, 480),
    from: process.env.AT_SENDER_ID?.trim() || undefined,
  })
  await update(job.id, {
    status: 'sent',
    sent_at: new Date().toISOString(),
    provider: 'africastalking',
    sent_via: 'sms',
    locked_at: null,
    last_error: null,
  })
}

type Outcome =
  'sent' | 'manual' | 'deferred' | 'retrying' | 'failed' | 'cancelled'

async function processJob(job: NotificationJob, now: Date): Promise<Outcome> {
  if (job.category === 'marketing' && (await optedOut(job.recipient_phone))) {
    await update(job.id, {
      status: 'cancelled',
      cancelled_at: now.toISOString(),
      cancel_reason: 'Parent opted out of follow-ups',
      locked_at: null,
    })
    return 'cancelled'
  }

  if (job.respect_quiet_hours) {
    const zone = knownZone(job.recipient_time_zone)
    const hour = localHour(now, zone)
    if (hour < DAY_STARTS || hour >= DAY_ENDS) {
      await update(job.id, {
        status: 'pending',
        scheduled_for: nextMorning(now, zone).toISOString(),
        attempts: Math.max(0, job.attempts - 1),
        locked_at: null,
      })
      return 'deferred'
    }
  }

  try {
    const message = await renderJob(job)
    if (job.channel === 'whatsapp') return await sendWhatsApp(job, message)
    if (job.channel === 'email') {
      await sendEmailJob(job, message)
      return 'sent'
    }
    if (job.channel === 'sms') {
      await sendSmsJob(job, message)
      return 'sent'
    }
    throw new RenderError(`Unknown channel ${job.channel}.`)
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Sending failed.'
    if (error instanceof RenderError) {
      await update(job.id, {
        status: 'failed',
        failed_at: now.toISOString(),
        last_error: reason,
        locked_at: null,
      })
      return 'failed'
    }
    if (error instanceof ConfigMissing) {
      // Keys not added yet: check again in half an hour without using up tries.
      await update(job.id, {
        status: 'pending',
        attempts: Math.max(0, job.attempts - 1),
        next_attempt_at: new Date(now.getTime() + 30 * 60_000).toISOString(),
        last_error: reason,
        locked_at: null,
      })
      return 'retrying'
    }
    if (job.attempts >= job.max_attempts) {
      await update(job.id, {
        status: 'failed',
        failed_at: now.toISOString(),
        last_error: reason,
        locked_at: null,
      })
      return 'failed'
    }
    const wait =
      BACKOFF_MINUTES[Math.min(job.attempts - 1, BACKOFF_MINUTES.length - 1)] ??
      60
    await update(job.id, {
      status: 'pending',
      next_attempt_at: new Date(now.getTime() + wait * 60_000).toISOString(),
      last_error: reason,
      locked_at: null,
    })
    return 'retrying'
  }
}

let running: Promise<EngineRun> | null = null

/** Sends what's due. Concurrent calls in one process share a single run. */
export function runNotificationEngine(
  options: { budgetMs?: number } = {},
): Promise<EngineRun> {
  running ??= (async () => {
    const totals: EngineRun = {
      claimed: 0,
      sent: 0,
      queuedForManual: 0,
      deferred: 0,
      retrying: 0,
      failed: 0,
      cancelled: 0,
    }
    const deadline = Date.now() + (options.budgetMs ?? 40_000)
    try {
      while (Date.now() < deadline) {
        // Batches are claimed one after another until the time budget is used.
        // oxlint-disable-next-line eslint/no-await-in-loop -- see above
        const { data, error } = await supabase.rpc('notification_claim_jobs', {
          p_limit: 20,
        })
        if (error) {
          if (/notification_claim_jobs/.test(error.message)) return totals // migration not applied yet
          throw new Error(`Couldn’t claim notifications: ${error.message}`)
        }
        const jobs: NotificationJob[] = data ?? []
        if (jobs.length === 0) break
        totals.claimed += jobs.length
        // One at a time on purpose: providers throttle bursts, and the
        // deadline is checked between batches.
        for (const job of jobs) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- see above
          const outcome = await processJob(job, new Date())
          if (outcome === 'sent') totals.sent += 1
          else if (outcome === 'manual') totals.queuedForManual += 1
          else totals[outcome] += 1
        }
        if (jobs.length < 20) break
      }
      return totals
    } finally {
      running = null
    }
  })()
  return running
}
