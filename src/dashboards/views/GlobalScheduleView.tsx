import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import type { EventApi, EventClickArg } from '@fullcalendar/core'
import type { DateClickArg } from '@fullcalendar/interaction'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../supabase'
import { queryKeys } from '../../lib/queryClient'
import { useNow } from '../../hooks/useNow'
import type { Tables, TablesUpdate } from '../../types/database'
import { USER_COLUMNS, type ListedUser } from '../../lib/userColumns'
import { Modal } from '../../components/ui/Modal'
import {
  AddClassToGoogle,
  CalendarSyncCard,
} from '../../features/calendarSync/CalendarSyncCard'
import { InsightsError, InsightsStale } from '../insights/InsightsError'
import {
  ArrowLeft,
  CalendarDays,
  Clock3,
  Video,
  CheckCircle2,
  XCircle,
  Play,
  Square,
  FileText,
  Link2,
  RefreshCw,
  UserRoundCheck,
  UserPlus,
  AlertTriangle,
  ExternalLink,
  Trash2,
  CircleSlash,
} from 'lucide-react'
import { toast, Toaster } from 'react-hot-toast'
import '../../../src/fullcalendar.css'
import type { ReactNode, RefObject } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { isAdminRole } from '../../types/roles'
import { sendWaitingInvites } from '../../lib/sendWaitingInvites'
import { TrialBookingDetails } from './shared/TrialBookingDetails'
import { TrialQueueTutorPicker } from './shared/TrialQueueTutorPicker'
import { requestedTimeLabel } from './shared/trialQueueTimes'
import {
  useSetAvailable,
  useUnavailablePeriods,
} from '../../features/availability/api'
import { TutorStatusControl } from '../../features/availability/TutorStatusControl'
import {
  currentPeriod,
  periodCovering,
  untilText,
  type UnavailablePeriod,
} from '../../features/availability/tutorStatus'
import { browserTimeZone } from '../../lib/timeZones'
import { AvailabilitySeriesModal } from '../../features/availability/AvailabilitySeriesModal'
import { ClassRecordsPanel } from '../../features/classRecords/ClassRecordsPanel'
import { useClassRecords } from '../../features/classRecords/api'

type AppUser = ListedUser
type Lead = Tables<'leads'>
type CalendarEvent = Tables<'calendar_events'>
type Attendance = Tables<'event_attendance'>
type BookingRequest = Tables<'class_booking_requests'>
type ClassResource = Tables<'class_resources'>
type SessionStatus = 'ongoing' | 'completed'
type ResourceType = 'material' | 'recording'

interface ScheduleSnapshot {
  authUser: User
  profile: AppUser
  users: AppUser[]
  leads: Lead[]
  calendarEvents: CalendarEvent[]
  attendance: Attendance[]
  bookingRequests: BookingRequest[]
  resources: ClassResource[]
}

const STORAGE_BUCKET = 'class-resources'
const BREAK_MINUTES = 15

const NO_USERS: AppUser[] = []
const NO_LEADS: Lead[] = []
const NO_EVENTS: CalendarEvent[] = []
const NO_ATTENDANCE: Attendance[] = []
const NO_REQUESTS: BookingRequest[] = []
const NO_RESOURCES: ClassResource[] = []
const NO_PERIODS: UnavailablePeriod[] = []
/** How far ahead "until I turn it back on" is shaded on the calendar. */
const OPEN_ENDED_DAYS = 120

const displayName = (u: AppUser | null | undefined): string => {
  if (!u) return 'Unknown user'
  return u.full_name || u.email || 'Unnamed user'
}
const prettyDate = (value: string | null | undefined): string =>
  value
    ? new Date(value).toLocaleString([], {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Not set'
const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message
  if (
    typeof error === 'object' &&
    error !== null &&
    'details' in error &&
    typeof error.details === 'string'
  )
    return error.details
  return 'Something went wrong. Please try again.'
}
const clockTime = (at: Date) =>
  at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** "Tue 9 Dec, 15:00–16:00" for the move dialog. */
function moveRange(start: Date, end: Date) {
  const day = start.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  return `${day}, ${clockTime(start)}–${clockTime(end)}`
}

const isFreeSlot = (event: CalendarEvent | null | undefined): boolean =>
  event?.title === 'Free Slot' &&
  !event?.class_id &&
  event?.booking_status !== 'cancelled'
const isAdmin = isAdminRole
/** Deleted slots that old trial bookings still point at are kept, cancelled. */
const isArchived = (event: CalendarEvent) =>
  event.booking_status === 'cancelled'
/** Trials run in our own classroom; their link is a site path, not Google Meet. */
const isClassroomLink = (link: string | null | undefined) =>
  Boolean(link?.startsWith('/classroom/'))

const ID_CHUNK = 100

/** Runs an `.in('id', …)` style query in chunks so long id lists fit in the URL. */
async function inChunks<T>(
  ids: string[],
  fetchChunk: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    chunks.push(ids.slice(i, i + ID_CHUNK))
  }
  const results = await Promise.all(chunks.map(fetchChunk))
  return results.flat()
}

const unique = (values: (string | null | undefined)[]): string[] => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
]

type EventWithAttendance = CalendarEvent & { event_attendance: Attendance[] }

function splitAttendance(rows: EventWithAttendance[]) {
  const calendarEvents: CalendarEvent[] = []
  const attendance: Attendance[] = []
  for (const { event_attendance: rowAttendance, ...event } of rows) {
    calendarEvents.push(event)
    attendance.push(...rowAttendance)
  }
  return { calendarEvents, attendance }
}

/**
 * Students see some of their tutor's open slots, not the whole diary: the
 * next two weeks, nothing too soon to prepare for, a few a day.
 */
const STUDENT_SLOT_DAYS = 14
const STUDENT_SLOT_LEAD_HOURS = 12
const STUDENT_SLOTS_PER_DAY = 3

/** The earliest few open slots of each day; `slots` is sorted by start. */
function someSlots<T extends { start_time: string }>(slots: T[]): T[] {
  const perDay = new Map<string, number>()
  return slots.filter((slot) => {
    const day = new Date(slot.start_time).toDateString()
    const count = perDay.get(day) ?? 0
    perDay.set(day, count + 1)
    return count < STUDENT_SLOTS_PER_DAY
  })
}

/**
 * The events a tutor or student is part of: a tutor's own slots and classes;
 * a student's classes plus their own tutor's open slots to request.
 */
async function loadOwnEvents(profile: AppUser) {
  if (profile.role === 'tutor') {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*, event_attendance(*)')
      .eq('tutor_id', profile.id)
      .order('start_time', { ascending: true })
    if (error) throw error
    return splitAttendance(data)
  }

  const { data: myRows, error: myRowsError } = await supabase
    .from('event_attendance')
    .select('event_id')
    .eq('student_id', profile.id)
  if (myRowsError) throw myRowsError

  const attended = await inChunks(
    unique(myRows.map((row) => row.event_id)),
    async (chunk) => {
      const { data, error } = await supabase
        .from('calendar_events')
        .select('*, event_attendance(*)')
        .in('id', chunk)
      if (error) throw error
      return data
    },
  )

  let openSlots: EventWithAttendance[] = []
  if (profile.assigned_tutor_id) {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*, event_attendance(*)')
      .eq('tutor_id', profile.assigned_tutor_id)
      .eq('title', 'Free Slot')
      .gte(
        'start_time',
        new Date(
          Date.now() + STUDENT_SLOT_LEAD_HOURS * 3_600_000,
        ).toISOString(),
      )
      .lt(
        'start_time',
        new Date(Date.now() + STUDENT_SLOT_DAYS * 86_400_000).toISOString(),
      )
      .order('start_time', { ascending: true })
    if (error) throw error
    openSlots = someSlots(data)
  }

  const byId = new Map<string, EventWithAttendance>()
  for (const row of [...attended, ...openSlots]) byId.set(row.id, row)
  const rows = [...byId.values()].toSorted(
    (a, b) =>
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
  )
  return splitAttendance(rows)
}

/** Older databases may lack the optional booking and resources tables. */
const isMissingTable = (error: unknown, table: string) =>
  new RegExp(`${table}|does not exist`, 'i').test(getErrorMessage(error))

