import { useMemo, useState } from 'react'
import {
  Ban,
  Download,
  Pencil,
  Plus,
  Receipt,
  Send,
  Trash2,
} from 'lucide-react'
import { toast } from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import {
  Field,
  inputClass,
  Pill,
  primaryButton,
  secondaryButton,
  selectClass,
  smallButton,
} from '../followUps/ui'
import { errorText, fullTime } from '../followUps/format'
import {
  balanceOf,
  dateText,
  downloadInvoicePdf,
  money,
  PAYMENT_METHODS,
  STATUS_TEXT,
  STATUS_TONE,
  useInvoiceActions,
  useInvoiceDetail,
  type BillingSettings,
  type BillingStudent,
  type Invoice,
  type InvoiceLine,
  type StudentBilling,
} from './api'

/** A line being edited; `key` keeps React rows stable while lines are added and removed. */
type LineDraft = InvoiceLine & { key: string }
const blankLine = (): LineDraft => ({
  key: crypto.randomUUID(),
  description: '',
  quantity: 1,
  unit_price: 0,
})

const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const addDays = (day: string, days: number) => {
  const at = new Date(`${day}T12:00:00`)
  at.setDate(at.getDate() + days)
  return at.toISOString().slice(0, 10)
}

const EVENT_TEXT: Record<string, string> = {
  created: 'Created',
  edited: 'Edited',
  sent: 'Sent',
  emailed: 'Email delivered to the provider',
  email_failed: 'Email failed',
  reminder: 'Reminder',
  payment: 'Payment recorded',
  paid: 'Paid',
  unpaid: 'Became unpaid (past due date)',
  voided: 'Voided',
  credited: 'Classes credited',
  note: 'Note',
}

