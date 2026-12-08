import type { ReactNode } from 'react'

/** Small shared pieces for the Student 360 screens. */

export function Card({
  title,
  action,
  children,
  className = '',
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={`rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900 ${className}`}
    >
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h3 className="font-black text-slate-900 dark:text-white">
              {title}
            </h3>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Stat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'default' | 'warn' | 'good'
}) {
  const tones = {
    default: 'border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900',
    warn: 'border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10',
    good: 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10',
  }
  return (
    <div className={`min-w-0 rounded-2xl border p-4 ${tones[tone]}`}>
      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <div className="mt-1 text-lg leading-6 font-black break-words text-slate-900 dark:text-white">
        {value}
      </div>
      {hint && (
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </div>
      )}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 dark:border-white/10 dark:text-slate-400">
      {children}
    </p>
  )
}

/** A definition list row: label on the left, value on the right. */
export function Row({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-slate-100 py-2 text-sm last:border-0 dark:border-white/5">
      <dt className="font-bold text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words text-slate-900 dark:text-white">
        {children ?? '—'}
      </dd>
    </div>
  )
}

export function Table({
  head,
  children,
  label,
}: {
  head: string[]
  children: ReactNode
  label: string
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">{label}</caption>
        <thead className="bg-slate-50 text-xs font-bold text-slate-500 dark:bg-white/5 dark:text-slate-400">
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-3 py-2.5">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
          {children}
        </tbody>
      </table>
    </div>
  )
}
