import { useQuery } from '@tanstack/react-query'
import { oneOf } from '../../lib/oneOf'
import { supabase } from '../../supabase'
import type { Database } from '../../types/database'

/**
 * Every class in a date range with what happened to it: held, not held,
 * cancelled, live or upcoming, plus how often it was moved. From the
 * database's class_records() (20261202120000), which also keeps cancelled
 * trials whose slot went back to being an open slot.
 */
export type ClassRecord =
  Database['public']['Functions']['class_records']['Returns'][number]

const RECORD_STATUSES = [
  'held',
  'not_held',
  'cancelled',
  'live',
  'upcoming',
] as const
export type RecordStatus = (typeof RECORD_STATUSES)[number]
export const toRecordStatus = (value: string): RecordStatus =>
  oneOf(value, RECORD_STATUSES, 'upcoming')

export const STATUS_LABEL: Record<RecordStatus, string> = {
  held: 'Held',
  not_held: 'Not held',
  cancelled: 'Cancelled',
  live: 'Live now',
  upcoming: 'Upcoming',
}

export const STATUS_TONE: Record<RecordStatus, string> = {
  held: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  not_held:
    'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200',
  cancelled: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  live: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300',
  upcoming: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200',
}

export const TYPE_LABEL: Record<string, string> = {
  trial: 'Trial',
  regular: 'Regular',
  makeup: 'Make-up',
}

export function useClassRecords(from: Date, to: Date, enabled = true) {
  return useQuery({
    queryKey: ['class-records', from.toISOString(), to.toISOString()],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('class_records', {
        p_from: from.toISOString(),
        p_to: to.toISOString(),
      })
      if (error) {
        if (
          /class_records/.test(error.message) &&
          /function|schema cache/i.test(error.message)
        ) {
          throw new Error(
            'Class records need the 20261202120000 database update. Ask an admin to apply it.',
          )
        }
        throw error
      }
      return data ?? []
    },
    staleTime: 30_000,
  })
}
