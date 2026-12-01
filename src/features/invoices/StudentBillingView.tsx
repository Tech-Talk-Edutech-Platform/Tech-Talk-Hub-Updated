import { useState } from 'react'
import { Download, Landmark, ReceiptText, Wallet } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { Pill } from '../followUps/ui'
import { errorText } from '../followUps/format'
import {
  balanceOf,
  dateText,
  downloadInvoiceById,
  money,
  STATUS_TEXT,
  STATUS_TONE,
  useMyBilling,
  type Invoice,
} from './api'

/**
 * The family's invoices: what's due, classes left, how to pay, and a PDF of
 * each. Invoice emails link here with ?invoice=<id>, which is highlighted.
 */
export default function StudentBillingView({
  userId,
  invoiceId,
}: {
  userId: string
  invoiceId: string | null
}) {
  const billing = useMyBilling(userId)
  const [busy, setBusy] = useState<string | null>(null)
  const invoices = billing.data?.invoices ?? []
  const settings = billing.data?.settings
  const open = invoices.filter(
    (row) => row.status === 'pending' || row.status === 'unpaid',
  )
  const currency = open[0]?.currency ?? settings?.currency ?? 'KES'
  const balance = open.reduce((sum, row) => sum + balanceOf(row), 0)
  const overdue = invoices.some((row) => row.status === 'unpaid')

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

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Invoices & Payments
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Your invoices, what's due, and how to pay.
        </p>
      </header>

      {billing.error ? (
        <p
          role="alert"
          className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700"
        >
          {billing.error.message}
        </p>
      ) : billing.isLoading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div
              className={`rounded-3xl border p-5 ${overdue ? 'border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10' : 'border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900'}`}
            >
              <Wallet
                size={20}
                className={overdue ? 'text-rose-600' : 'text-indigo-600'}
                aria-hidden
              />
              <p className="mt-2 text-xs font-bold text-slate-500">
                Balance due
              </p>
              <p className="text-2xl font-black tabular-nums">
                {money(balance, currency)}
              </p>
              {overdue && (
                <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                  An invoice is past its due date.
                </p>
              )}
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
              <ReceiptText size={20} className="text-indigo-600" aria-hidden />
              <p className="mt-2 text-xs font-bold text-slate-500">
                Classes left
              </p>
              <p className="text-2xl font-black tabular-nums">
                {billing.data?.classesRemaining ?? '—'}
              </p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
              <Landmark size={20} className="text-indigo-600" aria-hidden />
              <p className="mt-2 text-xs font-bold text-slate-500">
                Open invoices
              </p>
              <p className="text-2xl font-black tabular-nums">{open.length}</p>
            </div>
          </div>

          {settings?.payment_instructions && open.length > 0 && (
            <section className="rounded-3xl border border-indigo-100 bg-indigo-50/60 p-5 dark:border-indigo-500/20 dark:bg-indigo-500/10">
              <h2 className="font-black text-slate-900 dark:text-white">
                How to pay
              </h2>
              <p className="mt-2 text-sm whitespace-pre-line text-slate-700 dark:text-slate-200">
                {settings.payment_instructions}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Use the invoice number as the payment reference. Your invoice is
                marked paid once the team confirms the payment.
              </p>
            </section>
          )}

          {invoices.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/10">
              No invoices yet.
            </div>
          ) : (
            <ul className="space-y-2">
              {invoices.map((row) => (
                <li
                  key={row.id}
                  className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 sm:flex-row sm:items-center dark:bg-slate-900 ${
                    row.id === invoiceId
                      ? 'border-indigo-400 ring-2 ring-indigo-100 dark:ring-indigo-500/20'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {row.invoice_number}
                      </span>
                      <Pill
                        tone={STATUS_TONE[row.status] ?? STATUS_TONE.pending}
                      >
                        {STATUS_TEXT[row.status] ?? row.status}
                      </Pill>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {[
                        row.programme,
                        row.classes_included > 0 &&
                          `${row.classes_included} classes`,
                        `issued ${dateText(row.issue_date)}`,
                        row.status !== 'paid' &&
                          `due ${dateText(row.due_date)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black tabular-nums">
                      {money(
                        row.status === 'paid' ? row.total : balanceOf(row),
                        row.currency,
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {row.status === 'paid'
                        ? `paid ${row.paid_at ? dateText(row.paid_at) : ''}`
                        : 'to pay'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy === row.id}
                    onClick={() => void download(row)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5"
                  >
                    <Download size={14} aria-hidden />{' '}
                    {busy === row.id ? 'Preparing…' : 'PDF'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
