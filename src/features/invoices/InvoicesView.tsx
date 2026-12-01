import { useState } from 'react'
import { useNow } from '../../hooks/useNow'
import { oneOf } from '../../lib/oneOf'
import {
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileWarning,
  Plus,
  Search,
  Send,
} from 'lucide-react'
import { toast } from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import { Tabs } from '../../components/ui/Tabs'
import type { AppRole } from '../../types/roles'
import { useSalesStaff } from '../followUps/api'
import {
  Field,
  inputClass,
  Pill,
  primaryButton,
  selectClass,
  smallButton,
} from '../followUps/ui'
import { errorText } from '../followUps/format'
import {
  balanceOf,
  dateText,
  downloadInvoiceById,
  money,
  STATUS_TEXT,
  STATUS_TONE,
  useBillingPlans,
  useBillingSettings,
  useBillingStudents,
  useInvoiceActions,
  useInvoices,
  type BillingSettings,
  type BillingStudent,
  type Invoice,
  type StudentBilling,
} from './api'
import { InvoiceDetails, InvoiceEditor } from './InvoiceDialogs'

type Tab = 'invoices' | 'plans' | 'settings'
const STATUS_FILTERS = [
  'all',
  'draft',
  'pending',
  'paid',
  'unpaid',
  'void',
] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]
const sumDue = (rows: Invoice[]) =>
  rows.reduce((sum, row) => sum + balanceOf(row), 0)

/**
 * Invoices for admins. Owners and operations admins create, send and record
 * payments; other admins can look. When a student is down to their last
 * classes (2 by default) the next enrolment invoice is made and emailed
 * automatically, and admins and the family's rep are told.
 */
export default function InvoicesView({
  role,
  invoiceId,
}: {
  userId: string
  role: AppRole
  invoiceId: string | null
}) {
  const canManage = role === 'owner' || role === 'operations_admin'
  const [tab, setTab] = useState<Tab>('invoices')
  const tabs: { value: Tab; label: string }[] = [
    { value: 'invoices', label: 'Invoices' },
    { value: 'plans', label: 'Billing plans' },
    { value: 'settings', label: 'Settings' },
  ]
  const settings = useBillingSettings()
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Invoices
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Create, send and track invoices. Emails go out through the platform's
          email sender; parents see their invoices under Invoices & Payments.
          {!canManage &&
            ' You can view invoices; owners and operations admins make changes.'}
        </p>
      </header>
      <Tabs
        id="invoices"
        label="Invoices"
        tabs={tabs}
        value={tab}
        onChange={setTab}
      >
        {tab === 'invoices' && (
          <InvoiceList
            canManage={canManage}
            settings={settings.data}
            initialId={invoiceId}
          />
        )}
        {tab === 'plans' && (
          <BillingPlans canManage={canManage} settings={settings.data} />
        )}
        {tab === 'settings' && (
          <BillingSettingsForm
            canManage={canManage}
            settings={settings.data}
            loading={settings.isLoading}
          />
        )}
      </Tabs>
    </div>
  )
}

