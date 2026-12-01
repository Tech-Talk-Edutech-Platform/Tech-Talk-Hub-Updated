import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { queryKeys } from '../../lib/queryClient'
import { supabase } from '../../supabase'
import { toPeriod, type UnavailablePeriod } from './tutorStatus'

type DbError = { code?: string; message?: string } | null

/** The table or functions don't exist yet: the migration isn't applied. */
export class StatusNotSetUpError extends Error {}

export const notSetUp = (error: DbError) =>
  error?.code === 'PGRST205' ||
  error?.code === 'PGRST202' ||
  error?.code === '42P01' ||
  error?.code === '42883' ||
  /tutor_unavailability|set_tutor_(un)?available/.test(error?.message ?? '')

function raise(error: DbError, fallback: string): never {
  if (notSetUp(error)) {
    throw new StatusNotSetUpError(
      'Availability status isn’t set up in the database yet: apply migration 20261201120000_tutor_availability_status.sql.',
    )
  }
  throw new Error(error?.message || fallback)
}

/**
 * Unavailable periods still running or to come: one tutor's, or every
 * tutor's ('all', for admins and sales). Empty before the migration.
 */
export async function loadPeriods(
  tutorId: string,
  signal?: AbortSignal,
): Promise<UnavailablePeriod[]> {
  let query = supabase
    .from('tutor_unavailability')
    .select('id, tutor_id, starts_at, ends_at, note')
    .or(`ends_at.is.null,ends_at.gt."${new Date().toISOString()}"`)
    .order('starts_at')
    .limit(500)
  if (tutorId !== 'all') query = query.eq('tutor_id', tutorId)
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query
  if (error) {
    if (notSetUp(error)) return []
    throw new Error(error.message || 'Couldn’t load availability.')
  }
  return data.map(toPeriod)
}

export function useUnavailablePeriods(tutorId: string | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.availability.periods(tutorId ?? 'none'),
    queryFn: ({ signal }) => loadPeriods(tutorId ?? 'all', signal),
    enabled: enabled && tutorId !== null,
    // Statuses end on their own; a minute late is fine.
    refetchInterval: 60_000,
    staleTime: 15_000,
  })
}

export type SetUnavailableInput = {
  /** Default now. */
  startsAt?: string
  /** Null: until they turn it back on. */
  endsAt: string | null
  note: string
  /** An admin setting another tutor's status. */
  tutorId?: string
}

export function useSetUnavailable() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: SetUnavailableInput) => {
      const { data, error } = await supabase.rpc('set_tutor_unavailable', {
        p_starts_at: input.startsAt,
        p_ends_at: input.endsAt ?? undefined,
        p_note: input.note.trim() || undefined,
        p_tutor: input.tutorId,
      })
      if (error) raise(error, 'Couldn’t save your status.')
      return { booked: data[0]?.booked ?? 0 }
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: queryKeys.availability.all }),
  })
}

export function useSetAvailable() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: { periodId?: string; tutorId?: string }) => {
      const { error } = await supabase.rpc('set_tutor_available', {
        p_id: input.periodId,
        p_tutor: input.tutorId,
      })
      if (error) raise(error, 'Couldn’t save your status.')
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: queryKeys.availability.all }),
  })
}
