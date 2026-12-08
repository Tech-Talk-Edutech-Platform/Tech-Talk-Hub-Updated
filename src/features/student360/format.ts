import { money } from '../invoices/api'

/** Dates and money for the Student 360 screens. */

export const day = (iso: string | null | undefined) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(
        undefined,
        { day: 'numeric', month: 'short', year: 'numeric' },
      )
    : '—'

export const dayTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—'

export const clock = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      })
    : null

/** "KES 12,000 · USD 50", or "—". */
export function moneyList(totals: Map<string, number>) {
  const parts = [...totals.entries()]
    .filter(([, amount]) => amount > 0)
    .map(([currency, amount]) => money(amount, currency))
  return parts.length ? parts.join(' · ') : null
}

export const cell = 'px-3 py-2.5 align-top text-slate-700 dark:text-slate-200'