function InvoiceList({
  canManage,
  settings,
  initialId,
}: {
  canManage: boolean
  settings: BillingSettings | null | undefined
  initialId: string | null
}) {
  const invoices = useInvoices()
  const students = useBillingStudents()
  const plans = useBillingPlans()
  const staff = useSalesStaff()
  const actions = useInvoiceActions()
  const [status, setStatus] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [openId, setOpenId] = useState<string | null>(initialId)
  const [editing, setEditing] = useState<Invoice | 'new' | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const staffName = (id: string | null) =>
    id
      ? (staff.data?.find((member) => member.id === id)?.full_name ??
        'Team member')
      : '—'

  const all = invoices.data ?? []
  const currency = settings?.currency ?? 'KES'
  const byStatus = (value: string) => all.filter((row) => row.status === value)
  const pending = byStatus('pending')
  const unpaid = byStatus('unpaid')
  const now = useNow(60_000)
  const monthStart = new Date(now)
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const paidThisMonth = byStatus('paid').filter(
    (row) => row.paid_at && Date.parse(row.paid_at) >= monthStart.getTime(),
  )

  const needle = search.trim().toLowerCase()
  const shown = all
    .filter((row) => status === 'all' || row.status === status)
    .filter(
      (row) =>
        (!from || row.issue_date >= from) && (!to || row.issue_date <= to),
    )
    .filter(
      (row) =>
        !needle ||
        [
          row.invoice_number,
          row.student_name,
          row.parent_name,
          row.parent_email,
          row.programme,
        ].some((value) => value?.toLowerCase().includes(needle)),
    )
  const selected = all.find((row) => row.id === openId) ?? null

  const resend = (invoice: Invoice) => {
    setBusy(invoice.id)
    actions.mutate(
      { kind: 'send', id: invoice.id },
      {
        onSuccess: () =>
          toast.success(
            `${invoice.invoice_number} emailed to ${invoice.parent_email ?? 'the family'}.`,
          ),
        onError: (error) => toast.error(errorText(error)),
        onSettled: () => setBusy(null),
      },
    )
  }
  const download = async (invoice: Invoice) => {
    setBusy(invoice.id)
    try {
      await downloadInvoiceById(invoice, settings)
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setBusy(null)
    }
  }

  const card = (
    filter: StatusFilter,
    label: string,
    count: number,
    amount: number,
    Icon: typeof Clock3,
    tone: string,
  ) => (
    <button
      type="button"
      aria-pressed={status === filter}
      onClick={() => setStatus(status === filter ? 'all' : filter)}
      className={`flex items-center gap-3 rounded-2xl border bg-white p-4 text-left dark:bg-slate-900 ${
        status === filter
          ? 'border-indigo-400 ring-2 ring-indigo-100 dark:ring-indigo-500/20'
          : 'border-slate-200 hover:border-slate-300 dark:border-white/10'
      }`}
    >
      <span
        className={`flex size-10 items-center justify-center rounded-xl ${tone}`}
      >
        <Icon size={18} aria-hidden />
      </span>
      <span>
        <span className="block text-xs font-bold text-slate-500">{label}</span>
        <span className="block text-xl font-black text-slate-900 tabular-nums dark:text-white">
          {count}
        </span>
        <span className="text-xs text-slate-500 tabular-nums">
          {money(amount, currency)}
        </span>
      </span>
    </button>
  )

  return (
    <div className="space-y-5 pt-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {card(
          'pending',
          'Pending (sent, not yet due)',
          pending.length,
          sumDue(pending),
          Clock3,
          'bg-amber-50 text-amber-600 dark:bg-amber-500/10',
        )}
        {card(
          'paid',
          'Paid this month',
          paidThisMonth.length,
          paidThisMonth.reduce((sum, row) => sum + row.amount_paid, 0),
          CheckCircle2,
          'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10',
        )}
        {card(
          'unpaid',
          'Unpaid (past due)',
          unpaid.length,
          sumDue(unpaid),
          FileWarning,
          'bg-rose-50 text-rose-600 dark:bg-rose-500/10',
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Status"
          value={status}
          onChange={(event) =>
            setStatus(oneOf(event.target.value, STATUS_FILTERS, 'all'))
          }
          className={selectClass}
        >
          <option value="all">All statuses</option>
          {(['draft', 'pending', 'paid', 'unpaid', 'void'] as const).map(
            (value) => (
              <option key={value} value={value}>
                {STATUS_TEXT[value]}
              </option>
            ),
          )}
        </select>
        <input
          type="date"
          aria-label="Invoice date from"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          className={selectClass}
        />
        <input
          type="date"
          aria-label="Invoice date to"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          className={selectClass}
        />
        <div className="relative min-w-52 flex-1">
          <Search
            size={14}
            className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search number, student, parent…"
            className={`${selectClass} w-full pl-8`}
          />
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className={primaryButton}
          >
            <Plus size={15} aria-hidden /> New invoice
          </button>
        )}
      </div>

      {invoices.error ? (
        <p
          role="alert"
          className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {invoices.error.message}
        </p>
      ) : invoices.isLoading ? (
        <p className="p-4 text-sm text-slate-500">Loading invoices…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/10">
          {all.length === 0
            ? 'No invoices yet.'
            : 'No invoices match these filters.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
          <table className="w-full min-w-[60rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-white/10">
                {[
                  'Invoice',
                  'Student',
                  'Parent',
                  'Programme',
                  'Amount due',
                  'Invoice date',
                  'Due date',
                  'Status',
                  '',
                ].map((heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className={`px-4 py-3 font-bold ${heading === 'Amount due' ? 'text-right' : ''}`}
                  >
                    {heading || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5"
                >
                  <td className="px-4 py-3 font-extrabold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setOpenId(row.id)}
                      className="hover:underline"
                    >
                      {row.invoice_number}
                    </button>
                    {row.source === 'auto' && (
                      <span className="ml-1.5 text-[10px] font-bold text-sky-600">
                        AUTO
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{row.student_name}</td>
                  <td className="px-4 py-3">
                    {row.parent_name ?? '—'}
                    {row.parent_email && (
                      <span className="block text-xs text-slate-500">
                        {row.parent_email}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{row.programme ?? '—'}</td>
                  <td className="px-4 py-3 text-right font-bold whitespace-nowrap tabular-nums">
                    {money(
                      row.status === 'void' ? 0 : balanceOf(row),
                      row.currency,
                    )}
                    {row.amount_paid > 0 && row.status !== 'paid' && (
                      <span className="block text-xs font-normal text-slate-500">
                        of {money(row.total, row.currency)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {dateText(row.issue_date)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {dateText(row.due_date)}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={STATUS_TONE[row.status] ?? STATUS_TONE.draft}>
                      {STATUS_TEXT[row.status] ?? row.status}
                    </Pill>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setOpenId(row.id)}
                        className={smallButton}
                        aria-label={`View ${row.invoice_number}`}
                      >
                        <Eye size={13} aria-hidden /> View
                      </button>
                      <button
                        type="button"
                        disabled={busy === row.id}
                        onClick={() => void download(row)}
                        className={smallButton}
                        aria-label={`Download ${row.invoice_number}`}
                      >
                        <Download size={13} aria-hidden />
                      </button>
                      {canManage &&
                        row.status !== 'void' &&
                        row.status !== 'paid' && (
                          <button
                            type="button"
                            disabled={busy === row.id}
                            onClick={() => resend(row)}
                            className={smallButton}
                            aria-label={`${row.status === 'draft' ? 'Send' : 'Resend'} ${row.invoice_number}`}
                          >
                            <Send size={13} aria-hidden />{' '}
                            {row.status === 'draft' ? 'Send' : 'Resend'}
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && !editing && (
        <InvoiceDetails
          invoice={selected}
          settings={settings}
          canManage={canManage}
          staffName={staffName}
          onEdit={() => setEditing(selected)}
          onClose={() => setOpenId(null)}
        />
      )}
      {editing && (
        <InvoiceEditor
          invoice={editing === 'new' ? null : editing}
          students={students.data ?? []}
          plans={plans.data ?? []}
          settings={settings}
          onClose={() => setEditing(null)}
          onSaved={(saved) => setOpenId(saved.id)}
        />
      )}
    </div>
  )
}

/** What each student is billed per cycle; the automatic invoice uses it. */
function BillingPlans({
  canManage,
  settings,
}: {
  canManage: boolean
  settings: BillingSettings | null | undefined
}) {
  const students = useBillingStudents()
  const plans = useBillingPlans()
  const actions = useInvoiceActions()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<BillingStudent | null>(null)
  const planFor = (id: string) =>
    plans.data?.find((plan) => plan.student_id === id)
  const needle = search.trim().toLowerCase()
  const rows = (students.data ?? []).filter(
    (student) =>
      !needle ||
      `${student.full_name ?? ''} ${student.email ?? ''}`
        .toLowerCase()
        .includes(needle),
  )
  const threshold = settings?.auto_invoice_at_classes ?? 2

  const createNext = (student: BillingStudent) =>
    actions.mutate(
      { kind: 'next', studentId: student.id },
      {
        onSuccess: (invoice) =>
          toast.success(
            `Invoice ${invoice?.invoice_number ?? ''} created${settings?.auto_send ? ' and emailed' : ''}.`,
          ),
        onError: (error) => toast.error(errorText(error)),
      },
    )

  return (
    <div className="space-y-4 pt-5">
      <p className="text-sm text-slate-500">
        When a student's classes left drop to {threshold}, the next invoice is
        created from their plan
        {settings?.auto_send ? ' and emailed' : ' as a draft'}. Students without
        a plan use their last invoice's amount; if there is none, admins are
        asked to set a price.
      </p>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search students…"
        className={`${inputClass} max-w-sm`}
      />
      <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-white/10">
              <th className="px-4 py-3 font-bold">Student</th>
              <th className="px-4 py-3 font-bold">Classes left</th>
              <th className="px-4 py-3 font-bold">Programme</th>
              <th className="px-4 py-3 font-bold">Per cycle</th>
              <th className="px-4 py-3 font-bold">Auto invoice</th>
              <th className="px-4 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((student) => {
              const plan = planFor(student.id)
              const low =
                student.classes_remaining !== null &&
                student.classes_remaining <= threshold
              return (
                <tr
                  key={student.id}
                  className="border-b border-slate-100 last:border-0 dark:border-white/5"
                >
                  <td className="px-4 py-3 font-bold">
                    {student.full_name ?? student.email}
                    <span className="block text-xs font-normal text-slate-500">
                      {plan?.parent_email ?? student.email}
                    </span>
                  </td>
                  <td
                    className={`px-4 py-3 tabular-nums ${low ? 'font-extrabold text-rose-600' : ''}`}
                  >
                    {student.classes_remaining ?? '—'}
                  </td>
                  <td className="px-4 py-3">{plan?.programme ?? '—'}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {plan?.amount
                      ? `${money(plan.amount, plan.currency ?? settings?.currency ?? 'KES')} · ${plan.classes_per_cycle ?? settings?.default_classes_per_cycle ?? 8} classes`
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {plan ? (plan.auto_invoice ? 'On' : 'Off') : 'On (default)'}
                  </td>
                  <td className="px-4 py-3">
                    {canManage && (
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(student)}
                          className={smallButton}
                        >
                          Plan
                        </button>
                        <button
                          type="button"
                          disabled={actions.isPending}
                          onClick={() => createNext(student)}
                          className={smallButton}
                        >
                          Next invoice
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {editing && (
        <PlanEditor
          student={editing}
          plan={planFor(editing.id)}
          settings={settings}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function PlanEditor({
  student,
  plan,
  settings,
  onClose,
}: {
  student: BillingStudent
  plan: StudentBilling | undefined
  settings: BillingSettings | null | undefined
  onClose: () => void
}) {
  const actions = useInvoiceActions()
  const [form, setForm] = useState({
    programme: plan?.programme ?? '',
    amount: plan?.amount ? String(plan.amount) : '',
    classes_per_cycle: String(
      plan?.classes_per_cycle ?? settings?.default_classes_per_cycle ?? 8,
    ),
    due_days: plan?.due_days ? String(plan.due_days) : '',
    parent_name: plan?.parent_name ?? '',
    parent_email: plan?.parent_email ?? '',
    parent_phone: plan?.parent_phone ?? '',
    auto_invoice: plan?.auto_invoice ?? true,
    notes: plan?.notes ?? '',
  })
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((old) => ({ ...old, [key]: value }))
  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title={`Billing plan · ${student.full_name ?? student.email}`}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          actions.mutate(
            { kind: 'plan', studentId: student.id, fields: form },
            {
              onSuccess: () => {
                toast.success('Plan saved.')
                onClose()
              },
              onError: (error) => toast.error(errorText(error)),
            },
          )
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Programme">
            <input
              value={form.programme}
              onChange={(event) => set('programme', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={`Price per cycle (${settings?.currency ?? 'KES'})`}>
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.amount}
              onChange={(event) => set('amount', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Classes per cycle">
            <input
              type="number"
              min={1}
              max={500}
              value={form.classes_per_cycle}
              onChange={(event) => set('classes_per_cycle', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            label="Days to pay"
            hint={`Empty = ${settings?.default_due_days ?? 7} days`}
          >
            <input
              type="number"
              min={0}
              max={90}
              value={form.due_days}
              onChange={(event) => set('due_days', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Parent name">
            <input
              value={form.parent_name}
              onChange={(event) => set('parent_name', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Parent email (invoices go here)">
            <input
              type="email"
              value={form.parent_email}
              onChange={(event) => set('parent_email', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Parent phone">
            <input
              type="tel"
              value={form.parent_phone}
              onChange={(event) => set('parent_phone', event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            checked={form.auto_invoice}
            onChange={(event) => set('auto_invoice', event.target.checked)}
            className="size-4 accent-indigo-600"
          />
          Create the next invoice automatically when classes run low
        </label>
        <Field label="Notes (internal)">
          <textarea
            rows={2}
            value={form.notes}
            onChange={(event) => set('notes', event.target.value)}
            className={inputClass}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={smallButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={actions.isPending}
            className={primaryButton}
          >
            Save plan
          </button>
        </div>
      </form>
    </Modal>
  )
}

function BillingSettingsForm({
  canManage,
  settings,
  loading,
}: {
  canManage: boolean
  settings: BillingSettings | null | undefined
  loading: boolean
}) {
  if (loading) return <p className="pt-5 text-sm text-slate-500">Loading…</p>
  if (!settings)
    return (
      <p className="pt-5 text-sm text-slate-500">
        Billing settings appear once the invoices database update is applied.
      </p>
    )
  return (
    <SettingsFields
      key={settings.updated_at}
      canManage={canManage}
      settings={settings}
    />
  )
}

function SettingsFields({
  canManage,
  settings,
}: {
  canManage: boolean
  settings: BillingSettings
}) {
  const actions = useInvoiceActions()
  const [form, setForm] = useState({
    business_name: settings.business_name,
    invoice_prefix: settings.invoice_prefix,
    currency: settings.currency,
    default_due_days: String(settings.default_due_days),
    default_classes_per_cycle: String(settings.default_classes_per_cycle),
    auto_invoice_enabled: settings.auto_invoice_enabled,
    auto_invoice_at_classes: String(settings.auto_invoice_at_classes),
    auto_send: settings.auto_send,
    payment_instructions: settings.payment_instructions,
    footer_note: settings.footer_note ?? '',
  })
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((old) => ({ ...old, [key]: value }))
  return (
    <form
      className="max-w-3xl space-y-4 pt-5"
      onSubmit={(event) => {
        event.preventDefault()
        actions.mutate(
          { kind: 'settings', fields: form },
          {
            onSuccess: () => toast.success('Billing settings saved.'),
            onError: (error) => toast.error(errorText(error)),
          },
        )
      }}
    >
      <fieldset disabled={!canManage} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Business name">
            <input
              value={form.business_name}
              onChange={(event) => set('business_name', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Invoice number prefix" hint="TTH → TTH-2026-0001">
            <input
              value={form.invoice_prefix}
              maxLength={8}
              onChange={(event) =>
                set('invoice_prefix', event.target.value.toUpperCase())
              }
              className={inputClass}
            />
          </Field>
          <Field label="Currency">
            <input
              value={form.currency}
              maxLength={3}
              onChange={(event) =>
                set('currency', event.target.value.toUpperCase())
              }
              className={inputClass}
            />
          </Field>
          <Field label="Days to pay">
            <input
              type="number"
              min={0}
              max={90}
              value={form.default_due_days}
              onChange={(event) => set('default_due_days', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Classes per cycle (default)">
            <input
              type="number"
              min={1}
              max={500}
              value={form.default_classes_per_cycle}
              onChange={(event) =>
                set('default_classes_per_cycle', event.target.value)
              }
              className={inputClass}
            />
          </Field>
          <Field label="Invoice when classes left reach">
            <input
              type="number"
              min={0}
              max={20}
              value={form.auto_invoice_at_classes}
              onChange={(event) =>
                set('auto_invoice_at_classes', event.target.value)
              }
              className={inputClass}
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            checked={form.auto_invoice_enabled}
            onChange={(event) =>
              set('auto_invoice_enabled', event.target.checked)
            }
            className="size-4 accent-indigo-600"
          />
          Create the next invoice automatically when a student's classes run low
        </label>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            checked={form.auto_send}
            onChange={(event) => set('auto_send', event.target.checked)}
            className="size-4 accent-indigo-600"
          />
          Email automatic invoices straight away (otherwise they wait as drafts)
        </label>
        <Field
          label="Payment instructions"
          hint="Shown on every invoice, email and the parent's billing page."
        >
          <textarea
            rows={4}
            value={form.payment_instructions}
            onChange={(event) =>
              set('payment_instructions', event.target.value)
            }
            className={inputClass}
          />
        </Field>
        <Field label="Footer note (optional)">
          <input
            value={form.footer_note}
            onChange={(event) => set('footer_note', event.target.value)}
            className={inputClass}
          />
        </Field>
        {canManage && (
          <button
            type="submit"
            disabled={actions.isPending}
            className={primaryButton}
          >
            Save settings
          </button>
        )}
      </fieldset>
    </form>
  )
}