async function loadUsers(admin: boolean, ids: string[]): Promise<AppUser[]> {
  if (admin) {
    const { data, error } = await supabase.from('users').select(USER_COLUMNS)
    if (error) throw error
    return data
  }
  return inChunks(ids, async (chunk) => {
    const { data, error } = await supabase
      .from('users')
      .select(USER_COLUMNS)
      .in('id', chunk)
    if (error) throw error
    return data
  })
}

async function loadResources(
  admin: boolean,
  eventIds: string[],
): Promise<ClassResource[]> {
  try {
    if (admin) {
      const { data, error } = await supabase
        .from('class_resources')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    }
    return await inChunks(eventIds, async (chunk) => {
      const { data, error } = await supabase
        .from('class_resources')
        .select('*')
        .in('event_id', chunk)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    })
  } catch (error) {
    if (isMissingTable(error, 'class_resources')) return []
    throw error
  }
}

/**
 * Loads what the schedule shows; `null` when nobody is signed in. Admins get
 * every tutor's calendar; tutors and students only get their own.
 */
async function loadSchedule(
  leadId?: string | null,
): Promise<ScheduleSnapshot | null> {
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError) throw authError
    if (!authData?.user) {
      toast.error('Please sign in to view the schedule.')
      return null
    }
    const { data: myProfile, error: profileError } = await supabase
      .from('users')
      .select(USER_COLUMNS)
      .eq('id', authData.user.id)
      .maybeSingle()
    if (profileError) throw profileError
    if (!myProfile)
      throw new Error('Your user profile was not found in the users table.')

    const admin = isAdminRole(myProfile.role)

    let calendarEvents: CalendarEvent[]
    let attendance: Attendance[]
    if (admin) {
      const [eventsRes, attendanceRes] = await Promise.all([
        supabase
          .from('calendar_events')
          .select('*')
          .order('start_time', { ascending: true }),
        supabase.from('event_attendance').select('*'),
      ])
      if (eventsRes.error) throw eventsRes.error
      if (attendanceRes.error) throw attendanceRes.error
      calendarEvents = eventsRes.data
      attendance = attendanceRes.data
    } else {
      const own = await loadOwnEvents(myProfile)
      calendarEvents = own.calendarEvents
      attendance = own.attendance
    }

    let requestsQuery = supabase
      .from('class_booking_requests')
      .select('*')
      .order('created_at', { ascending: false })
    if (!admin) {
      requestsQuery =
        myProfile.role === 'tutor'
          ? requestsQuery.eq('tutor_id', myProfile.id)
          : requestsQuery.eq('student_id', myProfile.id)
    }
    const requestsRes = await requestsQuery
    if (
      requestsRes.error &&
      !isMissingTable(requestsRes.error, 'class_booking_requests')
    )
      throw requestsRes.error
    const bookingRequests = requestsRes.data ?? []

    // Admins manage everyone; others only need the people on their own events.
    const users = await loadUsers(
      admin,
      unique([
        myProfile.id,
        myProfile.assigned_tutor_id,
        ...calendarEvents.map((event) => event.tutor_id),
        ...attendance.map((row) => row.student_id),
        ...bookingRequests.flatMap((request) => [
          request.student_id,
          request.tutor_id,
        ]),
      ]),
    )

    let leads: Lead[] = []
    if (admin) {
      const leadsQuery = supabase
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false })
      if (leadId) leadsQuery.eq('id', leadId)
      const { data: leadRows, error: leadsError } = await leadsQuery
      if (leadsError) throw leadsError
      leads = leadRows
    }

    const resources = await loadResources(
      admin,
      calendarEvents.map((event) => event.id),
    )

    return {
      authUser: authData.user,
      profile: myProfile,
      users,
      leads,
      calendarEvents,
      attendance,
      bookingRequests,
      resources,
    }
  } catch (error) {
    console.error('GlobalScheduleView load error:', error)
    toast.error(`Could not load schedule: ${getErrorMessage(error)}`)
    throw error
  }
}

interface PanelProps {
  title: string
  icon: LucideIcon
  children: ReactNode
  action?: ReactNode
}

