import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { supabase } from '../supabase'
import {
  validWebhookSignature,
  webhookVerifyToken,
  whatsAppNumber,
} from '../services/whatsappCloud'

/**
 * /api/whatsapp/webhook: Meta tells us what happened to the messages we
 * sent (sent → delivered → read, or failed) and passes on parents' replies.
 *
 * In the Meta app: WhatsApp → Configuration → Webhook, callback URL
 * https://www.techtalk-hub.com/api/whatsapp/webhook, verify token =
 * WHATSAPP_VERIFY_TOKEN, and subscribe to "messages".
 *
 * Replies land in the sales team's WhatsApp conversation view. "STOP" opts
 * the number out of follow-ups (class reminders and invoices still go),
 * "START" opts back in, and "YES" (the answer template I asks for) creates
 * a follow-up for the team. Every reply notifies the family's rep, or the
 * team when no rep has them.
 *
 * Mounted before express.json(): the signature is checked on the raw bytes.
 */
const router = express.Router()

router.get('/', (req, res) => {
  const token = webhookVerifyToken()
  if (
    token &&
    req.query['hub.mode'] === 'subscribe' &&
    req.query['hub.verify_token'] === token &&
    typeof req.query['hub.challenge'] === 'string'
  ) {
    res.type('text/plain').send(req.query['hub.challenge'])
    return
  }
  res.sendStatus(403)
})

type StatusUpdate = {
  id: string
  status: 'sent' | 'delivered' | 'read' | 'failed'
  timestamp?: string
  errors?: {
    code?: number
    title?: string
    message?: string
    error_data?: { details?: string }
  }[]
}

type InboundMessage = {
  from: string
  id: string
  timestamp?: string
  type: string
  text?: { body?: string }
  button?: { text?: string }
  interactive?: {
    button_reply?: { title?: string }
    list_reply?: { title?: string }
  }
}

type WebhookBody = {
  entry?: {
    changes?: {
      value?: {
        statuses?: StatusUpdate[]
        messages?: InboundMessage[]
        contacts?: { wa_id?: string; profile?: { name?: string } }[]
      }
    }[]
  }[]
}

const RANK: Record<string, number> = {
  pending: 0,
  sending: 0,
  queued: 0,
  sent: 1,
  delivered: 2,
  read: 3,
}

