import type { Json } from '../../types/database'

/** How many slots one "repeating" request may create. */
export const MAX_SLOTS = 300

export type SkipReason = 'past' | 'too_far' | 'conflict'
export type SeriesResult = {
  series_id: string | null
  created: number
  first_start: string | null
  last_start: string | null
  skipped: { start: string; reason: SkipReason }[]
}

/** Every start from `first` on the chosen weekdays, up to and including `endDay`. */
export function seriesStarts(
  first: Date,
  days: number[],
  endDay: string | null,
): Date[] {
  if (!endDay || days.length === 0) return [first]
  const [y, m, d] = endDay.split('-').map(Number)
  const last = new Date(y, m - 1, d, 23, 59, 59)
  const starts: Date[] = []
  for (
    let day = new Date(first.getFullYear(), first.getMonth(), first.getDate());
    day <= last && starts.length <= MAX_SLOTS;
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  ) {
    if (!days.includes(day.getDay())) continue
    starts.push(
      new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        first.getHours(),
        first.getMinutes(),
      ),
    )
  }
  return starts
}

type JsonObject = { [key: string]: Json | undefined }
const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: Json | undefined) =>
  typeof value === 'string' ? value : null
const reasonOf = (value: Json | undefined): SkipReason =>
  value === 'past' || value === 'too_far' ? value : 'conflict'

/** create_tutor_availability_series()'s jsonb answer. */
export function parseSeriesResult(raw: Json): SeriesResult {
  const row = isObject(raw) ? raw : {}
  const skipped = Array.isArray(row.skipped) ? row.skipped : []
  return {
    series_id: text(row.series_id),
    created: typeof row.created === 'number' ? row.created : 0,
    first_start: text(row.first_start),
    last_start: text(row.last_start),
    skipped: skipped.filter(isObject).map((item) => ({
      start: text(item.start) ?? '',
      reason: reasonOf(item.reason),
    })),
  }
}
