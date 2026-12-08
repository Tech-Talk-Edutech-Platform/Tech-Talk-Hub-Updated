import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../supabase'
import { oneOf } from '../../lib/oneOf'
import { serverFetch } from '../../lib/serverApi'
import type { Json, Tables } from '../../types/database'

/**
 * Data for "Reminders & Follow-ups" (admins and sales). Reads go straight to
 * the tables (row-level security limits a rep to their own families); every
 * change goes through the database functions in
 * 20261202130000_notification_engine.sql, which check who is asking.
 */

export type FollowUp = Tables<'follow_ups'>
export type FollowUpEvent = Tables<'follow_up_events'>
export type NotificationJob = Tables<'notification_jobs'>
export type MessageTemplate = Tables<'message_templates'>
export type CallLog = Tables<'call_logs'>

export type FollowUpType = FollowUp['type']
export const FOLLOW_UP_TYPES: { value: string; label: string }[] = [
  { value: 'enrollment', label: 'Enrollment' },
  { value: 'reschedule', label: 'Reschedule trial' },
  { value: 'missed_trial', label: 'Missed trial' },
  { value: 'final_follow_up', label: 'Final follow-up' },
  { value: 'callback', label: 'Call back' },
  { value: 'fee_reminder', label: 'Fee reminder' },
  { value: 'renewal', label: 'Renewal' },
  { value: 'progress_update', label: 'Progress update' },
  { value: 'general', label: 'General' },
]
export const typeLabel = (value: string) =>
  FOLLOW_UP_TYPES.find((type) => type.value === value)?.label ?? value

/** What the list shows: "overdue" is an open follow-up past its time. */
const SHOWN_STATUSES = [
  'upcoming',
  'overdue',
  'rescheduled',
  'completed',
  'cancelled',
] as const
export type ShownStatus = (typeof SHOWN_STATUSES)[number]
export function shownStatus(followUp: FollowUp, now: number): ShownStatus {
  if (
    (followUp.status === 'upcoming' || followUp.status === 'rescheduled') &&
    Date.parse(followUp.due_at) < now
  ) {
    return 'overdue'
  }
  return oneOf(followUp.status, SHOWN_STATUSES, 'upcoming')
}

export const STATUS_TEXT: Record<ShownStatus, string> = {
  upcoming: 'Upcoming',
  overdue: 'Overdue',
  rescheduled: 'Rescheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
}
export const STATUS_TONE: Record<ShownStatus, string> = {
  upcoming:
    'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300',
  overdue: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  rescheduled:
    'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  completed:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  cancelled: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
}

export const JOB_STATUS_TEXT: Record<string, string> = {
  pending: 'Pending',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

const SETUP_HINT =
  'Reminders & Follow-ups need the 20261202130000 database update. Ask an admin to apply it.'
function rethrow(error: { message: string }): never {
  if (
    /follow_ups|notification_jobs|message_templates|call_logs/.test(
      error.message,
    ) &&
    /exist|schema cache/i.test(error.message)
  ) {
    throw new Error(SETUP_HINT)
  }
  throw new Error(error.message)
}

export const followUpKeys = {
  all: ['follow-ups'] as const,
  list: (from: string, to: string) => ['follow-ups', 'list', from, to] as const,
  events: (id: string) => ['follow-ups', 'events', id] as const,
  jobs: (filters: string) => ['follow-ups', 'jobs', filters] as const,
  templates: ['follow-ups', 'templates'] as const,
  staff: ['follow-ups', 'staff'] as const,
  status: ['follow-ups', 'channels'] as const,
  me: ['follow-ups', 'me'] as const,
}

/** Follow-ups due in the window, plus every open one (so nothing overdue hides). */
export function useFollowUps(from: Date, to: Date) {
  return useQuery({
    queryKey: followUpKeys.list(from.toISOString(), to.toISOString()),
    queryFn: async () => {
      const window = `and(due_at.gte.${from.toISOString()},due_at.lt.${to.toISOString()})`
      const { data, error } = await supabase
        .from('follow_ups')
        .select('*')
        .or(`${window},status.in.(upcoming,rescheduled)`)
        .order('due_at', { ascending: true })
        .limit(1000)
      if (error) rethrow(error)
      return data ?? []
    },
    refetchInterval: 60_000,
  })
}

export function useFollowUpEvents(id: string | null) {
  return useQuery({
    queryKey: followUpKeys.events(id ?? 'none'),
    enabled: Boolean(id),
    queryFn: async () => {
      const [events, calls] = await Promise.all([
        supabase
          .from('follow_up_events')
          .select('*')
          .eq('follow_up_id', id ?? '')
          .order('created_at', { ascending: false }),
        supabase
          .from('call_logs')
          .select('*')
          .eq('follow_up_id', id ?? '')
          .order('created_at', { ascending: false }),
      ])
      if (events.error) rethrow(events.error)
      return { events: events.data ?? [], calls: calls.data ?? [] }
    },
  })
}

export type StaffMember = {
  id: string
  full_name: string | null
  role: string | null
}
export function useSalesStaff() {
  return useQuery({
    queryKey: followUpKeys.staff,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('id, full_name, role')
        .in('role', ['marketer', 'owner', 'operations_admin', 'tech_admin'])
        .neq('is_active', false)
        .order('full_name')
      if (error) rethrow(error)
      const staff: StaffMember[] = data ?? []
      return staff
    },
    staleTime: 5 * 60_000,
  })
}