function Panel({ title, icon: Icon, children, action }: PanelProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
          {Icon ? <Icon size={16} className="text-indigo-500" /> : null}
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export default function GlobalScheduleView({
  onBack,
  leadId,
  onClearLead,
}: {
  onBack: () => void
  leadId?: string | null
  onClearLead: () => void
}) {
  const now = useNow(60_000)
  const [saving, setSaving] = useState(false)
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({})
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null)
  const [showAvailability, setShowAvailability] = useState(false)
  const [showMeetingLink, setShowMeetingLink] = useState(false)
  const [showMerge, setShowMerge] = useState(false)
  const [availabilityAt, setAvailabilityAt] = useState<Date | null>(null)
  const [showCancelled, setShowCancelled] = useState(false)
  const [cancelledInfo, setCancelledInfo] = useState<string | null>(null)
  // A slot or class dragged to a new time, waiting for "Move".
  const [pendingMove, setPendingMove] = useState<{
    event: CalendarEvent
    start: Date
    end: Date
    revert: () => void
  } | null>(null)
  const [meetingLinkDraft, setMeetingLinkDraft] = useState('')
  const [selectedStudentToMerge, setSelectedStudentToMerge] = useState('')
  const [reassignTutorId, setReassignTutorId] = useState('')
  const [responseNote, setResponseNote] = useState('')
  // Why the open session can't be deleted (null: it can), per event id, so a
  // stale answer never shows for another session.
  const [deleteCheck, setDeleteCheck] = useState<{
    eventId: string
    blocker: string | null
  } | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const scheduleQuery = useQuery({
    queryKey: [...queryKeys.schedule.global, leadId ?? null],
    queryFn: () => loadSchedule(leadId),
    // Per-user data under a fixed key: always reload on mount, never reuse it
    // after the view closes (e.g. for the next person who signs in).
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const loading = scheduleQuery.isPending
  const calendarBoxRef = useRef<HTMLDivElement>(null)
  const refreshing = scheduleQuery.isFetching && !scheduleQuery.isPending
  const snapshot = scheduleQuery.data ?? null
  const authUser = snapshot?.authUser ?? null
  const authUserId = authUser?.id ?? null
  const profile = snapshot?.profile ?? null

  const hasSchedule = snapshot !== null
  useEffect(() => {
    if (leadId && hasSchedule)
      document.getElementById('dashboard-trial-queue')?.scrollIntoView()
  }, [leadId, hasSchedule])

  const users = snapshot?.users ?? NO_USERS
  const leads = snapshot?.leads ?? NO_LEADS
  const calendarEvents = snapshot?.calendarEvents ?? NO_EVENTS
  const attendance = snapshot?.attendance ?? NO_ATTENDANCE
  const bookingRequests = snapshot?.bookingRequests ?? NO_REQUESTS
  const resources = snapshot?.resources ?? NO_RESOURCES
  const reload = async () => {
    await scheduleQuery.refetch()
  }

  const role = profile?.role ?? null
  const admin = isAdmin(role)
  const tutor = role === 'tutor'
  const student = role === 'student'
  // Times tutors said they can't teach: everyone's for admins, their own for
  // a tutor. Open slots inside them are paused.
  const periodsQuery = useUnavailablePeriods(
    admin ? 'all' : tutor ? (authUser?.id ?? null) : null,
  )
  const periods = periodsQuery.data ?? NO_PERIODS
  const tutors = useMemo(
    () => users.filter((u) => u.role === 'tutor' && u.is_active !== false),
    [users],
  )
  const students = useMemo(
    () => users.filter((u) => u.role === 'student' && u.is_active !== false),
    [users],
  )
  const attendanceByEvent = useMemo(() => {
    const map: Record<string, Attendance[] | undefined> = {}
    attendance.forEach((row) => {
      if (row.event_id) (map[row.event_id] ||= []).push(row)
    })
    return map
  }, [attendance])
  const usersById = useMemo(() => {
    const map = new Map<string, AppUser>()
    for (const u of users) map.set(u.id, u)
    return map
  }, [users])
  const findUser = useCallback(
    (id: string | null | undefined) => (id ? usersById.get(id) : undefined),
    [usersById],
  )

  // Class recordings/materials are stored in a PRIVATE bucket. Generate short-lived
  // signed URLs only for resources the current user is allowed to read.
  useEffect(() => {
    let cancelled = false
    const paths = new Set<string>()
    resources.forEach((r) => {
      if (r.file_url && !/^https?:\/\//i.test(r.file_url)) paths.add(r.file_url)
    })
    calendarEvents.forEach((e) => {
      if (e.class_material_url && !/^https?:\/\//i.test(e.class_material_url))
        paths.add(e.class_material_url)
      if (e.recording_url && !/^https?:\/\//i.test(e.recording_url))
        paths.add(e.recording_url)
    })
    if (!paths.size)
      return () => {
        cancelled = true
      }
    const signUrls = async () => {
      const next: Record<string, string> = {}
      await Promise.all(
        [...paths].map(async (path) => {
          const { data, error } = await supabase.storage
            .from(STORAGE_BUCKET)
            .createSignedUrl(path, 3600)
          if (!error && data?.signedUrl) next[path] = data.signedUrl
        }),
      )
      if (!cancelled) setSignedUrls((old) => ({ ...old, ...next }))
    }
    void signUrls()
    return () => {
      cancelled = true
    }
  }, [resources, calendarEvents])

  const resourceHref = (path: string | null) => {
    if (!path) return ''
    if (/^https?:\/\//i.test(path)) return path
    return signedUrls[path] || '#'
  }

  const canSeeEvent = useCallback(
    (event: CalendarEvent) => {
      if (admin) return true
      if (event.tutor_id === authUser?.id) return true
      if (
        attendanceByEvent[event.id]?.some((a) => a.student_id === authUser?.id)
      )
        return true
      if (
        student &&
        isFreeSlot(event) &&
        new Date(event.start_time).getTime() > now
      )
        return true
      if (
        bookingRequests.some(
          (r) =>
            r.calendar_event_id === event.id &&
            (r.student_id === authUser?.id || r.tutor_id === authUser?.id),
        )
      )
        return true
      return false
    },
    [admin, authUser?.id, attendanceByEvent, bookingRequests, student, now],
  )

  const visibleEvents = useMemo(
    () => calendarEvents.filter((e) => !isArchived(e) && canSeeEvent(e)),
    [calendarEvents, canSeeEvent],
  )
  // "Show cancelled classes": cancelled trials and classes from the class
  // records (a cancelled trial's slot goes back to being open, so the
  // calendar itself no longer has it).
  // ±120 days around today; the day (not the minute) keeps the query key stable.
  const today = Math.floor(now / 86_400_000) * 86_400_000
  const cancelledRange = useMemo(
    () =>
      [
        new Date(today - 120 * 86_400_000),
        new Date(today + 121 * 86_400_000),
      ] as const,
    [today],
  )
  const cancelledQuery = useClassRecords(
    cancelledRange[0],
    cancelledRange[1],
    showCancelled && (admin || tutor),
  )
  const cancelledRecords = useMemo(
    () =>
      showCancelled
        ? (cancelledQuery.data ?? []).filter((r) => r.status === 'cancelled')
        : [],
    [showCancelled, cancelledQuery.data],
  )
  const fullCalendarEvents = useMemo(
    () => [
      ...visibleEvents.map((event) => {
        const tutorName = displayName(findUser(event.tutor_id))
        const attendees = attendanceByEvent[event.id] || []
        const isFree = isFreeSlot(event)
        const paused =
          isFree &&
          event.tutor_id !== null &&
          periodCovering(
            periods,
            event.tutor_id,
            new Date(event.start_time).getTime(),
            new Date(event.end_time).getTime(),
          ) !== null
        const title = paused
          ? `Paused (unavailable) · ${tutorName}`
          : isFree
            ? `Available · ${tutorName}`
            : event.title || event.class_type || 'Class'
        let color = '#4f46e5'
        if (paused) color = '#94a3b8'
        else if (isFree) color = '#0d9488'
        else if (event.booking_status === 'pending') color = '#d97706'
        else if (event.session_status === 'completed') color = '#64748b'
        else if (event.class_type === 'trial') color = '#db2777'
        // Drag to move: admins move any class or slot that hasn't started;
        // tutors move their own open slots. Open slots can also be resized.
        const movable =
          new Date(event.start_time).getTime() > now &&
          event.booking_status !== 'cancelled' &&
          (event.session_status ?? 'scheduled') === 'scheduled' &&
          (admin || (tutor && isFree && event.tutor_id === authUserId))
        return {
          id: event.id,
          title,
          start: event.start_time,
          end: event.end_time,
          backgroundColor: color,
          borderColor: color,
          startEditable: movable,
          durationEditable: movable && isFree,
          extendedProps: {
            tutorName,
            tutorId: event.tutor_id,
            attendeeCount: attendees.length,
          },
        }
      }),
      // Unavailable time, shaded behind everything else.
      ...periods.map((period) => {
        const who = admin ? ` · ${displayName(findUser(period.tutorId))}` : ''
        return {
          id: `unavailable-${period.id}`,
          title: `Unavailable${who}${period.note ? ` · ${period.note}` : ''}`,
          start: period.startsAt,
          end:
            period.endsAt ??
            new Date(now + OPEN_ENDED_DAYS * 86_400_000).toISOString(),
          display: 'background',
          backgroundColor: '#94a3b8',
          extendedProps: { tutorId: period.tutorId },
        }
      }),
      ...cancelledRecords.map((record) => {
        const who = record.student_name ?? record.title ?? 'Class'
        const kind = record.class_type === 'trial' ? 'Trial' : 'Class'
        const tutorText = record.tutor_name ? ` (${record.tutor_name})` : ''
        const cancelledOn = record.cancelled_at
          ? ` on ${prettyDate(record.cancelled_at)}`
          : ''
        const reason = record.cancel_reason
          ? ` Reason: ${record.cancel_reason}`
          : ''
        return {
          id: `cancelled-${record.record_key}`,
          title: `Cancelled · ${who}${admin && record.tutor_name ? ` · ${record.tutor_name}` : ''}`,
          start: record.start_time,
          end: record.end_time,
          backgroundColor: '#f1f5f9',
          borderColor: '#94a3b8',
          textColor: '#64748b',
          classNames: ['line-through', 'opacity-80'],
          extendedProps: {
            cancelledText: `${kind} with ${who}${tutorText} on ${prettyDate(record.start_time)} was cancelled${cancelledOn}.${reason}`,
          },
        }
      }),
    ],
    [
      visibleEvents,
      findUser,
      attendanceByEvent,
      periods,
      admin,
      tutor,
      authUserId,
      now,
      cancelledRecords,
    ],
  )

  const unassignedLeads = useMemo(
    () => leads.filter((lead) => !lead.assigned_tutor_id),
    [leads],
  )
  const pendingRequests = useMemo(
    () =>
      bookingRequests.filter(
        (r) => r.status === 'pending' && (admin || r.tutor_id === authUser?.id),
      ),
    [bookingRequests, admin, authUser?.id],
  )
  const myUpcoming = useMemo(
    () =>
      calendarEvents.filter(
        (e) =>
          e.tutor_id === authUser?.id &&
          new Date(e.start_time).getTime() >= now &&
          e.booking_status !== 'cancelled',
      ),
    [calendarEvents, authUser?.id, now],
  )
  const myBookedCount = useMemo(
    () => myUpcoming.filter((e) => !isFreeSlot(e)).length,
    [myUpcoming],
  )
  const myFreeCount = useMemo(
    () => myUpcoming.filter(isFreeSlot).length,
    [myUpcoming],
  )

  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setSaving(true)
    try {
      await fn()
      toast.success(successMessage)
      await reload()
    } catch (error) {
      console.error(error)
      toast.error(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const selectedEventId = selectedEvent?.id ?? null
  const canManageSelected =
    selectedEvent !== null &&
    (admin || (tutor && selectedEvent.tutor_id === authUser?.id))

  // Ask the database whether the open session can be deleted, so the button
  // explains itself instead of failing after a click.
  useEffect(() => {
    if (!selectedEventId || !canManageSelected) return undefined
    let cancelled = false
    void supabase
      .rpc('calendar_event_delete_blocker', { p_event_id: selectedEventId })
      .then(({ data, error }) => {
        if (cancelled) return
        setDeleteCheck({
          eventId: selectedEventId,
          blocker: error
            ? `Couldn’t check this session: ${error.message}`
            : (data ?? null),
        })
      })
    return () => {
      cancelled = true
    }
  }, [selectedEventId, canManageSelected])

  const deleteBlocker =
    deleteCheck && deleteCheck.eventId === selectedEventId
      ? deleteCheck.blocker
      : undefined

  const deleteEvent = (event: CalendarEvent) =>
    runAction(async () => {
      const { error } = await supabase.rpc('delete_calendar_event', {
        p_event_id: event.id,
      })
      if (error) throw error
      setConfirmDeleteId(null)
      setSelectedEvent(null)
    }, 'Session deleted from the calendar.')

  const openAvailability = (at: Date | null) => {
    setAvailabilityAt(at)
    setShowAvailability(true)
  }

  const deleteSeries = (event: CalendarEvent) =>
    runAction(async () => {
      if (!event.availability_series_id) return
      const { data, error } = await supabase.rpc(
        'delete_tutor_availability_series',
        {
          p_series_id: event.availability_series_id,
          p_from: event.start_time,
        },
      )
      if (error) throw error
      setSelectedEvent(null)
      if (!data)
        throw new Error('No open slots were left to remove in this series.')
    }, 'This and the later open slots in the series were removed. Booked ones stay.')

  const requestBooking = (event: CalendarEvent) =>
    runAction(async () => {
      if (!student || !authUser)
        throw new Error(
          'Only subscribed students can request a class from this calendar.',
        )
      if (!event.tutor_id)
        throw new Error('This slot does not have an assigned tutor.')
      if (
        bookingRequests.some(
          (r) =>
            r.student_id === authUser.id &&
            r.calendar_event_id === event.id &&
            ['pending', 'accepted'].includes(r.status),
        )
      ) {
        throw new Error(
          'You already have a pending or accepted request for this slot.',
        )
      }
      const { error } = await supabase.from('class_booking_requests').insert({
        student_id: authUser.id,
        tutor_id: event.tutor_id,
        requested_start: event.start_time,
        requested_end: event.end_time,
        calendar_event_id: event.id,
        status: 'pending',
      })
      if (error) throw error
      setSelectedEvent(null)
    }, 'Booking request sent to the tutor.')

  const respondToRequest = (
    request: BookingRequest,
    decision: 'accept' | 'reject',
  ) =>
    runAction(
      async () => {
        const { error } = await supabase.rpc(
          'respond_to_class_booking_request',
          {
            p_request_id: request.id,
            p_decision: decision,
            p_response: responseNote.trim() || undefined,
          },
        )
        if (error) throw error
        setResponseNote('')
        setSelectedEvent(null)
      },
      decision === 'accept'
        ? 'Booking accepted and calendar updated.'
        : 'Booking rejected. Admins have been notified.',
    )

  const assignTrial = (lead: Lead) =>
    runAction(async () => {
      const { error } = await supabase.rpc('assign_dashboard_trial', {
        p_lead: lead.id,
      })
      if (error) throw error
      // The booking gets its classroom; email the family the link.
      sendWaitingInvites()
    }, 'Trial assigned to the earliest available tutor slot.')

  const reassignTutor = () =>
    runAction(async () => {
      if (!selectedEvent || !reassignTutorId)
        throw new Error('Select a tutor first.')
      if (
        selectedEvent.session_status === 'ongoing' ||
        selectedEvent.session_status === 'completed'
      )
        throw new Error('A started or completed class cannot be reassigned.')
      const start = new Date(selectedEvent.start_time)
      const end = new Date(selectedEvent.end_time)
      const { data: conflicts, error: conflictError } = await supabase
        .from('calendar_events')
        .select('id,start_time,end_time,title,booking_status')
        .eq('tutor_id', reassignTutorId)
        .neq('id', selectedEvent.id)
        .neq('booking_status', 'cancelled')
        .lt(
          'start_time',
          new Date(end.getTime() + BREAK_MINUTES * 60000).toISOString(),
        )
        .gt(
          'end_time',
          new Date(start.getTime() - BREAK_MINUTES * 60000).toISOString(),
        )
      if (conflictError) throw conflictError
      if (conflicts?.length)
        throw new Error(
          'That tutor has a class or availability slot within the required 15-minute break window.',
        )
      const { error } = await supabase
        .from('calendar_events')
        .update({ tutor_id: reassignTutorId })
        .eq('id', selectedEvent.id)
      if (error) throw error
      if (selectedEvent.class_id) {
        const { error: classError } = await supabase
          .from('classes')
          .update({ tutor_id: reassignTutorId })
          .eq('id', selectedEvent.class_id)
        if (classError) throw classError
      }
      setSelectedEvent(null)
    }, 'Tutor reassigned.')

  const mergeStudent = () =>
    runAction(async () => {
      if (!selectedEvent || !selectedStudentToMerge)
        throw new Error('Select a student to merge into this class.')
      if (!admin) throw new Error('Only admins can merge students.')
      if (selectedEvent.merged_class)
        throw new Error('This class has already been merged.')
      const existing = attendanceByEvent[selectedEvent.id] || []
      if (existing.length >= 2)
        throw new Error('A class can have no more than two students.')
      if (existing.some((a) => a.student_id === selectedStudentToMerge))
        throw new Error('That student is already in this class.')
      const { error: attendanceError } = await supabase
        .from('event_attendance')
        .insert({
          event_id: selectedEvent.id,
          student_id: selectedStudentToMerge,
        })
      if (attendanceError) throw attendanceError
      const { error: eventError } = await supabase
        .from('calendar_events')
        .update({
          merged_class: true,
          title: `${selectedEvent.title || 'Class'} (2 students)`,
        })
        .eq('id', selectedEvent.id)
        .eq('merged_class', false)
      if (eventError) throw eventError
      setShowMerge(false)
      setSelectedStudentToMerge('')
      setSelectedEvent(null)
    }, 'Student added to the class.')

  const setSessionStatus = (event: CalendarEvent, status: SessionStatus) =>
    runAction(
      async () => {
        if (status === 'ongoing' && event.session_status === 'completed')
          throw new Error('Completed classes cannot be restarted.')
        const timestamp = new Date().toISOString()
        const update: TablesUpdate<'calendar_events'> & {
          session_status: SessionStatus
        } = { session_status: status }
        if (status === 'ongoing') update.started_at = timestamp
        if (status === 'completed') update.ended_at = timestamp
        const { error } = await supabase
          .from('calendar_events')
          .update(update)
          .eq('id', event.id)
        if (error) throw error
        if (event.class_id) {
          const classUpdate: TablesUpdate<'classes'> = { status }
          if (status === 'ongoing') classUpdate.started_at = update.started_at
          if (status === 'completed') classUpdate.ended_at = update.ended_at
          const { error: classError } = await supabase
            .from('classes')
            .update(classUpdate)
            .eq('id', event.class_id)
          if (classError) throw classError
        }
        setSelectedEvent({ ...event, ...update })
      },
      status === 'ongoing' ? 'Class started.' : 'Class marked completed.',
    )

  const savePermanentMeetLink = () =>
    runAction(async () => {
      if (!admin)
        throw new Error(
          'Only admins can update permanent student meeting links.',
        )
      const url = meetingLinkDraft.trim()
      if (url && !/^https:\/\//i.test(url))
        throw new Error('Enter a complete HTTPS meeting URL.')
      if (!selectedEvent) throw new Error('Select a class first.')
      const studentId = attendanceByEvent[selectedEvent.id]?.[0]?.student_id
      if (!studentId)
        throw new Error(
          'This event is not linked to a student account. Add the student account to attendance first.',
        )
      const { error } = await supabase
        .from('users')
        .update({
          personal_meet_link: url || null,
          meeting_provider: 'google_meet',
        })
        .eq('id', studentId)
      if (error) throw error
      if (url) {
        const { error: eventError } = await supabase
          .from('calendar_events')
          .update({ meet_link: url })
          .eq('id', selectedEvent.id)
        if (eventError) throw eventError
      }
      setShowMeetingLink(false)
      setSelectedEvent(null)
    }, 'Permanent meeting link saved.')

  const uploadResource = async (
    event: CalendarEvent,
    file: File | undefined,
    resourceType: ResourceType,
  ) => {
    if (!file || !authUser) return
    setSaving(true)
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const path = `${event.id}/${Date.now()}-${safeName}`
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, file, { upsert: false, cacheControl: '3600' })
      if (uploadError)
        throw new Error(
          `Upload failed. Confirm the '${STORAGE_BUCKET}' storage bucket exists and its policies allow this upload. ${uploadError.message}`,
        )
      // Store the object path, not a public URL. The bucket stays private.
      const fileUrl = path
      const { error: resourceError } = await supabase
        .from('class_resources')
        .insert({
          event_id: event.id,
          uploaded_by: authUser.id,
          resource_type: resourceType,
          title: file.name,
          file_url: fileUrl,
        })
      if (resourceError) throw resourceError
      const eventPatch =
        resourceType === 'recording'
          ? { recording_url: fileUrl }
          : { class_material_url: fileUrl }
      const { error: eventError } = await supabase
        .from('calendar_events')
        .update(eventPatch)
        .eq('id', event.id)
      if (eventError) throw eventError
      if (event.class_id) {
        const { error: classError } = await supabase
          .from('classes')
          .update(eventPatch)
          .eq('id', event.class_id)
        if (classError) throw classError
      }
      toast.success(
        resourceType === 'recording'
          ? 'Recording uploaded.'
          : 'Class material uploaded.',
      )
      await reload()
      setSelectedEvent((old) => (old ? { ...old, ...eventPatch } : old))
    } catch (error) {
      console.error(error)
      toast.error(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const handleEventClick = (info: EventClickArg) => {
    const cancelledText: unknown = info.event.extendedProps.cancelledText
    if (typeof cancelledText === 'string') {
      setCancelledInfo(cancelledText)
      return
    }
    const event = calendarEvents.find((e) => e.id === info.event.id)
    if (!event) return
    setSelectedEvent(event)
    setReassignTutorId(event.tutor_id || '')
    setMeetingLinkDraft(event.meet_link || '')
  }

  // Dropped or resized on the calendar: ask before saving.
  const handleEventMove = (info: { event: EventApi; revert: () => void }) => {
    const event = calendarEvents.find((e) => e.id === info.event.id)
    const { start, end } = info.event
    if (!event || !start || !end) {
      info.revert()
      return
    }
    setPendingMove({ event, start, end, revert: info.revert })
  }

  const cancelMove = () => {
    pendingMove?.revert()
    setPendingMove(null)
  }

  const confirmMove = async () => {
    if (!pendingMove) return
    const { event, start, end, revert } = pendingMove
    setPendingMove(null)
    setSaving(true)
    try {
      if (start.getTime() <= Date.now())
        throw new Error('Pick a time in the future.')
      if (event.tutor_id) {
        // The same 15-minute break rule as reassigning a tutor.
        const { data: conflicts, error: conflictError } = await supabase
          .from('calendar_events')
          .select('id')
          .eq('tutor_id', event.tutor_id)
          .neq('id', event.id)
          .neq('booking_status', 'cancelled')
          .lt(
            'start_time',
            new Date(end.getTime() + BREAK_MINUTES * 60000).toISOString(),
          )
          .gt(
            'end_time',
            new Date(start.getTime() - BREAK_MINUTES * 60000).toISOString(),
          )
          .limit(1)
        if (conflictError) throw conflictError
        if (conflicts.length)
          throw new Error(
            'That time clashes with another class or slot for this tutor (they need a 15-minute break between them).',
          )
      }
      const { error } = await supabase
        .from('calendar_events')
        .update({
          start_time: start.toISOString(),
          end_time: end.toISOString(),
        })
        .eq('id', event.id)
      if (error) throw error
      if (event.class_id) {
        const { error: classError } = await supabase
          .from('classes')
          .update({ scheduled_at: start.toISOString() })
          .eq('id', event.class_id)
        if (classError) throw classError
      }
      toast.success(
        isFreeSlot(event)
          ? 'Slot moved.'
          : 'Class moved. Reminders and the classroom follow the new time.',
      )
      await reload()
    } catch (error) {
      revert()
      console.error(error)
      toast.error(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  // A click on empty calendar time opens "Create available slots" there.
  const handleDateClick = (arg: DateClickArg) => {
    const at = new Date(arg.date)
    if (arg.allDay) at.setHours(16, 0, 0, 0)
    if (at.getTime() <= Date.now()) {
      toast('Pick a time in the future to add an open slot.', { icon: '🕒' })
      return
    }
    openAvailability(at)
  }

  const myRequestForEvent =
    selectedEvent &&
    bookingRequests.find(
      (r) =>
        r.calendar_event_id === selectedEvent.id &&
        r.student_id === authUser?.id &&
        ['pending', 'accepted'].includes(r.status),
    )
  const eventAttendees = selectedEvent
    ? attendanceByEvent[selectedEvent.id] || []
    : []
  const selectedRequests = selectedEvent
    ? bookingRequests.filter((r) => r.calendar_event_id === selectedEvent.id)
    : []
  const selectedResources = selectedEvent
    ? resources.filter((r) => r.event_id === selectedEvent.id)
    : []
  const selectedTutor = selectedEvent ? findUser(selectedEvent.tutor_id) : null
  const studentMeetLink = student ? profile?.personal_meet_link : null

  // The calendar toolbar is sticky; the day-name row pins just under it.
  useStickyToolbarHeight(calendarBoxRef, loading)

  if (scheduleQuery.isError && !snapshot)
    return (
      <div className="space-y-3 p-4">
        <button type="button" onClick={onBack}>
          Back to dashboard
        </button>
        <InsightsError
          title="Schedule could not be loaded"
          error={scheduleQuery.error}
          onRetry={() => void reload()}
        />
      </div>
    )

  if (loading)
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm font-semibold text-slate-500">
        <RefreshCw className="mr-2 animate-spin" size={18} /> Loading schedule…
      </div>
    )

  return (
    <div className="space-y-5 p-3 md:p-6">
      <Toaster position="top-right" />
      {scheduleQuery.isError && snapshot && (
        <InsightsStale onRetry={() => void reload()} />
      )}
      <header className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-start gap-3">
          <button
            onClick={onBack}
            className="mt-1 rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
            aria-label="Go back"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-950 dark:text-white">
              {admin ? 'Global Schedule' : 'My Schedule'}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {admin
                ? 'Every tutor’s availability, bookings, trials and live classes.'
                : tutor
                  ? 'Your availability, trials and classes. Only you and the admins see this.'
                  : 'Your classes, and your tutor’s open slots you can request.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void reload()}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />{' '}
            Refresh
          </button>
          {(tutor || admin) && (
            <button
              onClick={() => openAvailability(null)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-indigo-700"
            >
              <CalendarDays size={16} /> Add availability
            </button>
          )}
        </div>
      </header>

      {(tutor || student) && <CalendarSyncCard />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
          <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            Upcoming classes
          </p>
          <p className="mt-2 text-3xl font-black text-slate-950 dark:text-white">
            {admin
              ? calendarEvents.filter(
                  (e) =>
                    !isFreeSlot(e) &&
                    new Date(e.start_time).getTime() > now &&
                    e.booking_status !== 'cancelled',
                ).length
              : tutor
                ? myBookedCount
                : calendarEvents.filter(
                    (e) =>
                      (attendanceByEvent[e.id] || []).some(
                        (a) => a.student_id === authUser?.id,
                      ) && new Date(e.start_time).getTime() > now,
                  ).length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
          <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            {admin
              ? 'Tutor availability'
              : tutor
                ? 'My open slots'
                : 'Your tutor’s open slots'}
          </p>
          <p className="mt-2 text-3xl font-black text-teal-600">
            {tutor
              ? myFreeCount
              : calendarEvents.filter(
                  (e) =>
                    isFreeSlot(e) && new Date(e.start_time).getTime() > now,
                ).length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            60-minute slots · 15-minute breaks
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
          <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            Pending bookings
          </p>
          <p className="mt-2 text-3xl font-black text-amber-600">
            {pendingRequests.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
          <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            Unassigned trials
          </p>
          <p className="mt-2 text-3xl font-black text-pink-600">
            {admin ? unassignedLeads.length : '—'}
          </p>
          {admin && unassignedLeads.length > 0 && (
            <p className="mt-1 text-xs font-semibold text-pink-600">
              Prioritised in the queue below
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs md:p-5 dark:border-white/10 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white">
              <CalendarDays size={18} className="text-indigo-500" />{' '}
              {admin ? 'Calendar' : 'My calendar'}
            </h2>
            <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-500">
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-full bg-teal-600" /> Available
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-full bg-pink-600" /> Trial
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-full bg-indigo-600" /> Class
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Pending
              </span>
              {(admin || tutor) && (
                <span className="flex items-center gap-1">
                  <i className="h-2.5 w-2.5 rounded-full bg-slate-400" />{' '}
                  Unavailable
                </span>
              )}
              {(admin || tutor) && (
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={showCancelled}
                    onChange={(e) => setShowCancelled(e.target.checked)}
                    className="size-3.5 accent-indigo-600"
                  />
                  Show cancelled classes
                  {showCancelled && cancelledQuery.isFetching && ' …'}
                </label>
              )}
            </div>
          </div>
          <div
            ref={calendarBoxRef}
            className="global-schedule-calendar min-h-[620px] text-sm"
          >
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
              initialView="timeGridWeek"
              headerToolbar={{
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,timeGridDay',
              }}
              height="auto"
              stickyHeaderDates
              nowIndicator
              selectable={false}
              events={fullCalendarEvents}
              eventClick={handleEventClick}
              eventDrop={handleEventMove}
              eventResize={handleEventMove}
              eventAllow={(span) => span.start.getTime() > Date.now()}
              eventOverlap={(still, moving) =>
                still.extendedProps.tutorId !== moving?.extendedProps.tutorId
              }
              snapDuration="00:15:00"
              dateClick={admin || tutor ? handleDateClick : undefined}
              slotMinTime="07:00:00"
              slotMaxTime="21:00:00"
              allDaySlot={false}
              slotDuration="00:15:00"
              eventTimeFormat={{
                hour: '2-digit',
                minute: '2-digit',
                meridiem: 'short',
              }}
            />
          </div>
        </section>

        {(admin || tutor) && (
          <div className="min-w-0 xl:col-start-1">
            <ClassRecordsPanel showTutor={admin} />
          </div>
        )}

        <aside className="space-y-4 xl:sticky xl:top-4 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:overscroll-contain">
          {student && (
            <Panel title="Your permanent meeting link" icon={Video}>
              {studentMeetLink ? (
                <a
                  href={studentMeetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-bold break-all text-indigo-600 hover:underline"
                >
                  Join Google Meet <ExternalLink size={14} />
                </a>
              ) : (
                <p className="text-sm text-slate-500">
                  Your permanent Meet link has not been set yet. Contact Tech
                  Talk Hub admin.
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Your link is reused for your trial and future classes when
                configured by an admin.
              </p>
            </Panel>
          )}

          {pendingRequests.length > 0 && (
            <Panel title="Booking requests" icon={Clock3}>
              <div className="space-y-3">
                {pendingRequests.map((request) => (
                  <div
                    key={request.id}
                    className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/20 dark:bg-amber-500/10"
                  >
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {displayName(findUser(request.student_id))}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {prettyDate(request.requested_start)}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        disabled={saving || (!tutor && !admin)}
                        onClick={() => void respondToRequest(request, 'accept')}
                        className="flex-1 rounded-lg bg-teal-600 px-2 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 size={13} className="mr-1 inline" />{' '}
                        Accept
                      </button>
                      <button
                        disabled={saving || (!tutor && !admin)}
                        onClick={() => void respondToRequest(request, 'reject')}
                        className="flex-1 rounded-lg bg-rose-600 px-2 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                      >
                        <XCircle size={13} className="mr-1 inline" /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}

          {admin && (
            <Panel
              title={`Unassigned trial queue (${unassignedLeads.length})`}
              icon={AlertTriangle}
            >
              <p
                id="dashboard-trial-queue"
                className="mb-3 text-xs text-slate-500"
              >
                Families pick any time. Book the tutor who has an open slot, or
                any tutor who is free then. Tutors who set themselves
                unavailable can’t be booked.
              </p>
              {leadId && (
                <button
                  type="button"
                  onClick={onClearLead}
                  className="mb-2 text-sm font-semibold underline"
                >
                  Show all unassigned trials
                </button>
              )}
              {!unassignedLeads.some(
                (lead) => !leadId || lead.id === leadId,
              ) ? (
                <p className="text-sm text-slate-500">
                  {leadId
                    ? 'This trial is no longer in the unassigned queue.'
                    : 'No unassigned trial leads.'}
                </p>
              ) : (
                <div className="max-h-[360px] space-y-2 overflow-y-auto">
                  {unassignedLeads
                    .filter((lead) => !leadId || lead.id === leadId)
                    .map((lead) => (
                      <div
                        key={lead.id}
                        className="rounded-xl border border-slate-200 p-3 dark:border-white/10"
                      >
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {lead.student_name || 'Trial student'}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {lead.parent_name ||
                            lead.email ||
                            lead.phone ||
                            'No parent contact'}
                        </p>
                        {requestedTimeLabel(lead) && (
                          <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            Asked for {requestedTimeLabel(lead)}
                          </p>
                        )}
                        <button
                          disabled={
                            saving ||
                            !calendarEvents.some(
                              (e) =>
                                isFreeSlot(e) &&
                                new Date(e.start_time).getTime() > now,
                            )
                          }
                          onClick={() => void assignTrial(lead)}
                          className="mt-3 w-full rounded-lg bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <UserRoundCheck size={13} className="mr-1 inline" />{' '}
                          Auto-assign next available slot
                        </button>
                        <TrialQueueTutorPicker
                          lead={lead}
                          tutors={tutors}
                          disabled={saving}
                          run={runAction}
                        />
                      </div>
                    ))}
                </div>
              )}
            </Panel>
          )}

          {admin && tutors.length > 0 && (
            <Panel title="Tutor status" icon={CircleSlash}>
              <TutorStatusList tutors={tutors} periods={periods} now={now} />
            </Panel>
          )}

          {tutor && authUser && (
            <Panel title="Your status" icon={CircleSlash}>
              <TutorStatusControl tutorId={authUser.id} />
            </Panel>
          )}

          {tutor && (
            <Panel title="Tutor availability" icon={Clock3}>
              <div className="space-y-2 text-sm">
                <p className="flex justify-between">
                  <span className="text-slate-500">Available slots</span>
                  <strong className="text-teal-600">{myFreeCount}</strong>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-500">Booked classes</span>
                  <strong>{myBookedCount}</strong>
                </p>
                <p className="text-xs leading-5 text-slate-500">
                  Each availability slot is exactly 60 minutes. A 15-minute
                  buffer is checked before and after each slot.
                </p>
                <button
                  onClick={() => setShowAvailability(true)}
                  className="mt-2 w-full rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-extrabold text-white"
                >
                  <CalendarDays size={14} className="mr-1 inline" /> Create
                  availability
                </button>
              </div>
            </Panel>
          )}

          <Panel title="Quick guide" icon={FileText}>
            <ul className="space-y-2 text-xs leading-5 text-slate-500">
              <li>
                • Select a calendar event to see class details and actions.
              </li>
              <li>
                • Students request one of their tutor’s open slots; the tutor
                accepts or rejects.
              </li>
              {!admin && (
                <li>
                  • You only see your own classes. Admins see the full schedule.
                </li>
              )}
              {tutor && (
                <li>
                  • Can’t teach for a while? Set yourself unavailable: nobody
                  can book you then, and your open slots come back when you’re
                  available.
                </li>
              )}
              {student && !profile?.assigned_tutor_id && (
                <li className="font-semibold text-amber-600">
                  • No tutor is assigned to you yet, so there are no open slots
                  to request. Contact the Tech Talk Hub team.
                </li>
              )}
              <li>
                • Admins can reassign tutors and merge a maximum of two
                students.
              </li>
              <li>
                • Google Meet rooms must be created through Google or supplied
                as a real meeting URL; this screen does not fabricate Meet
                links.
              </li>
            </ul>
          </Panel>
        </aside>
      </div>

      {selectedEvent && (
        <Modal
          size="wide"
          closeLabel="Close schedule dialog"
          title={selectedEvent.title || 'Class details'}
          onClose={() => setSelectedEvent(null)}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                <p className="text-xs font-bold text-slate-500 uppercase">
                  Date and time
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {prettyDate(selectedEvent.start_time)}
                </p>
                <p className="text-xs text-slate-500">
                  Ends {prettyDate(selectedEvent.end_time)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                <p className="text-xs font-bold text-slate-500 uppercase">
                  Tutor
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  {displayName(selectedTutor)}
                </p>
                <p className="text-xs text-slate-500">
                  {selectedEvent.class_type || 'Class'} ·{' '}
                  {selectedEvent.session_status || 'scheduled'}
                </p>
              </div>
            </div>
            {!isFreeSlot(selectedEvent) &&
              selectedEvent.booking_status !== 'cancelled' &&
              new Date(selectedEvent.end_time).getTime() > now && (
                <div className="flex flex-wrap items-center gap-2">
                  <AddClassToGoogle
                    title={selectedEvent.title || 'Tech Talk Hub class'}
                    start={selectedEvent.start_time}
                    end={selectedEvent.end_time}
                    joinLink={selectedEvent.meet_link}
                    people={`Tutor: ${displayName(selectedTutor)}`}
                  />
                  <span className="text-xs text-slate-500">
                    Just this class. To get every class, use “Sync to my
                    calendar”.
                  </span>
                </div>
              )}
            {(tutor || admin) && selectedEvent.class_type === 'trial' && (
              <TrialBookingDetails
                eventId={selectedEvent.id}
                meetLink={selectedEvent.meet_link}
                startTime={selectedEvent.start_time}
                endTime={selectedEvent.end_time}
              />
            )}
            {eventAttendees.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-extrabold text-slate-900 dark:text-white">
                  Students
                </h4>
                <div className="space-y-2">
                  {eventAttendees.map((row) => {
                    const attendee = findUser(row.student_id)
                    return (
                      <div
                        key={row.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-white/10"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {displayName(attendee)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {attendee?.email || ''}
                          </p>
                        </div>
                        {attendee?.personal_meet_link && (
                          <a
                            className="text-xs font-bold text-indigo-600 hover:underline"
                            href={attendee.personal_meet_link}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Meet link
                          </a>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            {selectedEvent.meet_link && (
              <a
                href={selectedEvent.meet_link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-teal-700"
              >
                <Video size={16} />{' '}
                {isClassroomLink(selectedEvent.meet_link)
                  ? 'Open classroom'
                  : 'Join Google Meet'}{' '}
                <ExternalLink size={14} />
              </a>
            )}
            {student && isFreeSlot(selectedEvent) && !myRequestForEvent && (
              <button
                disabled={saving}
                onClick={() => void requestBooking(selectedEvent)}
                className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50"
              >
                Request this class slot
              </button>
            )}
            {student && myRequestForEvent && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                Your request is {myRequestForEvent.status}.
              </p>
            )}
            {(tutor || admin) && !isFreeSlot(selectedEvent) && (
              <div className="flex flex-wrap gap-2">
                {selectedEvent.session_status !== 'ongoing' &&
                  selectedEvent.session_status !== 'completed' && (
                    <button
                      disabled={saving}
                      onClick={() =>
                        void setSessionStatus(selectedEvent, 'ongoing')
                      }
                      className="rounded-xl bg-teal-600 px-3 py-2 text-sm font-extrabold text-white"
                    >
                      <Play size={14} className="mr-1 inline" /> Start class
                    </button>
                  )}
                {selectedEvent.session_status === 'ongoing' && (
                  <button
                    disabled={saving}
                    onClick={() =>
                      void setSessionStatus(selectedEvent, 'completed')
                    }
                    className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-extrabold text-white"
                  >
                    <Square size={13} className="mr-1 inline" /> End class
                  </button>
                )}
              </div>
            )}
            {(tutor || admin) && !isFreeSlot(selectedEvent) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Upload class material
                  <input
                    type="file"
                    onChange={(e) =>
                      void uploadResource(
                        selectedEvent,
                        e.target.files?.[0],
                        'material',
                      )
                    }
                    className="mt-2 block w-full text-xs"
                    disabled={saving}
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Upload class recording
                  <input
                    type="file"
                    accept="video/*,audio/*,.mp4,.webm,.mov,.mp3,.m4a"
                    onChange={(e) =>
                      void uploadResource(
                        selectedEvent,
                        e.target.files?.[0],
                        'recording',
                      )
                    }
                    className="mt-2 block w-full text-xs"
                    disabled={saving}
                  />
                </label>
              </div>
            )}
            {(selectedEvent.class_material_url ||
              selectedEvent.recording_url ||
              selectedResources.length > 0) && (
              <div>
                <h4 className="mb-2 text-sm font-extrabold text-slate-900 dark:text-white">
                  Materials and recordings
                </h4>
                <div className="space-y-2">
                  {selectedEvent.class_material_url && (
                    <a
                      href={resourceHref(selectedEvent.class_material_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-sm font-bold break-all text-indigo-600 hover:underline"
                    >
                      <FileText size={14} className="mr-1 inline" /> Open class
                      material
                    </a>
                  )}
                  {selectedEvent.recording_url && (
                    <a
                      href={resourceHref(selectedEvent.recording_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-sm font-bold break-all text-indigo-600 hover:underline"
                    >
                      <Video size={14} className="mr-1 inline" /> Watch class
                      recording
                    </a>
                  )}
                  {selectedResources.map((r) => (
                    <a
                      key={r.id}
                      href={resourceHref(r.file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-sm font-bold break-all text-indigo-600 hover:underline"
                    >
                      {r.resource_type === 'recording'
                        ? 'Recording'
                        : 'Material'}
                      : {r.title}
                    </a>
                  ))}
                </div>
              </div>
            )}
            {selectedRequests.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-extrabold text-slate-900 dark:text-white">
                  Booking history
                </h4>
                {selectedRequests.map((r) => (
                  <div
                    key={r.id}
                    className="mb-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-white/10"
                  >
                    <p className="font-bold">
                      {displayName(findUser(r.student_id))} · {r.status}
                    </p>
                    {r.tutor_response && (
                      <p className="mt-1 text-slate-500">{r.tutor_response}</p>
                    )}
                    {r.status === 'pending' && (tutor || admin) && (
                      <>
                        <textarea
                          value={responseNote}
                          onChange={(e) => setResponseNote(e.target.value)}
                          placeholder="Optional response / rejection reason"
                          className="mt-2 w-full rounded-lg border border-slate-200 p-2 text-sm dark:border-white/10 dark:bg-slate-800"
                        />
                        <div className="mt-2 flex gap-2">
                          <button
                            disabled={saving}
                            onClick={() => void respondToRequest(r, 'accept')}
                            className="rounded-lg bg-teal-600 px-3 py-2 font-bold text-white"
                          >
                            Accept
                          </button>
                          <button
                            disabled={saving}
                            onClick={() => void respondToRequest(r, 'reject')}
                            className="rounded-lg bg-rose-600 px-3 py-2 font-bold text-white"
                          >
                            Reject
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
            {admin && (
              <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Admin actions
                </h4>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={reassignTutorId}
                    onChange={(e) => setReassignTutorId(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-800"
                  >
                    <option value="">Select tutor to reassign</option>
                    {tutors.map((t) => (
                      <option key={t.id} value={t.id}>
                        {displayName(t)}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={saving || !reassignTutorId}
                    onClick={() => void reassignTutor()}
                    className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-extrabold text-white disabled:opacity-50"
                  >
                    <RefreshCw size={13} className="mr-1 inline" /> Reassign
                  </button>
                </div>
                {!selectedEvent.merged_class &&
                  eventAttendees.length < 2 &&
                  !isFreeSlot(selectedEvent) && (
                    <button
                      onClick={() => setShowMerge(true)}
                      className="w-full rounded-xl border border-indigo-200 px-3 py-2 text-sm font-extrabold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/30 dark:text-indigo-300 dark:hover:bg-indigo-500/10"
                    >
                      <UserPlus size={14} className="mr-1 inline" /> Merge one
                      more student into this class
                    </button>
                  )}
                {selectedEvent.merged_class && (
                  <p className="text-xs font-semibold text-amber-600">
                    This class has already been merged; no further student can
                    be added.
                  </p>
                )}
                <button
                  onClick={() => {
                    setMeetingLinkDraft(selectedEvent.meet_link || '')
                    setShowMeetingLink(true)
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  <Link2 size={14} className="mr-1 inline" /> Set permanent
                  student Meet link
                </button>
              </div>
            )}
            {canManageSelected &&
              isFreeSlot(selectedEvent) &&
              selectedEvent.availability_series_id && (
                <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Repeating slots
                  </h4>
                  <p className="text-xs text-slate-500">
                    This slot was created as part of a repeating set. Booked
                    slots in the set always stay.
                  </p>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void deleteSeries(selectedEvent)}
                    className="w-full rounded-xl border border-rose-200 px-3 py-2 text-sm font-extrabold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} className="mr-1 inline" /> Remove this and
                    later open slots
                  </button>
                </div>
              )}
            {canManageSelected && (
              <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Booked by mistake?
                </h4>
                {deleteBlocker === undefined ? (
                  <p className="text-xs text-slate-500">
                    Checking whether this session can be deleted…
                  </p>
                ) : deleteBlocker ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600 dark:bg-white/5 dark:text-slate-300">
                    <AlertTriangle
                      size={13}
                      className="mr-1 inline text-amber-500"
                    />
                    This session can’t be deleted: {deleteBlocker}
                  </p>
                ) : confirmDeleteId === selectedEvent.id ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-500/30 dark:bg-rose-500/10">
                    <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                      Delete this session from the calendar? Nobody is booked
                      into it. This can’t be undone.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Keep it
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void deleteEvent(selectedEvent)}
                        className="flex-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        Yes, delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedEvent.id)}
                    className="w-full rounded-xl border border-rose-200 px-3 py-2 text-sm font-extrabold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} className="mr-1 inline" /> Delete session
                  </button>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {showAvailability && (
        <AvailabilitySeriesModal
          initialStart={availabilityAt}
          tutors={
            admin
              ? tutors.map((t) => ({ id: t.id, name: displayName(t) }))
              : null
          }
          onClose={() => setShowAvailability(false)}
          onCreated={(result) => {
            if (result.created > 0)
              toast.success(
                `${result.created} open slot${result.created === 1 ? '' : 's'} created. A 15-minute break is kept around each.`,
              )
            void reload()
          }}
        />
      )}

      {pendingMove && (
        <Modal
          size="compact"
          closeLabel="Keep the old time"
          title={
            isFreeSlot(pendingMove.event)
              ? 'Move this slot?'
              : 'Move this class?'
          }
          onClose={cancelMove}
        >
          <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">
            <strong className="text-slate-800 dark:text-slate-100">
              {isFreeSlot(pendingMove.event)
                ? 'Open slot'
                : pendingMove.event.title || 'Class'}
            </strong>{' '}
            moves from{' '}
            {moveRange(
              new Date(pendingMove.event.start_time),
              new Date(pendingMove.event.end_time),
            )}{' '}
            to{' '}
            <strong className="text-slate-800 dark:text-slate-100">
              {moveRange(pendingMove.start, pendingMove.end)}
            </strong>
            .
          </p>
          {!isFreeSlot(pendingMove.event) && (
            <p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">
              The tutor, the family and the classroom get the new time, and it
              shows under Class records as rescheduled.
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={cancelMove}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold dark:border-white/10"
            >
              Keep the old time
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void confirmMove()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white"
            >
              Move
            </button>
          </div>
        </Modal>
      )}

      {cancelledInfo && (
        <Modal
          size="compact"
          closeLabel="Close"
          title="Cancelled class"
          onClose={() => setCancelledInfo(null)}
        >
          <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">
            {cancelledInfo}
          </p>
        </Modal>
      )}

      {showMeetingLink && (
        <Modal
          size="wide"
          closeLabel="Close schedule dialog"
          title="Set permanent student Meet link"
          onClose={() => setShowMeetingLink(false)}
        >
          <p className="mb-4 text-sm leading-6 text-slate-500">
            Paste a real Google Meet URL created by the school or Google
            account. This saves it to the student's profile for reuse across
            trial and course classes.
          </p>
          <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
            Google Meet URL
            <input
              type="url"
              value={meetingLinkDraft}
              onChange={(e) => setMeetingLinkDraft(e.target.value)}
              placeholder="https://meet.google.com/..."
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-white/10 dark:bg-slate-800"
            />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <button
              onClick={() => setShowMeetingLink(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold dark:border-white/10"
            >
              Cancel
            </button>
            <button
              disabled={saving}
              onClick={() => void savePermanentMeetLink()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white"
            >
              Save link
            </button>
          </div>
        </Modal>
      )}

      {showMerge && (
        <Modal
          size="wide"
          closeLabel="Close schedule dialog"
          title="Merge student into class"
          onClose={() => setShowMerge(false)}
        >
          <p className="mb-4 text-sm leading-6 text-slate-500">
            Only one additional student may be added. This action is available
            only before the class has been merged.
          </p>
          <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
            Choose student
            <select
              value={selectedStudentToMerge}
              onChange={(e) => setSelectedStudentToMerge(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-white/10 dark:bg-slate-800"
            >
              <option value="">Select student…</option>
              {students
                .filter(
                  (s) => !eventAttendees.some((a) => a.student_id === s.id),
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {displayName(s)}
                    {s.email ? ` · ${s.email}` : ''}
                  </option>
                ))}
            </select>
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <button
              onClick={() => setShowMerge(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold dark:border-white/10"
            >
              Cancel
            </button>
            <button
              disabled={saving || !selectedStudentToMerge}
              onClick={() => void mergeStudent()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white disabled:opacity-50"
            >
              Add student
            </button>
          </div>
        </Modal>
      )}

      {saving && (
        <div className="fixed right-4 bottom-4 z-1100 rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white shadow-xl">
          <RefreshCw size={14} className="mr-2 inline animate-spin" /> Saving
          changes…
        </div>
      )}
    </div>
  )
}

/**
 * Admins: who is available right now, who isn't and until when. An admin can
 * set a tutor back to available (say, a tutor who forgot to).
 */
function TutorStatusList({
  tutors,
  periods,
  now,
}: {
  tutors: readonly AppUser[]
  periods: readonly UnavailablePeriod[]
  now: number
}) {
  const [zone] = useState(browserTimeZone)
  const setAvailable = useSetAvailable()
  const rows = tutors
    .map((tutor) => ({ tutor, away: currentPeriod(periods, tutor.id, now) }))
    .toSorted(
      (a, b) =>
        Number(b.away !== null) - Number(a.away !== null) ||
        displayName(a.tutor).localeCompare(displayName(b.tutor)),
    )
  return (
    <ul className="space-y-2">
      {rows.map(({ tutor, away }) => (
        <li key={tutor.id} className="flex items-start gap-2 text-sm">
          <span
            aria-hidden
            className={`mt-1.5 size-2 shrink-0 rounded-full ${
              away ? 'bg-rose-500' : 'bg-emerald-500'
            }`}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-slate-900 dark:text-white">
              {displayName(tutor)}
            </p>
            <p className="text-xs text-slate-500">
              {away
                ? `Unavailable ${untilText(away.endsAt, zone, now, 'they')}${
                    away.note ? ` · ${away.note}` : ''
                  }`
                : 'Available'}
            </p>
          </div>
          {away && (
            <button
              type="button"
              disabled={setAvailable.isPending}
              onClick={() =>
                setAvailable.mutate(
                  { tutorId: tutor.id },
                  {
                    onSuccess: () =>
                      toast.success(
                        `${displayName(tutor)} is available again.`,
                      ),
                    onError: (error) => toast.error(getErrorMessage(error)),
                  },
                )
              }
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-extrabold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-white/10"
            >
              Set available
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Publishes the calendar toolbar's height as --fc-toolbar-h on the calendar
 * box, so the sticky day-name row sits right under the sticky toolbar
 * (src/fullcalendar.css). The toolbar wraps onto more lines on a phone.
 */
function useStickyToolbarHeight(
  boxRef: RefObject<HTMLDivElement | null>,
  loading: boolean,
) {
  useEffect(() => {
    const box = boxRef.current
    if (loading || !box) return undefined
    const update = () => {
      const toolbar = box.querySelector<HTMLElement>('.fc-header-toolbar')
      box.style.setProperty('--fc-toolbar-h', `${toolbar?.offsetHeight ?? 0}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(box)
    const toolbar = box.querySelector('.fc-header-toolbar')
    if (toolbar) observer.observe(toolbar)
    return () => observer.disconnect()
  }, [boxRef, loading])
}
