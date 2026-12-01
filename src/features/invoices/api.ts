import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../supabase'
import type { Json, Tables } from '../../types/database'

/**
 * Invoices. Reads go straight to the tables (row-level security: admins see
 * all, a sales rep their families', a family its own sent invoices). Every
 * change goes through the database functions in 20261202140000_invoices.sql;
 * emails go out through the server's existing email sender, so no key ever
 * reaches the browser.
 */

export type Invoice = Tables<'invoices'>
export type InvoiceItem = Tables<'invoice_items'>
export type InvoicePayment = Tables<'invoice_payments'>
export type InvoiceEvent = Tables<'invoice_events'>
export type BillingSettings = Tables<'billing_settings'>
export type StudentBilling = Tables<'student_billing'>
export type InvoiceStatus = 'draft' | 'pending' | 'paid' | 'unpaid' | 'void'

export const STATUS_TEXT: Record<string, string> = {
  draft: 'Draft',
  pending: 'Pending',
  paid: 'Paid',
  unpaid: 'Unpaid',
  void: 'Void',
}
export const STATUS_TONE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
  pending:
    'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  paid: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  unpaid: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  void: 'bg-slate-100 text-slate-400 line-through dark:bg-white/5 dark:text-slate-500',
}

export const PAYMENT_METHODS = [
  { value: 'mpesa', label: 'M-Pesa' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
]

export const balanceOf = (invoice: Pick<Invoice, 'total' | 'amount_paid'>) =>
  Math.max(0, invoice.total - invoice.amount_paid)

export function money(
  amount: number | string | null | undefined,
  currency = 'KES',
) {
  const value = Number(amount ?? 0)
  try {
    return new Intl.NumberFormat('en-KE', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(value)
  } catch {
    return `${currency} ${value.toLocaleString()}`
  }
}

export const dateText = (value: string | null | undefined) =>
  value
    ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('en-KE', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—'

const SETUP_HINT =
  'Invoices need the 20261202140000 database update. Ask an admin to apply it.'
function rethrow(error: { message: string }): never {
  if (
    /invoice|billing/.test(error.message) &&
    /exist|schema cache/i.test(error.message)
  )
    throw new Error(SETUP_HINT)
  throw new Error(error.message)
}

export const invoiceKeys = {
  all: ['invoices'] as const,
  list: ['invoices', 'list'] as const,
  detail: (id: string) => ['invoices', 'detail', id] as const,
  settings: ['invoices', 'settings'] as const,
  plans: ['invoices', 'plans'] as const,
  students: ['invoices', 'students'] as const,
  mine: (id: string) => ['invoices', 'mine', id] as const,
}

export function useInvoices() {
  return useQuery({
    queryKey: invoiceKeys.list,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .order('issue_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(2000)
      if (error) rethrow(error)
      return data ?? []
    },
    refetchInterval: 60_000,
  })
}

/** Lines, payments, history and the email delivery log for one invoice. */
export function useInvoiceDetail(id: string | null, withHistory = true) {
  return useQuery({
    queryKey: invoiceKeys.detail(id ?? 'none'),
    enabled: Boolean(id),
    queryFn: async () => {
      const invoiceId = id ?? ''
      const [items, payments, events, jobs] = await Promise.all([
        supabase
          .from('invoice_items')
          .select('*')
          .eq('invoice_id', invoiceId)
          .order('position'),
        supabase
          .from('invoice_payments')
          .select('*')
          .eq('invoice_id', invoiceId)
          .order('paid_on', { ascending: false }),
        withHistory
          ? supabase
              .from('invoice_events')
              .select('*')
              .eq('invoice_id', invoiceId)
              .order('created_at', { ascending: false })
          : null,
        withHistory
          ? supabase
              .from('notification_jobs')
              .select(
                'id, template_key, channel, status, recipient_email, scheduled_for, sent_at, attempts, last_error, provider',
              )
              .eq('invoice_id', invoiceId)
              .order('scheduled_for', { ascending: false })
          : null,
      ])
      if (items.error) rethrow(items.error)
      if (payments.error) rethrow(payments.error)
      return {
        items: items.data ?? [],
        payments: payments.data ?? [],
        events: events?.data ?? [],
        deliveries: jobs?.data ?? [],
      }
    },
  })
}

export function useBillingSettings() {
  return useQuery({
    queryKey: invoiceKeys.settings,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('billing_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle()
      if (error) rethrow(error)
      return data
    },
    staleTime: 5 * 60_000,
  })
}

export type BillingStudent = {
  id: string
  full_name: string | null
  email: string | null
  classes_remaining: number | null
}
export function useBillingStudents() {
  return useQuery({
    queryKey: invoiceKeys.students,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('id, full_name, email, classes_remaining')
        .eq('role', 'student')
        .order('full_name')
        .limit(5000)
      if (error) rethrow(error)
      const students: BillingStudent[] = data ?? []
      return students
    },
    staleTime: 5 * 60_000,
  })
}

export function useBillingPlans() {
  return useQuery({
    queryKey: invoiceKeys.plans,
    queryFn: async () => {
      const { data, error } = await supabase.from('student_billing').select('*')
      if (error) rethrow(error)
      return data ?? []
    },
  })
}

/** The signed-in family's invoices (sent ones only), their classes left and how to pay. */
export function useMyBilling(userId: string) {
  return useQuery({
    queryKey: invoiceKeys.mine(userId),
    queryFn: async () => {
      const [invoices, me, settings] = await Promise.all([
        supabase
          .from('invoices')
          .select('*')
          .eq('student_id', userId)
          .neq('status', 'void')
          .order('issue_date', { ascending: false }),
        supabase
          .from('users')
          .select('classes_remaining, full_name')
          .eq('id', userId)
          .maybeSingle(),
        supabase.from('billing_settings').select('*').eq('id', 1).maybeSingle(),
      ])
      if (invoices.error) rethrow(invoices.error)
      return {
        invoices: invoices.data ?? [],
        classesRemaining: me.data?.classes_remaining ?? null,
        settings: settings.data,
      }
    },
  })
}

export type InvoiceLine = {
  description: string
  quantity: number
  unit_price: number
}

type JsonFields = { [key: string]: Json | undefined }

export type InvoiceAction =
  | { kind: 'save'; id: string | null; fields: JsonFields }
  | { kind: 'send'; id: string }
  | {
      kind: 'pay'
      id: string
      amount: number
      paidOn: string
      method: string
      reference: string
      note: string
      creditClasses: boolean
    }
  | { kind: 'void'; id: string; reason: string }
  | { kind: 'next'; studentId: string }
  | { kind: 'note'; id: string; note: string }
  | { kind: 'settings'; fields: JsonFields }
  | { kind: 'plan'; studentId: string; fields: JsonFields }

export function useInvoiceActions() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (action: InvoiceAction): Promise<Invoice | null> => {
      switch (action.kind) {
        case 'save': {
          const { data, error } = await supabase.rpc('invoice_save', {
            // null creates a new invoice; generated Args can't say "uuid or null".
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
            p_id: action.id as string,
            p: action.fields,
          })
          if (error) rethrow(error)
          return data
        }
        case 'send': {
          const { data, error } = await supabase.rpc('invoice_send', {
            p_id: action.id,
          })
          if (error) rethrow(error)
          return data
        }
        case 'pay': {
          const { data, error } = await supabase.rpc('invoice_record_payment', {
            p_id: action.id,
            p_amount: action.amount,
            p_paid_on: action.paidOn,
            p_method: action.method,
            p_reference: action.reference || undefined,
            p_note: action.note || undefined,
            p_credit_classes: action.creditClasses,
          })
          if (error) rethrow(error)
          return data
        }
        case 'void': {
          const { data, error } = await supabase.rpc('invoice_void', {
            p_id: action.id,
            p_reason: action.reason,
          })
          if (error) rethrow(error)
          return data
        }
        case 'next': {
          const { data, error } = await supabase.rpc('invoice_create_next', {
            p_student_id: action.studentId,
          })
          if (error) rethrow(error)
          return data
        }
        case 'note': {
          const { error } = await supabase.rpc('invoice_add_note', {
            p_id: action.id,
            p_note: action.note,
          })
          if (error) rethrow(error)
          return null
        }
        case 'settings': {
          const { error } = await supabase.rpc('billing_settings_save', {
            p: action.fields,
          })
          if (error) rethrow(error)
          return null
        }
        case 'plan': {
          const { error } = await supabase.rpc('student_billing_save', {
            p_student_id: action.studentId,
            p: action.fields,
          })
          if (error) rethrow(error)
          return null
        }
      }
      return null
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
  })
}

/** Builds the PDF in the browser (the library loads only when someone downloads). */
export async function downloadInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  payments: InvoicePayment[],
  settings: BillingSettings | null | undefined,
) {
  const [{ pdf }, { InvoiceDocument }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./InvoicePdf'),
  ])
  const blob = await pdf(
    InvoiceDocument({ invoice, items, payments, settings }),
  ).toBlob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${invoice.invoice_number}.pdf`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Loads the lines and payments first, then downloads. */
export async function downloadInvoiceById(
  invoice: Invoice,
  settings: BillingSettings | null | undefined,
) {
  const [items, payments] = await Promise.all([
    supabase
      .from('invoice_items')
      .select('*')
      .eq('invoice_id', invoice.id)
      .order('position'),
    supabase
      .from('invoice_payments')
      .select('*')
      .eq('invoice_id', invoice.id)
      .order('paid_on'),
  ])
  if (items.error) rethrow(items.error)
  await downloadInvoicePdf(
    invoice,
    items.data ?? [],
    payments.data ?? [],
    settings,
  )
}