/**
 * Tutors for the follow-ups list: every tutor (for the filter), plus the
 * assigned tutor of each enrolled student, for follow-ups saved without one.
 */
export function useFollowUpTutors(studentIds: string[]) {
  const ids = [...new Set(studentIds)].toSorted()
  return useQuery({
    queryKey: ['follow-ups', 'tutors', ids.join(',')] as const,
    queryFn: async () => {
      const tutors = await supabase
        .from('users')
        .select('id, full_name')
        .eq('role', 'tutor')
        .order('full_name')
      if (tutors.error) rethrow(tutors.error)
      const assigned = new Map<string, string>()
      if (ids.length > 0) {
        const students = await supabase
          .from('users')
          .select('id, assigned_tutor_id')
          .in('id', ids)
        for (const row of students.data ?? []) {
          if (row.assigned_tutor_id) assigned.set(row.id, row.assigned_tutor_id)
        }
      }
      return { tutors: tutors.data ?? [], assigned }
    },
    staleTime: 5 * 60_000,
  })
}

export function useMyPhone(userId: string) {
  return useQuery({
    queryKey: followUpKeys.me,
    queryFn: async () => {
      const mine = await supabase.rpc('my_phone')
      if (!mine.error) return mine.data ?? null
      // Before migration 20261208140000 the column could still be read directly.
      const { data } = await supabase
        .from('users')
        .select('phone')
        .eq('id', userId)
        .maybeSingle()
      return data?.phone ?? null
    },
  })
}

export type JobFilters = {
  channel: string
  status: string
  from: string
  search: string
}

export function useNotificationJobs(filters: JobFilters) {
  return useQuery({
    queryKey: followUpKeys.jobs(JSON.stringify(filters)),
    queryFn: async () => {
      let query = supabase
        .from('notification_jobs')
        .select('*')
        .gte('scheduled_for', filters.from)
        .order('scheduled_for', { ascending: false })
        .limit(300)
      if (filters.channel !== 'all')
        query = query.eq('channel', filters.channel)
      if (filters.status === 'manual')
        query = query.eq('needs_manual', true).eq('status', 'pending')
      else if (filters.status !== 'all')
        query = query.eq('status', filters.status)
      const { data, error } = await query
      if (error) rethrow(error)
      // The text the server wrote for WhatsApp (templates are filled in on send).
      const messageIds = (data ?? [])
        .map((job) => job.whatsapp_message_id)
        .filter((id): id is string => Boolean(id))
      const texts = new Map<string, { body: string; status: string }>()
      if (messageIds.length) {
        const { data: messages } = await supabase
          .from('whatsapp_messages')
          .select('id, body, status')
          .in('id', messageIds)
        for (const message of messages ?? [])
          texts.set(message.id, { body: message.body, status: message.status })
      }
      const needle = filters.search.trim().toLowerCase()
      return (data ?? [])
        .map((job) =>
          Object.assign(job, {
            text:
              job.body ??
              (job.whatsapp_message_id
                ? (texts.get(job.whatsapp_message_id)?.body ?? null)
                : null),
            queueStatus: job.whatsapp_message_id
              ? (texts.get(job.whatsapp_message_id)?.status ?? null)
              : null,
          }),
        )
        .filter(
          (job) =>
            !needle ||
            [
              job.recipient_name,
              job.recipient_phone,
              job.recipient_email,
              job.text,
              job.event,
              job.template_key,
            ].some((value) => value?.toLowerCase().includes(needle)),
        )
    },
    refetchInterval: 30_000,
  })
}

export function useTemplates() {
  return useQuery({
    queryKey: followUpKeys.templates,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('message_templates')
        .select('*')
        .order('key')
      if (error) rethrow(error)
      return data ?? []
    },
  })
}

export type ChannelStatus = {
  whatsapp: { api: boolean; webhook: boolean }
  email: { providers: string[] }
  sms: boolean
  calls: { clickToCall: boolean }
  scheduler: { cronSecret: boolean }
}
export function useChannelStatus() {
  return useQuery({
    queryKey: followUpKeys.status,
    queryFn: () => serverFetch<ChannelStatus>('/api/notifications/status'),
    staleTime: 5 * 60_000,
    retry: false,
  })
}

