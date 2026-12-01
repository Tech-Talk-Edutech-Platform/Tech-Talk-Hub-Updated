import { supabase } from '../supabase'
import {
  liveKitConfig,
  LiveKitConfigError,
  roomHasPeople,
} from './classroomAccess'

/**
 * Closes classrooms that still say "live" long after the class: the tutor
 * left without pressing End class, so the dashboards kept showing it live.
 *
 * A class is closed once it is 30 minutes past its end and LiveKit says
 * nobody is in the room. If LiveKit can't be asked (keys missing or
 * rejected), it waits until 3 hours past the end instead. Someone still in
 * the room keeps it open, up to 6 hours past the end.
 *
 * Closed classes get end_reason 'auto-closed'. That never decides a trial's
 * outcome: only the tutor's End class report does.
 */

const GRACE_MS = 30 * 60_000
const NO_LIVEKIT_MS = 3 * 3_600_000
const HARD_LIMIT_MS = 6 * 3_600_000

type LiveSession = {
  id: string
  room_code: string
  scheduled_at: string | null
  started_at: string | null
  duration_minutes: number
}

type RoomState = 'empty' | 'occupied' | 'unknown'

export async function closeAbandonedClassrooms(): Promise<{
  checked: number
  closed: number
}> {
  const { data, error } = await supabase
    .from('classroom_sessions')
    .select('id, room_code, scheduled_at, started_at, duration_minutes')
    .eq('status', 'live')
    .limit(50)
  if (error) throw new Error(`Couldn’t load live classes: ${error.message}`)
  const sessions = (data ?? []) as LiveSession[]
  const now = Date.now()

  let service: ReturnType<typeof liveKitConfig>['service'] | null = null
  try {
    service = liveKitConfig().service
  } catch (configError) {
    if (!(configError instanceof LiveKitConfigError)) throw configError
  }

  async function roomState(roomCode: string): Promise<RoomState> {
    if (!service) return 'unknown'
    try {
      const rooms = await service.listRooms([roomCode])
      if (!rooms.some((room) => room.name === roomCode)) return 'empty'
      return (await roomHasPeople(service, roomCode)) ? 'occupied' : 'empty'
    } catch {
      return 'unknown'
    }
  }

  let closed = 0
  for (const session of sessions) {
    const startMs = Math.max(
      session.scheduled_at ? Date.parse(session.scheduled_at) : 0,
      session.started_at ? Date.parse(session.started_at) : 0,
    )
    if (!startMs) continue
    const endMs = startMs + session.duration_minutes * 60_000
    const overdue = now - endMs
    if (overdue < GRACE_MS) continue

    // A handful of stale rooms at most; checked one by one to keep
    // LiveKit calls gentle.
    // oxlint-disable-next-line eslint/no-await-in-loop -- see above
    const state = await roomState(session.room_code)
    const close =
      overdue >= HARD_LIMIT_MS ||
      state === 'empty' ||
      (state === 'unknown' && overdue >= NO_LIVEKIT_MS)
    if (!close) continue

    // oxlint-disable-next-line eslint/no-await-in-loop -- see above
    const { error: updateError, count } = await supabase
      .from('classroom_sessions')
      .update(
        {
          status: session.started_at ? 'completed' : 'not_completed',
          ended_at: new Date(Math.min(now, endMs)).toISOString(),
          end_reason: 'auto-closed',
          end_details:
            'Closed automatically: the class was still open after its end time and nobody was in the room. The tutor didn’t press End class, so no report was saved.',
          updated_at: new Date().toISOString(),
        },
        { count: 'exact' },
      )
      .eq('id', session.id)
      .eq('status', 'live')
    if (updateError) {
      console.error(
        `Couldn’t close class ${session.room_code}:`,
        updateError.message,
      )
      continue
    }
    closed += count ?? 0
    if (service && state === 'empty') {
      // oxlint-disable-next-line eslint/no-await-in-loop -- see above
      await service.deleteRoom(session.room_code).catch(() => undefined)
    }
  }
  return { checked: sessions.length, closed }
}