async function applyStatus(update: StatusUpdate) {
  const at = update.timestamp
    ? new Date(Number(update.timestamp) * 1000).toISOString()
    : new Date().toISOString()
  const error = update.errors?.[0]
  const reason = error
    ? `${error.error_data?.details ?? error.message ?? error.title ?? 'Failed'}${error.code ? ` (code ${error.code})` : ''}`
    : null

  const { data: jobs } = await supabase
    .from('notification_jobs')
    .select('id, status')
    .eq('provider_message_id', update.id)
  // A message id belongs to one job (rarely more), so these run one by one.
  for (const job of jobs ?? []) {
    if (update.status === 'failed') {
      // oxlint-disable-next-line eslint/no-await-in-loop -- see above
      await supabase
        .from('notification_jobs')
        .update({
          status: 'failed',
          failed_at: at,
          last_error: reason ?? 'WhatsApp couldn’t deliver it.',
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
    } else if ((RANK[update.status] ?? 0) > (RANK[job.status] ?? 0)) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- see above
      await supabase
        .from('notification_jobs')
        .update({
          status: update.status,
          ...(update.status !== 'sent' ? { delivered_at: at } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
    }
  }

  const { data: messages } = await supabase
    .from('whatsapp_messages')
    .select('id, status')
    .eq('provider_message_id', update.id)
  for (const message of messages ?? []) {
    if (
      update.status === 'failed' ||
      (RANK[update.status] ?? 0) > (RANK[message.status] ?? 0)
    ) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one row per message id
      await supabase
        .from('whatsapp_messages')
        .update({ status: update.status, ...(reason ? { error: reason } : {}) })
        .eq('id', message.id)
    }
  }
}

function messageText(message: InboundMessage): string {
  return (
    message.text?.body ??
    message.button?.text ??
    message.interactive?.button_reply?.title ??
    message.interactive?.list_reply?.title ??
    `[${message.type} message]`
  ).trim()
}

async function findLead(digits: string) {
  // Phones are stored as typed ("0712…", "+254 712…"), so match on the last 9 digits.
  const tail = digits.slice(-9)
  const { data } = await supabase
    .from('leads')
    .select('id, parent_name, phone, marketer_id, student_name')
    .ilike('phone', `%${tail.slice(0, 3)}%`)
    .order('created_at', { ascending: false })
    .limit(200)
  return (
    (data ?? []).find((lead) => whatsAppNumber(lead.phone)?.endsWith(tail)) ??
    null
  )
}

async function notifyTeam(marketerId: string | null, text: string) {
  const { data: staff } = await supabase
    .from('users')
    .select('id, role')
    .in('role', ['owner', 'operations_admin', 'marketer'])
    .neq('is_active', false)
  const recipients = (staff ?? []).filter((user) =>
    marketerId ? user.id === marketerId : true,
  )
  if (recipients.length === 0) return
  await supabase.from('notifications').insert(
    recipients.map((user) => ({
      user_id: user.id,
      message: text,
      read: false,
    })),
  )
}

async function cancelMarketing(digits: string) {
  const { data: jobs } = await supabase
    .from('notification_jobs')
    .select('id, recipient_phone')
    .eq('status', 'pending')
    .eq('category', 'marketing')
    .not('recipient_phone', 'is', null)
    .limit(500)
  const ids = (jobs ?? [])
    .filter((job) => whatsAppNumber(job.recipient_phone) === digits)
    .map((job) => job.id)
  if (ids.length) {
    await supabase
      .from('notification_jobs')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancel_reason: 'Parent replied STOP',
        updated_at: new Date().toISOString(),
      })
      .in('id', ids)
  }
}

async function handleInbound(
  message: InboundMessage,
  profileName: string | undefined,
) {
  const digits = whatsAppNumber(message.from)
  if (!digits) return
  const text = messageText(message)
  const lead = await findLead(digits)

  const { error } = await supabase.from('whatsapp_messages').insert({
    lead_id: lead?.id ?? null,
    direction: 'inbound',
    phone: `+${digits}`,
    body: text,
    status: 'received',
    provider_message_id: message.id,
    scheduled_for: new Date().toISOString(),
  })
  // Meta resends webhooks; a duplicate means we've handled this one.
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return
    throw new Error(`Couldn’t save the WhatsApp reply: ${error.message}`)
  }

  const who = lead?.parent_name ?? profileName ?? `+${digits}`
  const keyword = text
    .toUpperCase()
    .replace(/[^A-Z ]/g, '')
    .trim()
  if (/^(STOP|UNSUBSCRIBE|OPT OUT|OPTOUT|STOP ALL)$/.test(keyword)) {
    await supabase.from('contact_preferences').upsert({
      phone: digits,
      marketing_opt_out: true,
      opted_out_at: new Date().toISOString(),
      source: 'whatsapp',
      note: `Replied “${text.slice(0, 40)}”`,
      updated_at: new Date().toISOString(),
    })
    await cancelMarketing(digits)
    await notifyTeam(
      lead?.marketer_id ?? null,
      `🔕 ${who} replied STOP on WhatsApp and won’t get follow-up messages any more.`,
    )
    return
  }
  if (/^(START|UNSTOP|SUBSCRIBE)$/.test(keyword)) {
    await supabase.from('contact_preferences').upsert({
      phone: digits,
      marketing_opt_out: false,
      opted_out_at: null,
      source: 'whatsapp',
      updated_at: new Date().toISOString(),
    })
  }
  if (/^(YES|YES PLEASE|YEAH|YEP)$/.test(keyword)) {
    const day = new Date().toISOString().slice(0, 10)
    const { data: followUp } = await supabase
      .from('follow_ups')
      .upsert(
        {
          lead_id: lead?.id ?? null,
          parent_name: lead?.parent_name ?? profileName ?? null,
          parent_phone: `+${digits}`,
          student_name: lead?.student_name ?? null,
          marketer_id: lead?.marketer_id ?? null,
          type: 'callback',
          title: `${who} replied YES on WhatsApp`,
          due_at: new Date().toISOString(),
          important: true,
          source: 'auto',
          dedupe_key: `wa:yes:${digits}:${day}`,
        },
        { onConflict: 'dedupe_key', ignoreDuplicates: true },
      )
      .select('id')
      .maybeSingle()
    if (followUp?.id) {
      await supabase.from('follow_up_events').insert({
        follow_up_id: followUp.id,
        kind: 'created',
        note: `Created automatically from the WhatsApp reply “${text.slice(0, 200)}”.`,
        actor_id: null,
      })
    }
  }
  await notifyTeam(
    lead?.marketer_id ?? null,
    `💬 WhatsApp from ${who}: “${text.slice(0, 140)}”`,
  )
}

async function handle(req: Request, res: Response) {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('')
  if (
    !validWebhookSignature(raw, req.get('x-hub-signature-256') ?? undefined)
  ) {
    res.sendStatus(401)
    return
  }
  let body: WebhookBody
  try {
    // JSON.parse returns any; Meta's payload shape is described by WebhookBody
    // and every field is read as optional.
    body = JSON.parse(raw.toString('utf8'))
  } catch {
    res.sendStatus(400)
    return
  }
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value
      // In order on purpose: a reply and its delivery ticks must not race.
      // oxlint-disable-next-line eslint/no-await-in-loop -- see above
      for (const update of value?.statuses ?? []) await applyStatus(update)
      for (const message of value?.messages ?? []) {
        const profile = value?.contacts?.find(
          (contact) => contact.wa_id === message.from,
        )?.profile?.name
        // oxlint-disable-next-line eslint/no-await-in-loop -- see above
        await handleInbound(message, profile)
      }
    }
  }
  res.sendStatus(200)
}

router.post(
  '/',
  express.raw({ type: '*/*', limit: '2mb' }),
  (req: Request, res: Response, next: NextFunction) => {
    handle(req, res).catch(next)
  },
)

export default router
