import { supabase } from '../supabase'
import { classTime, esc, knownZone } from './emailTemplates'
import { loadBooking, siteUrl, trialGuestLink } from './trialInvites'

/**
 * Turns a notification job into the words that go out: the template's text
 * (admins edit it under Follow-ups → Message templates) with its
 * placeholders filled from the booking, class or invoice the job is about.
 *
 *   @clientName          the parent's first name
 *   {{Child Name}}       the student
 *   {{Trial Date}}       e.g. "Saturday, 5 December 2026" (family's time zone)
 *   {{Confirmed Time}}   e.g. "4:00 PM – 5:00 PM (East Africa Time)"
 *   {{Tutor Name}}       the tutor
 *   {{Classroom Link}}   the family's join link for the trial classroom
 *   {{Invoice Number}} {{Amount Due}} {{Due Date}} {{Programme}}
 *   {{Classes}} {{Payment Instructions}} {{Invoice Link}}
 */

export type NotificationJob = {
  id: string
  dedupe_key: string
  event: string
  template_key: string | null
  channel: 'whatsapp' | 'email' | 'sms' | 'in_app'
  category: 'service' | 'marketing'
  recipient_user_id: string | null
  recipient_phone: string | null
  recipient_email: string | null
  recipient_name: string | null
  recipient_time_zone: string | null
  trial_booking_id: string | null
  lead_id: string | null
  calendar_event_id: string | null
  student_user_id: string | null
  tutor_id: string | null
  marketer_id: string | null
  follow_up_id: string | null
  invoice_id: string | null
  payload: Record<string, unknown> | null
  subject: string | null
  body: string | null
  scheduled_for: string
  respect_quiet_hours: boolean
  condition: string | null
  status: string
  needs_manual: boolean
  attempts: number
  max_attempts: number
  whatsapp_message_id: string | null
}

export type MessageTemplate = {
  key: string
  channel: string
  subject: string | null
  body: string
  enabled: boolean
  wa_template_name: string | null
  wa_language: string
  wa_params: string[]
}

export type InvoiceDetails = {
  invoice_number: string
  student_name: string
  programme: string | null
  currency: string
  total: number
  amount_paid: number
  issue_date: string
  due_date: string
  classes_included: number
  status: string
  items: {
    description: string
    quantity: number
    unit_price: number
    amount: number
  }[]
  paymentInstructions: string
  footerNote: string | null
}

export type RenderedMessage = {
  template: MessageTemplate | null
  subject: string
  text: string
  /** Placeholder values, for WhatsApp template parameters. */
  values: Record<string, string>
  invoice: InvoiceDetails | null
  /** Where the email's button goes, if anywhere. */
  link: { label: string; url: string } | null
}

export class RenderError extends Error {}

const firstName = (name: string | null | undefined) =>
  (name ?? '').trim().split(/\s+/)[0] || 'there'

const money = (currency: string, amount: number) =>
  `${currency} ${(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const dateText = (isoDate: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`))

/** Normalised placeholder name: "{{ Trial Date }}" and "trial_date" match. */
const slot = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

export function fillPlaceholders(
  text: string,
  values: Record<string, string>,
): string {
  const lookup = new Map(
    Object.entries(values).map(([key, value]) => [slot(key), value]),
  )
  return text
    .replace(/@clientName\b/g, values.clientName ?? 'there')
    .replace(
      /\{\{\s*([^{}]{1,40}?)\s*\}\}/g,
      (match, name: string) => lookup.get(slot(name)) ?? match,
    )
}

async function loadTemplate(
  key: string | null,
): Promise<MessageTemplate | null> {
  if (!key) return null
  const { data, error } = await supabase
    .from('message_templates')
    .select(
      'key, channel, subject, body, enabled, wa_template_name, wa_language, wa_params',
    )
    .eq('key', key)
    .maybeSingle()
  if (error) throw new Error(`Couldn’t load template ${key}: ${error.message}`)
  const template: MessageTemplate | null = data ?? null
  return template
}

async function classValues(
  job: NotificationJob,
  values: Record<string, string>,
) {
  const zone = knownZone(job.recipient_time_zone)
  if (job.calendar_event_id) {
    const { data: event } = await supabase
      .from('calendar_events')
      .select('start_time, end_time, tutor_id')
      .eq('id', job.calendar_event_id)
      .maybeSingle()
    const start =
      typeof job.payload?.start === 'string'
        ? job.payload.start
        : event?.start_time
    if (start && event?.end_time) {
      const when = classTime(new Date(start), new Date(event.end_time), zone)
      values['Trial Date'] = when.day
      values['Confirmed Time'] = when.hours
    }
    const tutorId = job.tutor_id ?? event?.tutor_id
    if (tutorId) {
      const { data: tutor } = await supabase
        .from('users')
        .select('full_name')
        .eq('id', tutorId)
        .maybeSingle()
      if (tutor?.full_name) values['Tutor Name'] = tutor.full_name
    }
  }
}