/** All the writes, each followed by a refresh of the follow-up data. */
export function useFollowUpActions() {
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: followUpKeys.all })
  const run = <T>(fn: () => Promise<T>) =>
    fn().then(async (result) => {
      await refresh()
      return result
    })
  return useMutation({
    mutationFn: async (action: FollowUpAction) =>
      run(async () => {
        switch (action.kind) {
          case 'save': {
            const { data, error } = await supabase.rpc('follow_up_save', {
              // null creates a new follow-up; generated Args can't say "uuid or null".
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
              p_id: action.id as string,
              p_fields: action.fields,
            })
            if (error) rethrow(error)
            return data
          }
          case 'reschedule': {
            const { error } = await supabase.rpc('follow_up_reschedule', {
              p_id: action.id,
              p_due_at: action.dueAt,
              p_note: action.note,
            })
            if (error) rethrow(error)
            return null
          }
          case 'status': {
            const { error } = await supabase.rpc('follow_up_set_status', {
              p_id: action.id,
              p_status: action.status,
              p_note: action.note,
              p_outcome: action.outcome,
            })
            if (error) rethrow(error)
            return null
          }
          case 'note': {
            const { error } = await supabase.rpc('follow_up_add_note', {
              p_id: action.id,
              p_note: action.note,
              p_kind: action.noteKind,
            })
            if (error) rethrow(error)
            return null
          }
          case 'call': {
            const { error } = await supabase.rpc('log_call', {
              p_to_phone: action.phone,
              p_outcome: action.outcome,
              p_notes: action.notes,
              p_follow_up_id: action.followUpId ?? undefined,
              p_lead_id: action.leadId ?? undefined,
            })
            if (error) rethrow(error)
            return null
          }
          case 'job': {
            const { error } = await supabase.rpc('notification_job_action', {
              p_id: action.id,
              p_action: action.action,
            })
            if (error) rethrow(error)
            if (action.action !== 'cancel') {
              // Send it now rather than at the next minute's run.
              await serverFetch('/api/notifications/run', {
                method: 'POST',
              }).catch(() => undefined)
            }
            return null
          }
          case 'template': {
            const { error } = await supabase.rpc('message_template_save', {
              p_key: action.key,
              p_body: action.body,
              p_subject: action.subject ?? undefined,
              p_enabled: action.enabled,
              p_wa_template_name: action.waTemplateName ?? undefined,
            })
            if (error) rethrow(error)
            return null
          }
          case 'opt-out': {
            const { error } = await supabase.rpc('set_contact_opt_out', {
              p_phone: action.phone,
              p_opt_out: action.optOut,
              p_note: action.note,
            })
            if (error) rethrow(error)
            return null
          }
          case 'mark-sent': {
            const { error } = await supabase.rpc('mark_whatsapp_sent', {
              p_message_id: action.messageId,
            })
            if (error) rethrow(error)
            return null
          }
          case 'my-phone': {
            const { error } = await supabase.rpc('set_my_phone', {
              p_phone: action.phone,
            })
            if (error) rethrow(error)
            return null
          }
        }
        return null
      }),
  })
}

export type FollowUpAction =
  | {
      kind: 'save'
      id: string | null
      fields: { [key: string]: Json | undefined }
    }
  | { kind: 'reschedule'; id: string; dueAt: string; note?: string }
  | {
      kind: 'status'
      id: string
      status: 'completed' | 'cancelled' | 'upcoming'
      note?: string
      outcome?: string
    }
  | {
      kind: 'note'
      id: string
      note: string
      noteKind: 'note' | 'message' | 'call'
    }
  | {
      kind: 'call'
      phone: string
      outcome?: string
      notes?: string
      followUpId?: string | null
      leadId?: string | null
    }
  | { kind: 'job'; id: string; action: 'cancel' | 'retry' | 'send_now' }
  | {
      kind: 'template'
      key: string
      body: string
      subject?: string | null
      enabled: boolean
      waTemplateName?: string | null
    }
  | { kind: 'opt-out'; phone: string; optOut: boolean; note?: string }
  | { kind: 'my-phone'; phone: string }
  | { kind: 'mark-sent'; messageId: string }

/** Rings the rep's phone and connects the parent (Africa's Talking). */
export function startPlatformCall(
  to: string,
  followUpId?: string | null,
  leadId?: string | null,
) {
  return serverFetch<{ callId: string; message: string }>(
    '/api/calls/click-to-call',
    {
      method: 'POST',
      body: { to, followUpId, leadId },
    },
  )
}

/** "254712345678" for wa.me and tel: links. */
export function phoneDigits(phone: string | null | undefined): string {
  let digits = (phone ?? '').replace(/\D/g, '')
  if (digits.startsWith('0') && digits.length <= 11)
    digits = `254${digits.slice(1)}`
  return digits
}