/** Create or edit an invoice: student, lines, dates, parent contact; save as draft or send. */
export function InvoiceEditor({
  invoice,
  students,
  plans,
  settings,
  onClose,
  onSaved,
}: {
  invoice: Invoice | null
  students: BillingStudent[]
  plans: StudentBilling[]
  settings: BillingSettings | null | undefined
  onClose: () => void
  onSaved: (invoice: Invoice) => void
}) {
  const detail = useInvoiceDetail(invoice?.id ?? null, false)
  const actions = useInvoiceActions()
  const issue = invoice?.issue_date ?? today()
  const [form, setForm] = useState({
    student_id: invoice?.student_id ?? '',
    kind: invoice?.kind ?? 'enrolment',
    programme: invoice?.programme ?? '',
    classes_included: String(
      invoice?.classes_included ?? settings?.default_classes_per_cycle ?? 8,
    ),
    issue_date: issue,
    due_date:
      invoice?.due_date ?? addDays(issue, settings?.default_due_days ?? 7),
    discount: String(invoice?.discount ?? 0),
    parent_name: invoice?.parent_name ?? '',
    parent_email: invoice?.parent_email ?? '',
    parent_phone: invoice?.parent_phone ?? '',
    notes: invoice?.notes ?? '',
  })
  const [lines, setLines] = useState<LineDraft[] | null>(
    invoice ? null : [blankLine()],
  )
  const [studentSearch, setStudentSearch] = useState('')
  const shownLines: LineDraft[] =
    lines ??
    detail.data?.items.map((item) => ({
      key: item.id,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
    })) ??
    []
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((old) => ({ ...old, [key]: value }))
  const currency = invoice?.currency ?? settings?.currency ?? 'KES'
  const subtotal = shownLines.reduce(
    (sum, item) => sum + (item.quantity || 0) * (item.unit_price || 0),
    0,
  )
  const total = Math.max(0, subtotal - Number(form.discount || 0))

  const matches = useMemo(() => {
    const needle = studentSearch.trim().toLowerCase()
    return students
      .filter(
        (student) =>
          !needle ||
          `${student.full_name ?? ''} ${student.email ?? ''}`
            .toLowerCase()
            .includes(needle),
      )
      .slice(0, 50)
  }, [students, studentSearch])

  // Picking a student fills in their billing plan (programme, price, parent).
  const pickStudent = (id: string) => {
    const plan = plans.find((row) => row.student_id === id)
    setForm((old) => ({
      ...old,
      student_id: id,
      programme: plan?.programme ?? old.programme,
      classes_included: String(plan?.classes_per_cycle ?? old.classes_included),
      parent_name: plan?.parent_name ?? old.parent_name,
      parent_email: plan?.parent_email ?? old.parent_email,
      parent_phone: plan?.parent_phone ?? old.parent_phone,
    }))
    if (plan?.amount && !invoice) {
      const classes = plan.classes_per_cycle ?? Number(form.classes_included)
      setLines([
        {
          key: crypto.randomUUID(),
          description: `${plan.programme ?? 'Classes'} — ${classes} classes`,
          quantity: 1,
          unit_price: plan.amount ?? 0,
        },
      ])
    }
  }

  const editLine = (index: number, patch: Partial<InvoiceLine>) =>
    setLines(
      shownLines.map((item, at) =>
        at === index ? { ...item, ...patch } : item,
      ),
    )

  const save = (send: boolean) => {
    if (!invoice && !form.student_id) {
      toast.error('Pick the student this invoice is for.')
      return
    }
    actions.mutate(
      {
        kind: 'save',
        id: invoice?.id ?? null,
        fields: {
          ...form,
          ...(invoice ? {} : { student_id: form.student_id, kind: form.kind }),
          items: shownLines.map(({ description, quantity, unit_price }) => ({
            description,
            quantity,
            unit_price,
          })),
          send,
        },
      },
      {
        onSuccess: (saved) => {
          toast.success(
            send
              ? 'Invoice saved and emailed to the parent.'
              : 'Invoice saved.',
          )
          if (saved) onSaved(saved)
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }

  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title={invoice ? `Edit ${invoice.invoice_number}` : 'New invoice'}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          save(false)
        }}
      >
        {!invoice ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Student">
              <input
                type="search"
                value={studentSearch}
                onChange={(event) => setStudentSearch(event.target.value)}
                placeholder="Search students…"
                className={`${inputClass} mb-1.5`}
              />
              <select
                required
                value={form.student_id}
                onChange={(event) => pickStudent(event.target.value)}
                className={`${selectClass} w-full`}
              >
                <option value="">Pick a student</option>
                {matches.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.full_name ?? student.email}{' '}
                    {student.classes_remaining !== null
                      ? `(${student.classes_remaining} classes left)`
                      : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Type"
              hint="Enrolment invoices count as a billing cycle: only one can be open per student."
            >
              <select
                value={form.kind}
                onChange={(event) => set('kind', event.target.value)}
                className={`${selectClass} w-full`}
              >
                <option value="enrolment">Enrolment (classes)</option>
                <option value="other">Other (materials, kit…)</option>
              </select>
            </Field>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            For{' '}
            <span className="font-bold text-slate-800 dark:text-white">
              {invoice.student_name}
            </span>
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Programme">
            <input
              value={form.programme}
              onChange={(event) => set('programme', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            label="Classes included"
            hint="Added to the balance when paid."
          >
            <input
              type="number"
              min={0}
              max={500}
              value={form.classes_included}
              onChange={(event) => set('classes_included', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Discount">
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.discount}
              onChange={(event) => set('discount', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Invoice date">
            <input
              type="date"
              required
              value={form.issue_date}
              onChange={(event) => set('issue_date', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Due date">
            <input
              type="date"
              required
              min={form.issue_date}
              value={form.due_date}
              onChange={(event) => set('due_date', event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Lines
          </legend>
          {shownLines.map((item, index) => (
            <div
              key={item.key}
              className="grid grid-cols-[1fr_5rem_7rem_auto] gap-2"
            >
              <input
                aria-label="Description"
                required
                value={item.description}
                onChange={(event) =>
                  editLine(index, { description: event.target.value })
                }
                placeholder="e.g. Coding — 8 classes"
                className={inputClass}
              />
              <input
                aria-label="Quantity"
                type="number"
                min={0}
                step="0.5"
                value={item.quantity}
                onChange={(event) =>
                  editLine(index, { quantity: Number(event.target.value) })
                }
                className={inputClass}
              />
              <input
                aria-label="Unit price"
                type="number"
                min={0}
                step="0.01"
                value={item.unit_price}
                onChange={(event) =>
                  editLine(index, { unit_price: Number(event.target.value) })
                }
                className={inputClass}
              />
              <button
                type="button"
                aria-label="Remove line"
                disabled={shownLines.length === 1}
                onClick={() =>
                  setLines(shownLines.filter((_, at) => at !== index))
                }
                className="rounded-xl px-2 text-slate-400 hover:text-rose-600 disabled:opacity-30"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setLines([...shownLines, blankLine()])}
            className={smallButton}
          >
            <Plus size={13} aria-hidden /> Add line
          </button>
          <p className="text-right text-sm">
            Subtotal {money(subtotal, currency)} ·{' '}
            <span className="font-extrabold">
              Total {money(total, currency)}
            </span>
          </p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Parent name">
            <input
              value={form.parent_name}
              onChange={(event) => set('parent_name', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            label="Parent email"
            hint="Leave empty to use the family's email."
          >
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
        <Field label="Notes on the invoice (optional)">
          <textarea
            rows={2}
            value={form.notes}
            onChange={(event) => set('notes', event.target.value)}
            className={inputClass}
          />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={actions.isPending}
            className={secondaryButton}
          >
            {invoice && invoice.status !== 'draft'
              ? 'Save changes'
              : 'Save as draft'}
          </button>
          <button
            type="button"
            disabled={actions.isPending}
            onClick={() => save(true)}
            className={primaryButton}
          >
            <Send size={14} aria-hidden />{' '}
            {invoice && invoice.status !== 'draft'
              ? 'Save & resend'
              : 'Save & email'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** One invoice: lines, payments, delivery log and the actions on it. */
export function InvoiceDetails({
  invoice,
  settings,
  canManage,
  staffName,
  onEdit,
  onClose,
}: {
  invoice: Invoice
  settings: BillingSettings | null | undefined
  canManage: boolean
  staffName: (id: string | null) => string
  onEdit: () => void
  onClose: () => void
}) {
  const detail = useInvoiceDetail(invoice.id)
  const actions = useInvoiceActions()
  const [mode, setMode] = useState<'none' | 'pay' | 'void'>('none')
  const [note, setNote] = useState('')
  const [downloading, setDownloading] = useState(false)
  const due = balanceOf(invoice)

  const run = (action: Parameters<typeof actions.mutate>[0], message: string) =>
    actions.mutate(action, {
      onSuccess: () => {
        toast.success(message)
        setMode('none')
      },
      onError: (error) => toast.error(errorText(error)),
    })

  const download = async () => {
    if (!detail.data) return
    setDownloading(true)
    try {
      await downloadInvoicePdf(
        invoice,
        detail.data.items,
        detail.data.payments,
        settings,
      )
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setDownloading(false)
    }
  }

  const history = [
    ...(detail.data?.events ?? []).map((event) => ({
      id: event.id,
      at: event.created_at,
      title: EVENT_TEXT[event.kind] ?? event.kind,
      text: event.note,
      who: event.actor_id,
    })),
    ...(detail.data?.deliveries ?? []).map((job) => ({
      id: job.id,
      at: job.sent_at ?? job.scheduled_for,
      title: `Email · ${(job.template_key ?? '').replaceAll('_', ' ')} · ${job.status}`,
      text: [
        job.recipient_email,
        job.provider && `via ${job.provider}`,
        job.last_error,
      ]
        .filter(Boolean)
        .join(' · '),
      who: null,
    })),
  ].toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title={`Invoice ${invoice.invoice_number}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={STATUS_TONE[invoice.status] ?? STATUS_TONE.draft}>
            {STATUS_TEXT[invoice.status] ?? invoice.status}
          </Pill>
          {invoice.source === 'auto' && (
            <Pill tone="bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
              Created automatically
            </Pill>
          )}
          {invoice.cycle_no && (
            <Pill tone="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
              Cycle {invoice.cycle_no}
            </Pill>
          )}
          {invoice.send_count > 0 && (
            <span className="text-xs text-slate-500">
              Emailed {invoice.send_count}× · last{' '}
              {invoice.last_sent_at ? fullTime(invoice.last_sent_at) : '—'}
            </span>
          )}
        </div>
        {invoice.trigger_note && (
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-500/10 dark:text-sky-200">
            {invoice.trigger_note}
          </p>
        )}

        <dl className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3 dark:bg-white/5">
          <div>
            <dt className="text-xs font-bold text-slate-500">Student</dt>
            <dd className="font-bold">{invoice.student_name}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Parent</dt>
            <dd className="font-bold">
              {invoice.parent_name ?? '—'}
              <span className="block font-normal text-slate-500">
                {invoice.parent_email ?? 'No email'}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Programme</dt>
            <dd className="font-bold">
              {invoice.programme ?? '—'}
              {invoice.classes_included > 0 && (
                <span className="block font-normal text-slate-500">
                  {invoice.classes_included} classes
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">
              Invoice date · due
            </dt>
            <dd className="font-bold">
              {dateText(invoice.issue_date)} · {dateText(invoice.due_date)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Total · paid</dt>
            <dd className="font-bold">
              {money(invoice.total, invoice.currency)} ·{' '}
              {money(invoice.amount_paid, invoice.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Amount due</dt>
            <dd className="text-lg font-black">
              {money(due, invoice.currency)}
            </dd>
          </div>
          {invoice.marketer_id && (
            <div>
              <dt className="text-xs font-bold text-slate-500">Sales rep</dt>
              <dd className="font-bold">{staffName(invoice.marketer_id)}</dd>
            </div>
          )}
        </dl>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500 dark:border-white/10">
              <th className="py-1.5 font-bold">Description</th>
              <th className="py-1.5 text-right font-bold">Qty</th>
              <th className="py-1.5 text-right font-bold">Price</th>
              <th className="py-1.5 text-right font-bold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(detail.data?.items ?? []).map((item) => (
              <tr
                key={item.id}
                className="border-b border-slate-100 dark:border-white/5"
              >
                <td className="py-1.5">{item.description}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {item.quantity}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {money(item.unit_price, invoice.currency)}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {money(item.amount, invoice.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={downloading || !detail.data}
            onClick={() => void download()}
            className={secondaryButton}
          >
            <Download size={14} aria-hidden />{' '}
            {downloading ? 'Preparing…' : 'Download PDF'}
          </button>
          {canManage && invoice.status !== 'void' && (
            <>
              <button
                type="button"
                disabled={actions.isPending}
                onClick={() =>
                  run(
                    { kind: 'send', id: invoice.id },
                    invoice.send_count
                      ? 'Invoice emailed again.'
                      : 'Invoice emailed.',
                  )
                }
                className={secondaryButton}
              >
                <Send size={14} aria-hidden />{' '}
                {invoice.status === 'draft' ? 'Send' : 'Resend'}
              </button>
              {invoice.status !== 'paid' && (
                <>
                  <button
                    type="button"
                    onClick={onEdit}
                    className={secondaryButton}
                  >
                    <Pencil size={14} aria-hidden /> Edit
                  </button>
                  {invoice.status !== 'draft' && (
                    <button
                      type="button"
                      onClick={() => setMode('pay')}
                      className={primaryButton}
                    >
                      <Receipt size={14} aria-hidden /> Record payment
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMode('void')}
                    className={`${secondaryButton} text-rose-600`}
                  >
                    <Ban size={14} aria-hidden /> Void
                  </button>
                </>
              )}
            </>
          )}
        </div>

        {mode === 'pay' && (
          <PaymentForm
            invoice={invoice}
            pending={actions.isPending}
            onCancel={() => setMode('none')}
            onSubmit={(action) => run(action, 'Payment recorded.')}
          />
        )}
        {mode === 'void' && (
          <VoidForm
            pending={actions.isPending}
            onCancel={() => setMode('none')}
            onSubmit={(reason) =>
              run({ kind: 'void', id: invoice.id, reason }, 'Invoice voided.')
            }
          />
        )}

        {(detail.data?.payments.length ?? 0) > 0 && (
          <section>
            <h3 className="mb-2 text-sm font-extrabold">Payments</h3>
            <ul className="space-y-1 text-sm">
              {detail.data?.payments.map((payment) => (
                <li
                  key={payment.id}
                  className="rounded-xl bg-emerald-50 px-3 py-2 dark:bg-emerald-500/10"
                >
                  {dateText(payment.paid_on)} ·{' '}
                  <span className="font-bold">
                    {money(payment.amount, invoice.currency)}
                  </span>{' '}
                  ·{' '}
                  {PAYMENT_METHODS.find((m) => m.value === payment.method)
                    ?.label ?? payment.method}
                  {payment.reference && ` · Ref ${payment.reference}`}
                  {payment.note && (
                    <span className="block text-xs text-slate-500">
                      {payment.note}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-sm font-extrabold">
            History & email delivery
          </h3>
          <form
            className="mb-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (!note.trim()) return
              actions.mutate(
                { kind: 'note', id: invoice.id, note: note.trim() },
                {
                  onSuccess: () => setNote(''),
                  onError: (error) => toast.error(errorText(error)),
                },
              )
            }}
          >
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Add a note…"
              className={inputClass}
            />
            <button
              type="submit"
              disabled={!note.trim()}
              className={secondaryButton}
            >
              Add
            </button>
          </form>
          <ol className="space-y-1.5 text-sm">
            {history.map((item) => (
              <li
                key={item.id}
                className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/5"
              >
                <p className="text-xs text-slate-500">
                  <span className="font-extrabold text-slate-700 capitalize dark:text-slate-200">
                    {item.title}
                  </span>{' '}
                  · {fullTime(item.at)}
                  {item.who && ` · ${staffName(item.who)}`}
                </p>
                {item.text && <p className="mt-0.5">{item.text}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Modal>
  )
}

function PaymentForm({
  invoice,
  pending,
  onCancel,
  onSubmit,
}: {
  invoice: Invoice
  pending: boolean
  onCancel: () => void
  onSubmit: (action: {
    kind: 'pay'
    id: string
    amount: number
    paidOn: string
    method: string
    reference: string
    note: string
    creditClasses: boolean
  }) => void
}) {
  const [amount, setAmount] = useState(String(balanceOf(invoice)))
  const [paidOn, setPaidOn] = useState(today())
  const [method, setMethod] = useState('mpesa')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [credit, setCredit] = useState(true)
  return (
    <form
      className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-white/10"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({
          kind: 'pay',
          id: invoice.id,
          amount: Number(amount),
          paidOn,
          method,
          reference,
          note,
          creditClasses: credit,
        })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Amount received">
          <input
            type="number"
            required
            min={0.01}
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Date received">
          <input
            type="date"
            required
            max={today()}
            value={paidOn}
            onChange={(event) => setPaidOn(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Method">
          <select
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            className={`${selectClass} w-full`}
          >
            {PAYMENT_METHODS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Reference"
          hint="M-Pesa code or bank ref. Each reference can be used once."
        >
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value.toUpperCase())}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Note (optional)">
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={inputClass}
        />
      </Field>
      {invoice.kind === 'enrolment' &&
        invoice.classes_included > 0 &&
        !invoice.classes_credited_at && (
          <label className="flex items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={credit}
              onChange={(event) => setCredit(event.target.checked)}
              className="size-4 accent-indigo-600"
            />
            When fully paid, add {invoice.classes_included} classes to{' '}
            {invoice.student_name}'s balance
          </label>
        )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Back
        </button>
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? 'Saving…' : 'Record payment'}
        </button>
      </div>
    </form>
  )
}

function VoidForm({
  pending,
  onCancel,
  onSubmit,
}: {
  pending: boolean
  onCancel: () => void
  onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  return (
    <form
      className="space-y-3 rounded-2xl border border-rose-200 p-4 dark:border-rose-500/30"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(reason)
      }}
    >
      <Field
        label="Why is it being voided?"
        hint="The invoice stays in the history; its reminders stop."
      >
        <input
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondaryButton}>
          Back
        </button>
        <button
          type="submit"
          disabled={pending || !reason.trim()}
          className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
        >
          Void invoice
        </button>
      </div>
    </form>
  )
}