async function trialValues(
  job: NotificationJob,
  values: Record<string, string>,
) {
  if (!job.trial_booking_id) return
  const booking = await loadBooking(job.trial_booking_id)
  values['Child Name'] = booking.student_name
  if (!values.clientName || values.clientName === 'there')
    values.clientName = firstName(booking.parent_name)
  // Only messages that mention the link need it; a finished or removed trial
  // has none, so they fall back to the dashboard.
  try {
    values['Classroom Link'] = await trialGuestLink(booking)
  } catch {
    values['Classroom Link'] = `${siteUrl()}/login`
  }
}

async function invoiceValues(
  job: NotificationJob,
  values: Record<string, string>,
): Promise<InvoiceDetails | null> {
  const invoiceId =
    job.invoice_id ??
    (typeof job.payload?.invoice_id === 'string'
      ? job.payload.invoice_id
      : null)
  if (!invoiceId) return null
  const [{ data: invoice, error }, { data: items }, { data: settings }] =
    await Promise.all([
      supabase
        .from('invoices')
        .select(
          'id, invoice_number, student_name, parent_name, programme, currency, total, amount_paid, issue_date, due_date, classes_included, status',
        )
        .eq('id', invoiceId)
        .maybeSingle(),
      supabase
        .from('invoice_items')
        .select('description, quantity, unit_price, amount')
        .eq('invoice_id', invoiceId)
        .order('position'),
      supabase
        .from('billing_settings')
        .select('payment_instructions, footer_note')
        .eq('id', 1)
        .maybeSingle(),
    ])
  if (error) throw new Error(`Couldn’t load the invoice: ${error.message}`)
  if (!invoice) throw new RenderError('The invoice no longer exists.')
  const due = Number(invoice.total) - Number(invoice.amount_paid)
  values['Child Name'] = invoice.student_name
  values.clientName = firstName(invoice.parent_name ?? job.recipient_name)
  values['Invoice Number'] = invoice.invoice_number
  values['Amount Due'] = money(invoice.currency, due)
  values['Due Date'] = dateText(invoice.due_date)
  values.Programme = invoice.programme ?? 'coding classes'
  values.Classes = String(invoice.classes_included ?? '')
  values['Payment Instructions'] = settings?.payment_instructions ?? ''
  values['Invoice Link'] =
    `${siteUrl()}/student?view=billing&invoice=${encodeURIComponent(invoice.id)}`
  return {
    invoice_number: invoice.invoice_number,
    student_name: invoice.student_name,
    programme: invoice.programme,
    currency: invoice.currency,
    total: Number(invoice.total),
    amount_paid: Number(invoice.amount_paid),
    issue_date: invoice.issue_date,
    due_date: invoice.due_date,
    classes_included: invoice.classes_included,
    status: invoice.status,
    items: (items ?? []).map((item) => ({
      description: item.description,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      amount: Number(item.amount),
    })),
    paymentInstructions: settings?.payment_instructions ?? '',
    footerNote: settings?.footer_note ?? null,
  }
}

export async function renderJob(
  job: NotificationJob,
): Promise<RenderedMessage> {
  const template = await loadTemplate(job.template_key)
  if (job.template_key && !template)
    throw new RenderError(`Template ${job.template_key} no longer exists.`)
  if (template && !template.enabled)
    throw new RenderError('This message was switched off in Message templates.')

  const values: Record<string, string> = {
    clientName: firstName(job.recipient_name),
  }
  if (typeof job.payload?.child_name === 'string')
    values['Child Name'] = job.payload.child_name
  await classValues(job, values)
  await trialValues(job, values)
  const invoice = await invoiceValues(job, values)
  values['Child Name'] ??= 'your child'

  const body = template?.body ?? job.body
  if (!body) throw new RenderError('The message has no text.')
  const text = fillPlaceholders(body, values)
  const subject = fillPlaceholders(
    template?.subject ?? job.subject ?? 'A message from Tech Talk Hub',
    values,
  )
  const link = invoice
    ? { label: 'View your invoice', url: values['Invoice Link'] }
    : values['Classroom Link'] && /\{\{\s*Classroom Link\s*\}\}/i.test(body)
      ? { label: 'Join the class', url: values['Classroom Link'] }
      : null
  return { template, subject, text, values, invoice, link }
}

