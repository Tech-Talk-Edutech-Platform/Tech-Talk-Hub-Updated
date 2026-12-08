import type { ReviewStatus } from './types'

/** Rules for profile links, lists and review states (no database calls). */

/** Same rule as the database: 3–30 lowercase letters, numbers, single dashes. */
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/

export function handleProblem(handle: string): string | null {
  const value = handle.trim()
  if (value.length < 3) return 'Use at least 3 characters.'
  if (value.length > 30) return 'Use 30 characters or fewer.'
  if (value !== value.toLowerCase()) return 'Use lowercase letters.'
  if (value.includes('--')) return 'Use one dash at a time.'
  if (!HANDLE_PATTERN.test(value))
    return 'Use letters, numbers and dashes, starting and ending with a letter or number.'
  return null
}

/** A link name from a display name: "Sam K." → "sam-k". */
export function suggestHandle(name: string) {
  const base = name
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/g, '')
  return base.length >= 3
    ? base
    : `${base || 'coder'}-${Math.floor(100 + Math.random() * 900)}`
}

/** First name and last initial, so a child's full name isn't public by default. */
export function defaultDisplayName(fullName: string | null | undefined) {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return ''
  const [first, ...rest] = parts
  const last = rest.at(-1)
  return last ? `${first} ${last[0]?.toUpperCase()}.` : first
}

/** "Scratch, loops , loops" → ["Scratch", "loops"], at most `max`. */
export function splitList(text: string, max: number, longest = 40) {
  const seen = new Set<string>()
  const items: string[] = []
  for (const raw of text.split(/[,\n]/)) {
    const item = raw.trim().slice(0, longest)
    if (!item || seen.has(item.toLowerCase())) continue
    seen.add(item.toLowerCase())
    items.push(item)
    if (items.length >= max) break
  }
  return items
}

export type ShowState = 'private' | 'pending' | 'public' | 'hidden'

export const STATE_TEXT: Record<ShowState, string> = {
  private: 'Private',
  pending: 'Waiting for review',
  public: 'Public',
  hidden: 'Hidden',
}

export const STATE_TONE: Record<ShowState, string> = {
  private: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
  pending:
    'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  public:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  hidden: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
}

/** Where a portfolio project stands. */
export function projectState(project: {
  is_public: boolean
  review_status: ReviewStatus
}): ShowState {
  if (!project.is_public) return 'private'
  if (project.review_status === 'hidden') return 'hidden'
  if (project.review_status === 'approved') return 'public'
  return 'pending'
}

/** "2026-03-04" as "4 Mar 2026". */
export function shortDate(value: string | null | undefined) {
  if (!value) return null
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(value.length === 10 ? { timeZone: 'UTC' } : {}),
  })
}
