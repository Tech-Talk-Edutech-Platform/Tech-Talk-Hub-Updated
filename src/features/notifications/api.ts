import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js'

import { queryKeys } from '../../lib/queryClient'
import { supabase } from '../../supabase'
import type { Tables } from '../../types/database'

/**
 * The signed-in person's notifications: "New trial booked with you", "A
 * session has been moved to you", a tutor who went unavailable over booked
 * classes. The database writes them; this reads them
 * (supabase/migrations/20261201120000_tutor_availability_status.sql).
 */
export type AppNotification = Pick<
  Tables<'notifications'>,
  'id' | 'message' | 'read' | 'created_at'
>

const LIMIT = 30

async function loadNotifications(
  userId: string,
  signal: AbortSignal,
): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, message, read, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(LIMIT)
    .abortSignal(signal)
  if (error) throw new Error(error.message || 'Couldn’t load notifications.')
  return data
}

/**
 * Loads them, and live-updates: Realtime pushes each new one (onNew is told,
 * for a toast or a desktop alert), with a slow poll in case it drops.
 */
export function useNotifications(
  userId: string,
  onNew?: (notification: AppNotification) => void,
) {
  const client = useQueryClient()
  const key = queryKeys.notifications.mine(userId)
  const onNewRef = useRef(onNew)
  useEffect(() => {
    onNewRef.current = onNew
  })

  useEffect(() => {
    const mine = queryKeys.notifications.mine(userId)
    const channel = supabase
      .channel(`notifications-${userId}-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as Partial<AppNotification>
          if (typeof row.id === 'string' && typeof row.message === 'string') {
            onNewRef.current?.({
              id: row.id,
              message: row.message,
              read: row.read ?? false,
              created_at: row.created_at ?? new Date().toISOString(),
            })
          }
          void client.invalidateQueries({ queryKey: mine })
        },
      )
      .subscribe((status) => {
        // Anything that arrived while the connection was opening.
        if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
          void client.invalidateQueries({ queryKey: mine })
        }
      })
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [client, userId])

  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => loadNotifications(userId, signal),
    refetchInterval: 2 * 60_000,
    refetchIntervalInBackground: true,
    staleTime: 30_000,
  })
}

export function useMarkNotificationsRead(userId: string) {
  const client = useQueryClient()
  const key = queryKeys.notifications.mine(userId)
  return useMutation({
    mutationFn: async (ids: readonly string[] | null) => {
      const { error } = await supabase.rpc('mark_notifications_read', {
        p_ids: ids ? [...ids] : undefined,
      })
      if (error) throw new Error(error.message || 'Couldn’t update.')
    },
    // The badge clears straight away.
    onMutate: (ids) => {
      client.setQueryData<AppNotification[]>(key, (old) =>
        old?.map((row) =>
          ids === null || ids.includes(row.id) ? { ...row, read: true } : row,
        ),
      )
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  })
}