/** The values for an approved WhatsApp template's {{1}}, {{2}}..., in order. */
export function templateParams(message: RenderedMessage): string[] {
  return (message.template?.wa_params ?? []).map((name) =>
    name === 'clientName'
      ? (message.values.clientName ?? 'there')
      : fillPlaceholders(`{{${name}}}`, message.values).replace(
          /^\{\{.*\}\}$/,
          '-',
        ),
  )
}

// ── email ───────────────────────────────────────────────────────────────────

const BRAND = '#3f51b5'
const INK = '#172554'
const MUTED = '#556079'
const PANEL = '#f2f4fb'
const CANVAS = '#eceff7'
const FONT =
  "'Figtree', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

const linkify = (escaped: string) =>
  escaped.replace(
    /https?:\/\/[^\s<]+/g,
    (url) =>
      `<a href="${url}" style="color:${BRAND};word-break:break-all;">${url}</a>`,
  )

function invoiceTable(invoice: InvoiceDetails): string {
  const rows = invoice.items
    .map(
      (item) => `<tr>
        <td style="padding:10px 16px;font-family:${FONT};font-size:15px;line-height:22px;color:${INK};">${esc(item.description)}${item.quantity !== 1 ? ` &times; ${item.quantity}` : ''}</td>
        <td align="right" style="padding:10px 16px;font-family:${FONT};font-size:15px;line-height:22px;color:${INK};white-space:nowrap;">${esc(money(invoice.currency, item.amount))}</td>
      </tr>`,
    )
    .join('')
  const due = invoice.total - invoice.amount_paid
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${PANEL}" style="background:${PANEL};border-radius:16px;margin:8px 0 18px;">
    <tr><td colspan="2" style="padding:16px 16px 6px;font-family:${FONT};font-size:13px;line-height:18px;color:${MUTED};">Invoice ${esc(invoice.invoice_number)} &middot; issued ${esc(dateText(invoice.issue_date))} &middot; due ${esc(dateText(invoice.due_date))}</td></tr>
    ${rows}
    ${invoice.amount_paid > 0 ? `<tr><td style="padding:6px 16px;font-family:${FONT};font-size:14px;color:${MUTED};">Paid so far</td><td align="right" style="padding:6px 16px;font-family:${FONT};font-size:14px;color:${MUTED};">${esc(money(invoice.currency, invoice.amount_paid))}</td></tr>` : ''}
    <tr>
      <td style="padding:12px 16px 16px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:800;color:${INK};">Amount due</td>
      <td align="right" style="padding:12px 16px 16px;font-family:${FONT};font-size:20px;line-height:24px;font-weight:800;color:${INK};white-space:nowrap;">${esc(money(invoice.currency, due))}</td>
    </tr>
  </table>`
}

/** A plain, branded email: the message's paragraphs, the invoice if any, a button. */
export function messageEmail(message: RenderedMessage): {
  subject: string
  html: string
  text: string
} {
  const blocks = message.text.split(/\n{2,}/)
  const paragraphs = blocks
    .map(
      (block) =>
        `<p style="margin:0 0 14px;font-family:${FONT};font-size:16px;line-height:26px;color:${INK};">${linkify(esc(block)).replace(/\n/g, '<br>')}</p>`,
    )
    .join('')
  const button = message.link
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 18px;"><tr><td bgcolor="${BRAND}" style="background:${BRAND};border-radius:999px;"><a href="${esc(message.link.url)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(message.link.label)}&nbsp;&rarr;</a></td></tr></table>`
    : ''
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(message.subject)}</title></head>
<body style="margin:0;padding:0;background:${CANVAS};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${CANVAS}" style="background:${CANVAS};"><tr><td align="center" style="padding:28px 12px 36px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:100%;">
<tr><td style="padding:0 32px 16px;font-family:${FONT};font-size:20px;font-weight:800;color:${BRAND};">Tech Talk Hub</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:22px;padding:34px 32px 24px;">
${paragraphs}
${message.invoice ? invoiceTable(message.invoice) : ''}
${button}
</td></tr>
<tr><td style="padding:20px 32px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">${message.invoice?.footerNote ? `${esc(message.invoice.footerNote)}<br>` : ''}&copy; ${new Date().getFullYear()} Tech Talk Hub &middot; Coding and AI classes for children</td></tr>
</table></td></tr></table></body></html>`
  const text = [
    message.text,
    message.invoice
      ? [
          '',
          `Invoice ${message.invoice.invoice_number}`,
          ...message.invoice.items.map(
            (item) =>
              `- ${item.description}: ${money(message.invoice!.currency, item.amount)}`,
          ),
          `Amount due: ${money(message.invoice.currency, message.invoice.total - message.invoice.amount_paid)}`,
        ].join('\n')
      : '',
    message.link ? `\n${message.link.label}: ${message.link.url}` : '',
  ].join('\n')
  return { subject: message.subject, html, text }
}
