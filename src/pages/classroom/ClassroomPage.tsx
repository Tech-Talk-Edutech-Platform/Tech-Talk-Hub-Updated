import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Copy,
  LoaderCircle,
  LogOut,
  Maximize,
  Minimize,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react'
import { ClassEnded } from '../../components/classroom/ClassEnded'
import { GuestJoinScreen } from '../../components/classroom/GuestJoinScreen'
import { NeedHelpWidget } from '../../components/classroom/help/NeedHelpWidget'
import { AiToolsModal } from '../../components/classroom/modals/AiToolsModal'
import { EndClassModal } from '../../components/classroom/modals/EndClassModal'
import { SettingsModal } from '../../components/classroom/modals/SettingsModal'
import { ShareCallModal } from '../../components/classroom/modals/ShareCallModal'
import {
  SubmitProjectModal,
  type ProjectDraft,
} from '../../components/classroom/modals/SubmitProjectModal'
import { SwitchPlatformModal } from '../../components/classroom/modals/SwitchPlatformModal'
import { ChatPanel } from '../../components/classroom/panels/ChatPanel'
import { ClassDetailsPanel } from '../../components/classroom/panels/ClassDetailsPanel'
import { PeoplePanel } from '../../components/classroom/panels/PeoplePanel'
import { MediaAskPrompt } from '../../components/classroom/stage/MediaAskPrompt'
import { Stage } from '../../components/classroom/stage/Stage'
import { ClassToolbar } from '../../components/classroom/toolbar/ClassToolbar'
import { BrandMark } from '../../components/classroom/brand/BrandMark'
import {
  BUILT_IN_PLATFORM,
  DEFAULT_ROOM_CODE,
  PLATFORMS,
} from '../../data/classroom'
import { CLASSROOM_BRAND } from '../../data/classroomBrand'
import { useClassroomData } from '../../hooks/classroom/useClassroomData'
import { useClassTimer } from '../../hooks/classroom/useClassTimer'
import { useIsSpeaking } from '../../hooks/classroom/useIsSpeaking'
import { useJoinChime } from '../../hooks/classroom/useJoinChime'
import {
  endRoomForEveryone,
  useLiveKitRoom,
} from '../../hooks/classroom/useLiveKitRoom'
import { useLocalMedia } from '../../hooks/classroom/useLocalMedia'
import { useTutorMediaControl } from '../../hooks/classroom/useTutorMediaControl'
import { useRecording } from '../../hooks/classroom/useRecording'
import { useRoom } from '../../hooks/classroom/useRoom'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useNow } from '../../hooks/useNow'
import {
  clockTime,
  formatClassTime,
  joinWindow,
  linkExpiry,
  scheduledEnd,
} from '../../lib/classroom/schedule'
import { autoPipSupported, useAutoPip } from '../../lib/classroom/autoPip'
import { copyText } from '../../lib/classroom/clipboard'
import {
  deleteBadgeAward,
  loadRoster,
  markSessionLive,
  reopenSession,
  saveAlert,
  saveBadgeAward,
  saveHelpRequest,
  saveProject,
  submitOwnProject,
  saveRecording,
  saveSessionEnd,
} from '../../lib/classroom/repository'
import { isEndedStatus } from '../../lib/classroom/sessionStatus'
import { toast } from '../../lib/classroom/toast'
import { uid } from '../../lib/classroom/uid'
import type {
  Badge,
  BadgeAnnouncement,
  ClassAlert,
  ClassEndInfo,
  ClassEndReport,
  ClassModal,
  ClassroomData,
  GivenBadge,
  MediaControl,
  MenuAction,
  MovedClass,
  PanelName,
  Participant,
  SubmittedProject,
  ToolbarMenu,
} from '../../types/classroom'
import {
  PlayLinkContext,
  videoEmbed,
  type VideoEmbed,
} from '../../lib/classroom/videoEmbed'
import { VideoPlayer } from '../../components/classroom/stage/VideoPlayer'
import { askClassroomAi } from '../../lib/classroom/ai'
import { StudentAiHelper } from '../../components/classroom/help/StudentAiHelper'
import {
  MyProjectModal,
  type MyProjectDraft,
} from '../../components/classroom/modals/MyProjectModal'
import { EVERYONE } from '../../types/classroom'

const CELEBRATION_MS = 3200

const isWideScreen = () => window.matchMedia('(min-width: 1024px)').matches

const errorDetail = (error: unknown) =>
  error instanceof Error && error.message ? ` ${error.message}` : ''

function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen()
    return
  }
  const root = document.documentElement
  if ('requestFullscreen' in root) {
    root
      .requestFullscreen()
      .catch(() => toast('Full screen isn’t available here.'))
  }
}

/** /classroom/:classroomId: loads the class, then opens the room. */
export function ClassroomPage() {
  const { classroomId = DEFAULT_ROOM_CODE } = useParams()
  const query = useClassroomData(classroomId)

  if (query.isPending) {
    return <RoomMessage>Opening your classroom…</RoomMessage>
  }
  if (query.isError) {
    return (
      <RoomMessage
        title="Couldn’t open this class"
        action={{ label: 'Try again', onClick: () => void query.refetch() }}
      >
        {query.error.message || 'Check your connection and try again.'}
      </RoomMessage>
    )
  }
  // Nobody joins a class ID that no class uses, or a class that's over: no
  // join screen, so no token request. The API server refuses both anyway.
  if (query.data.source === 'unlinked') {
    return (
      <RoomMessage title="Class not found">
        {query.data.viewer.isStaff
          ? `No class uses the ID ${classroomId}. Create a class, or start a call from My Classrooms, to get a class ID.`
          : `No class uses the ID ${classroomId}. Check the link your tutor sent and try again.`}
      </RoomMessage>
    )
  }
  if (isEndedStatus(query.data.classroom.status)) {
    return (
      <ClosedClassMessage
        data={query.data}
        onReopened={() => query.refetch()}
      />
    )
  }
  return (
    // Remount per room so the gate and every piece of in-class state start
    // fresh.
    <ScheduleGate key={classroomId} data={query.data}>
      <LiveClassroom data={query.data} />
    </ScheduleGate>
  )
}

/**
 * The class's time slot: people wait here until it opens (15 minutes before
 * the start), and are turned away once the link has expired (nobody joined
 * within an hour of the start, or by the end of a longer class). Once someone
 * is in, they stay in: a call is never cut off. Past the link expiry, the API
 * server lets people join only while others are still in the call.
 */
function ScheduleGate({
  data,
  children,
}: {
  data: ClassroomData
  children: ReactNode
}) {
  const now = useNow(5_000)
  const [openedAt] = useState(() => Date.now())
  const { schedule } = data.classroom
  const slot = joinWindow(schedule, now)
  const expiry = linkExpiry(schedule)
  // Anyone who had this page open before the link expired got in (the gate
  // opens by itself), so they stay in even if the class data loaded before
  // the first join still says "nobody came".
  const alreadyIn = expiry !== null && openedAt < expiry

  if (slot.state === 'open' || slot.state === 'overtime') return children
  if (slot.state === 'expired' && alreadyIn) return children
  if (slot.state === 'early') {
    return (
      <RoomMessage title="This class hasn’t started yet">
        {`It starts at ${clockTime(slot.startsAt)}. You can join from ${clockTime(slot.opensAt)}, and this page opens the class by itself then.`}
      </RoomMessage>
    )
  }
  return (
    <RoomMessage title="This class link has expired">
      {`Nobody joined the class (${formatClassTime(schedule)}) by ${clockTime(slot.expiresAt)}, so the link no longer works. ${
        data.viewer.isStaff
          ? 'Start a new call from My Classrooms, or an admin can give this class a new start time.'
          : 'Ask your tutor for a new invite.'
      }`}
    </RoomMessage>
  )
}

/** An ended or cancelled class. Only an admin can reopen it. */
function ClosedClassMessage({
  data,
  onReopened,
}: {
  data: ClassroomData
  onReopened: () => Promise<unknown>
}) {
  const { classroom, viewer } = data
  const [reopening, setReopening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sessionId = classroom.sessionId
  const canReopen = viewer.isAdmin && !!sessionId

  const reopen = async () => {
    if (!sessionId) return
    setReopening(true)
    setError(null)
    try {
      await reopenSession(sessionId)
      await onReopened()
    } catch (reopenError) {
      setError(
        reopenError instanceof Error && reopenError.message
          ? reopenError.message
          : 'Couldn’t reopen the class.',
      )
      setReopening(false)
    }
  }

  let detail =
    'Nobody can join it now. Ask your tutor if you think this is a mistake.'
  if (canReopen) detail = 'Reopen it to let the tutor and students join again.'
  else if (viewer.isStaff) {
    detail = 'Nobody can join it now. Only an admin can reopen it.'
  }

  return (
    <RoomMessage
      title={
        classroom.status === 'cancelled'
          ? 'This class was cancelled'
          : 'This class has ended'
      }
      action={
        canReopen
          ? {
              label: reopening ? 'Reopening…' : 'Reopen class',
              busy: reopening,
              onClick: () => void reopen(),
            }
          : undefined
      }
    >
      {error ?? detail}
    </RoomMessage>
  )
}

type RoomMessageProps = {
  title?: string
  action?: { label: string; onClick: () => void; busy?: boolean }
  children: string
}

/** Loading and error states, on the room's own navy ground. */
function RoomMessage({ title, action, children }: RoomMessageProps) {
  return (
    <main
      data-surface="stage"
      className="grid h-dvh place-items-center bg-stage bg-[url(/stage-bg.svg)] bg-cover bg-bottom p-4"
    >
      <div className="pop w-full max-w-[380px] rounded-[16px] bg-white p-7 text-center shadow-[0_24px_60px_-20px_rgb(0_0_0/0.5)]">
        <BrandMark size={44} className="mx-auto" />
        {title ? (
          <h1 className="mt-4 text-[19px] font-semibold text-ink">{title}</h1>
        ) : (
          <LoaderCircle
            size={22}
            aria-hidden="true"
            className="mx-auto mt-5 animate-spin text-brand"
          />
        )}
        <output className="mt-2 block text-[14.5px] text-ink-soft">
          {children}
        </output>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            disabled={action.busy}
            aria-busy={action.busy}
            className="press mt-6 h-10 w-full rounded-[10px] bg-brand text-[15px] font-medium text-white hover:bg-brand-strong disabled:opacity-70"
          >
            {action.label}
          </button>
        )}
      </div>
    </main>
  )
}

/** Where "Back to dashboard" goes: the page listing this person's classes. */
const movedKey = (roomId: string) => `tth-room-moved:${roomId}`

/** The host's own "moved to Zoom" for this room, kept across a reload. */
function readMoved(roomId: string): MovedClass | null {
  try {
    const saved: unknown = JSON.parse(
      sessionStorage.getItem(movedKey(roomId)) ?? 'null',
    )
    if (
      typeof saved === 'object' &&
      saved !== null &&
      'platformId' in saved &&
      typeof saved.platformId === 'string' &&
      'url' in saved &&
      typeof saved.url === 'string'
    ) {
      return { platformId: saved.platformId, url: saved.url }
    }
  } catch {
    // Unreadable: the class is in this room.
  }
  return null
}

function saveMoved(roomId: string, moved: MovedClass | null) {
  try {
    if (moved) sessionStorage.setItem(movedKey(roomId), JSON.stringify(moved))
    else sessionStorage.removeItem(movedKey(roomId))
  } catch {
    // Private mode: the move lasts until this page reloads.
  }
}

const DASHBOARD_CLASSES_VIEW: Record<string, string> = {
  student: 'classroom',
  tutor: 'classrooms',
  owner: 'classroom',
  operations_admin: 'classroom',
  tech_admin: 'classroom',
}
const dashboardHref = (role: string | null) => {
  if (!role || !/^[a-z_]+$/.test(role) || role === 'non_user') return null
  const view = DASHBOARD_CLASSES_VIEW[role]
  return view ? `/${role}?view=${view}` : `/${role}`
}

/** The live classroom: class bar, video room, side panels and modals. */
function LiveClassroom({ data }: { data: ClassroomData }) {
  const { classroom, viewer, badges, activities, material } = data
  const classroomId = classroom.id
  const sessionId = classroom.sessionId
  const [params] = useSearchParams()
  const guestJoin = params.get('join') === '1'
  // The parent link: watch and listen only. The server gives these a token
  // that can't publish anything.
  const watchOnly = params.get('watch') === '1'
  // The host (admin or this class's tutor) runs the class and can end it for
  // everyone; everyone else is a participant who can only leave. A ?join=1
  // invite always opens the participant view, ?watch=1 the watcher view.
  const teacherMode = viewer.canHost && !guestJoin && !watchOnly
  // Saved to Supabase only for a real session run by staff.
  const persist = data.source === 'live' && teacherMode && !!sessionId

  // The tutor can invite students from the dashboard while the room is open;
  // re-read the roster so they can be given badges without a reload. A failed
  // refresh keeps the last list.
  const roster = useQuery({
    queryKey: ['classroom-roster', sessionId],
    queryFn: () =>
      sessionId
        ? loadRoster(sessionId, { isAdmin: viewer.isAdmin })
        : data.students,
    enabled: persist,
    initialData: data.students,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  })
  const students = persist ? roster.data : data.students

  const [name, setName] = useState(() => {
    if (teacherMode) {
      return params.get('name')?.trim() || viewer.name || classroom.teacher.name
    }
    // Parents always say who they are, so the tutor knows who's watching.
    if (watchOnly) return ''
    return viewer.name ?? ''
  })
  const [joinStarted, setJoinStarted] = useState(() => !!name)
  const [selfId] = useState(uid)

  const autoPip = useAutoPip()
  // Parents watching have no mic to hold.
  const holdMicForPip = autoPip && autoPipSupported() && !watchOnly
  const media = useLocalMedia({ holdMicWhenMuted: holdMicForPip })
  const speaking = useIsSpeaking(media.mic)
  const timer = useClassTimer(classroomId)

  const latest = useRef({ classroom, students, viewer })
  useEffect(() => {
    latest.current = { classroom, students, viewer }
  })
  const recording = useRecording({
    micStream: media.mic,
    classroomId,
    upload:
      persist && sessionId
        ? async (result) => {
            const current = latest.current
            const only =
              current.students.length === 1 ? current.students[0] : null
            await saveRecording({
              sessionId,
              roomCode: classroomId,
              title: `${current.classroom.title} · ${new Date().toLocaleDateString()}`,
              blob: result.blob,
              extension: result.extension,
              tutorId: current.viewer.userId,
              studentId: only?.userId ?? null,
            })
          }
        : undefined,
  })

  // Class details is open on arrival for the teacher (desktop only; it overlays on small screens).
  const [panel, setPanel] = useState<PanelName | null>(() =>
    teacherMode && isWideScreen() ? 'details' : null,
  )
  const [modal, setModal] = useState<ClassModal | null>(null)
  const [modalKey, setModalKey] = useState(0)
  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenu | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [aiHelperOpen, setAiHelperOpen] = useState(false)
  const [hand, setHand] = useState(false)
  // Where the class runs when it isn't this room. The host's own move is kept
  // across a reload; everyone else hears it from the host.
  const [moved, setMovedState] = useState(() => readMoved(classroomId))
  const [remoteMoved, setRemoteMoved] = useState<MovedClass | null>(null)
  const setMoved = (next: MovedClass | null) => {
    setMovedState(next)
    saveMoved(classroomId, next)
  }
  const activeMove = teacherMode ? moved : remoteMoved
  // A YouTube or Drive video playing over the stage.
  const [playing, setPlaying] = useState<{
    embed: VideoEmbed
    sharedBy: string | null
  } | null>(null)
  const [sharingVideo, setSharingVideo] = useState(false)
  const playLink = useCallback(
    (embed: VideoEmbed) => setPlaying({ embed, sharedBy: null }),
    [],
  )
  const [selectedStudentId, setSelectedStudentId] = useState(
    students[0]?.id ?? null,
  )
  const [projects, setProjects] = useState<SubmittedProject[]>(data.projects)
  const [badgesGiven, setBadgesGiven] = useState<GivenBadge[]>(data.awards)
  const [celebration, setCelebration] = useState<BadgeAnnouncement | null>(null)
  const celebrationTimer = useRef(0)
  const [alertSentAt, setAlertSentAt] = useState<
    Partial<Record<string, number>>
  >({})
  const [chatDraft, setChatDraft] = useState('')
  const [chatSeenAt, setChatSeenAt] = useState(0)
  const [ended, setEnded] = useState<ClassEndInfo | null>(null)
  const [fullscreen, setFullscreen] = useState(false)

  const student =
    students.find((candidate) => candidate.id === selectedStudentId) ??
    students[0] ??
    null

  useDocumentTitle(`${classroom.pageTitle} | ${CLASSROOM_BRAND.name}`)

  // The teacher opened the room: mark the session live (once per visit).
  useEffect(() => {
    if (persist && sessionId && joinStarted) void markSessionLive(sessionId)
  }, [persist, sessionId, joinStarted])

  useEffect(() => () => clearTimeout(celebrationTimer.current), [])

  // Chrome pops a call out by itself on a tab switch only while the page is
  // using the mic or camera. Everyone joins muted with the camera off, so
  // open the mic muted on arrival (Google Meet does the same); otherwise the
  // class would only float for people who had unmuted at least once.
  const holdMicRef = useRef(media.holdMic)
  useEffect(() => {
    holdMicRef.current = media.holdMic
  })
  useEffect(() => {
    if (joinStarted && !ended && holdMicForPip) void holdMicRef.current()
  }, [joinStarted, ended, holdMicForPip])

  // Past the scheduled end the call keeps going; tell everyone once, so they
  // wrap up and leave when they're done.
  const endsAt = scheduledEnd(classroom.schedule)
  const overtimeNoticed = useRef(false)
  useEffect(() => {
    if (!joinStarted || ended || endsAt === null || timer.now < endsAt) return
    if (overtimeNoticed.current) return
    overtimeNoticed.current = true
    toast(
      teacherMode
        ? 'The class time is over. The call stays open: end the class when you’re done.'
        : 'The class time is over. The call stays open: leave when your tutor wraps up.',
      { duration: 12_000 },
    )
  }, [joinStarted, ended, endsAt, timer.now, teacherMode])

  const celebrate = (award: BadgeAnnouncement) => {
    clearTimeout(celebrationTimer.current)
    setCelebration(award)
    celebrationTimer.current = window.setTimeout(
      () => setCelebration(null),
      CELEBRATION_MS,
    )
  }

  const self: Participant = {
    id: selfId,
    name,
    initial: name.charAt(0).toUpperCase(),
    cam: !!media.cam,
    mic: !!media.mic,
    screen: !!media.screen,
    hand,
    isSelf: true,
    speaking,
    watching: watchOnly,
    host: teacherMode,
  }

  const finish = (info: Omit<ClassEndInfo, 'elapsedMs'>) => {
    recording.stop()
    media.stopAll()
    setModal(null)
    setHelpOpen(false)
    setHand(false)
    mediaControl.dismiss()
    // The host's "end" message and the server closing the room can both
    // arrive; keep the first, which names who ended it.
    setEnded((current) => current ?? { elapsedMs: timer.elapsedMs, ...info })
  }

  // The tutor's mute / "please turn on" requests, for students.
  const mediaControl = useTutorMediaControl(media, !teacherMode && !watchOnly)

  const liveRoom = useLiveKitRoom({
    roomId: classroomId,
    identity: selfId,
    name,
    role: teacherMode ? 'host' : watchOnly ? 'viewer' : 'participant',
    onRoomClosed: () => finish({ reason: 'ended', by: null }),
    enabled: !ended && joinStarted,
    camera: media.cam,
    microphone: media.mic,
    screen: media.screen,
  })
  const room = useRoom({
    roomId: classroomId,
    self,
    enabled: !ended && joinStarted,
    connected: liveRoom.connection === 'connected',
    sendMessage: liveRoom.sendMessage,
    listenOnly: watchOnly,
    onRemoteEnd: (from) => finish({ reason: 'ended', by: from.name }),
    onBadge: (award) => {
      celebrate(award)
      toast(`${award.studentName} earned “${award.name}”`)
    },
    onControl: mediaControl.onControl,
    moved: teacherMode ? moved : undefined,
    onProject: (project) => {
      if (!teacherMode) return
      setProjects((current) =>
        current.some((known) => known.id === project.id)
          ? current
          : [project, ...current],
      )
    },
    onVideo: (href, from) => {
      const embed = href ? videoEmbed(href) : null
      if (embed) {
        setPlaying({ embed, sharedBy: from.name })
        toast(`${from.name} is showing a video`)
      } else {
        setPlaying((current) => (current?.sharedBy ? null : current))
      }
    },
    onPlatform: (next) => {
      if (teacherMode) return
      setRemoteMoved(next)
      const label = PLATFORMS.find((p) => p.id === next?.platformId)?.label
      toast(
        next && label
          ? `The class moved to ${label}. Use the Join button to follow.`
          : 'The class is back in this room.',
      )
    },
  })

  /** Tutor: act on a student's mic or camera from the People panel. */
  const controlStudent = (person: Participant, action: MediaControl) => {
    void room.sendControl(person.id, action)
    toast(
      {
        'mute-mic': `Muted ${person.name}.`,
        'stop-cam': `Turned off ${person.name}’s camera.`,
        'ask-mic': `Asked ${person.name} to turn on their mic.`,
        'ask-cam': `Asked ${person.name} to turn on their camera.`,
      }[action],
    )
  }
  const { setMessageHandler } = liveRoom
  const { receiveMessage } = room
  useEffect(() => {
    setMessageHandler(receiveMessage)
  }, [setMessageHandler, receiveMessage])

  const participants =
    liveRoom.connection === 'connected'
      ? [
          self,
          ...liveRoom.participants.map((person) => {
            const state = room.participants.find(
              (candidate) => candidate.id === person.id,
            )
            return {
              ...person,
              hand: state?.hand ?? false,
            }
          }),
        ]
      : room.participants.map((person) =>
          person.id === selfId ? { ...person, speaking } : person,
        )

  // A soft chime when someone joins, so the tutor notices (parents watching
  // hear nothing).
  useJoinChime(participants, joinStarted && !ended && !watchOnly)
  // Everyone who joined during the class, for End class.
  const seenInRoom = room.joined

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const openModal = (next: ClassModal) => {
    setToolbarMenu(null)
    setModalKey((k) => k + 1)
    setModal(next)
  }

  const togglePanel = (next: PanelName) => {
    if (next === 'chat' || panel === 'chat') setChatSeenAt(Date.now())
    setPanel((current) => (current === next ? null : next))
  }

  const chatUnread =
    panel === 'chat'
      ? 0
      : room.messages.filter(
          (message) => message.from.id !== selfId && message.at > chatSeenAt,
        ).length

  const giveBadge = (badge: Badge) => {
    if (!student) return
    const entry: GivenBadge = {
      ...badge,
      key: uid(),
      at: Date.now(),
      studentId: student.id,
      studentName: student.name,
      saved: !persist,
    }
    setBadgesGiven((given) => [entry, ...given])
    const announcement: BadgeAnnouncement = {
      id: entry.key,
      name: badge.name,
      icon: badge.icon,
      ornament: badge.ornament,
      studentName: student.name,
    }
    celebrate(announcement)
    room.announceBadge(announcement)

    // The saved row's id, once Supabase has it (null if not saved).
    const saving: Promise<string | null> =
      persist && sessionId
        ? saveBadgeAward(sessionId, student.id, badge.id).then(
            ({ id, at }) => {
              setBadgesGiven((given) =>
                given.map((item) =>
                  item.key === entry.key
                    ? { ...item, key: id, at, saved: true }
                    : item,
                ),
              )
              return id
            },
            (error: unknown) => {
              setBadgesGiven((given) =>
                given.filter((item) => item.key !== entry.key),
              )
              toast(`Couldn’t save the badge.${errorDetail(error)}`)
              return null
            },
          )
        : Promise.resolve(null)

    toast(`${badge.name} given to ${student.name}`, {
      action: {
        label: 'Undo',
        onClick: () => {
          setBadgesGiven((given) =>
            given.filter((item) => item.key !== entry.key),
          )
          void saving.then(async (savedId) => {
            if (!savedId) return
            setBadgesGiven((given) =>
              given.filter((item) => item.key !== savedId),
            )
            try {
              await deleteBadgeAward(savedId)
            } catch (error) {
              toast(`Couldn’t undo the badge.${errorDetail(error)}`)
            }
          })
        },
      },
    })
  }

  const submitProject = async (draft: ProjectDraft) => {
    const target = students.find(
      (candidate) => candidate.id === draft.studentId,
    )
    if (!target) return
    try {
      const saved =
        persist && sessionId
          ? await saveProject(sessionId, draft)
          : { id: uid(), at: Date.now() }
      const project: SubmittedProject = {
        id: saved.id,
        at: saved.at,
        activity: draft.activity,
        link: draft.link,
        note: draft.note,
        studentId: target.id,
        studentName: target.name,
      }
      setProjects((current) => [project, ...current])
      setModal(null)
      toast(`Project submitted for ${target.name}`)
      // Everyone in the room (an AC on a trial too) sees the link in chat.
      void room.announceProject(project)
      room.sendChat(
        `Project for ${target.name}: “${draft.activity}” ${draft.link}`,
      )
    } catch (error) {
      toast(`Couldn’t submit the project.${errorDetail(error)}`)
    }
  }

  /** A student or trial guest hands in their own project. */
  const submitMine = async (draft: MyProjectDraft) => {
    try {
      const saved =
        data.source === 'live'
          ? await submitOwnProject(classroomId, { ...draft, name: self.name })
          : null
      const project: SubmittedProject = {
        id: saved?.id ?? uid(),
        at: saved?.at ?? Date.now(),
        activity: draft.activity,
        link: draft.link,
        note: draft.note,
        studentId: saved?.studentId ?? self.id,
        studentName: saved?.studentName ?? self.name,
      }
      void room.announceProject(project)
      room.sendChat(`My project: “${draft.activity}” ${draft.link}`)
      setModal(null)
      toast('Project submitted. Your tutor can see it now.')
    } catch (error) {
      toast(`Couldn’t submit the project.${errorDetail(error)}`)
    }
  }

  const sendAlert = (alert: ClassAlert) => {
    setAlertSentAt((sent) => ({ ...sent, [alert.id]: Date.now() }))
    const alertType =
      alert.id === 'ac' || alert.id === 'support' ? alert.id : null
    if (!persist || !sessionId || !alertType) {
      toast(alert.sent)
      return
    }
    saveAlert(sessionId, alertType).then(
      () => toast(alert.sent),
      (error: unknown) => {
        // Let the teacher try again straight away.
        setAlertSentAt((sent) => ({ ...sent, [alert.id]: undefined }))
        toast(`Couldn’t send the alert.${errorDetail(error)}`)
      },
    )
  }

  const endClass = async (report: ClassEndReport) => {
    if (persist && sessionId) {
      await saveSessionEnd(sessionId, report, timer.elapsedMs, students)
    }
    // Tell everyone who ended it, then close the room on the server so
    // nobody stays connected.
    await room.endForAll()
    if (liveRoom.connection === 'connected') {
      try {
        await endRoomForEveryone(classroomId)
      } catch (error) {
        toast(`Couldn’t close the room for everyone.${errorDetail(error)}`)
        throw error
      }
    }
    finish({ reason: 'ended', by: null, report })
  }

  const roomLink = `${window.location.origin}/classroom/${classroomId}`
  const guestLink = `${roomLink}?join=1`
  const parentLink = `${roomLink}?watch=1`
  const platform =
    PLATFORMS.find((option) => option.id === activeMove?.platformId) ??
    BUILT_IN_PLATFORM

  const allActions: MenuAction[] = [
    {
      id: 'fullscreen',
      label: fullscreen ? 'Exit full screen' : 'Full screen',
      icon: fullscreen ? Minimize : Maximize,
      onSelect: toggleFullscreen,
    },
    {
      id: 'copy-room',
      label: 'Copy room link',
      icon: Copy,
      onSelect: () => copyText(roomLink, 'Room link copied'),
    },
    {
      id: 'copy-guest',
      label: 'Share call invite',
      icon: Share2,
      onSelect: () => openModal('share'),
    },
    {
      id: 'background',
      label: 'Background effects',
      icon: Sparkles,
      onSelect: () => openModal('settings'),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      onSelect: () => openModal('settings'),
    },
    {
      id: 'leave',
      label: 'Leave room',
      icon: LogOut,
      danger: true,
      divider: true,
      onSelect: () => finish({ reason: 'left' }),
    },
  ]
  // Watchers don't share links or use a camera.
  const watcherActionIds = new Set(['fullscreen', 'leave'])
  const moreActions = watchOnly
    ? allActions.filter((action) => watcherActionIds.has(action.id))
    : allActions

  if (ended) {
    return (
      <ClassEnded
        info={ended}
        // A participant can rejoin after leaving, not after the class ended.
        // A saved class is closed once it ends, for the host too: starting it
        // again would be refused until an admin reopens it.
        canRejoin={ended.reason === 'left' || (teacherMode && !persist)}
        onRejoin={() => {
          if (ended.reason === 'ended') timer.restart()
          setEnded(null)
        }}
        dashboardHref={dashboardHref(viewer.role)}
      />
    )
  }

  if (!joinStarted) {
    return (
      <GuestJoinScreen
        roomTitle={classroom.title}
        watchOnly={watchOnly}
        onJoin={(displayName) => {
          setName(displayName)
          setJoinStarted(true)
        }}
      />
    )
  }

  return (
    <PlayLinkContext.Provider value={playLink}>
      <div className="flex h-dvh flex-col overflow-hidden">
        <ClassToolbar
          classroom={classroom}
          mode={teacherMode ? 'teacher' : 'learner'}
          studentName={student?.name ?? null}
          badges={badges}
          elapsedMs={timer.elapsedMs}
          now={timer.now}
          panel={panel}
          chatUnread={chatUnread}
          alertSentAt={alertSentAt}
          menu={toolbarMenu}
          setMenu={setToolbarMenu}
          onTogglePanel={togglePanel}
          onOpenModal={openModal}
          canSubmitProject={!teacherMode && !watchOnly && !ended}
          onOpenAiHelper={
            !teacherMode && !watchOnly && !ended && data.source === 'live'
              ? () => setAiHelperOpen((open) => !open)
              : undefined
          }
          aiHelperOpen={aiHelperOpen}
          onGiveBadge={giveBadge}
          onSendAlert={sendAlert}
          onOpenHelp={() => setHelpOpen((open) => !open)}
          onEndClass={() => openModal('end')}
          onLeave={() => finish({ reason: 'left' })}
        />

        <main className="relative flex min-h-0 flex-1">
          <Stage
            media={media}
            self={{ ...self, speaking }}
            participants={participants}
            remoteMedia={liveRoom.remoteMedia}
            liveConnection={liveRoom.connection}
            liveError={liveRoom.error}
            audioPlaybackBlocked={liveRoom.audioPlaybackBlocked}
            onReconnect={liveRoom.reconnect}
            onEnableAudio={() => void liveRoom.enableAudio()}
            onShareCall={watchOnly ? undefined : () => openModal('share')}
            watchOnly={watchOnly}
            reactions={room.reactions}
            celebration={celebration}
            recording={recording}
            canRecord={teacherMode}
            onToggleRecording={recording.toggle}
            onToggleHand={() => setHand((raised) => !raised)}
            onReact={room.sendReaction}
            panel={panel}
            onTogglePanel={togglePanel}
            platform={platform}
            meetingUrl={activeMove?.url ?? null}
            overlay={
              playing && (
                <VideoPlayer
                  embed={playing.embed}
                  sharedBy={playing.sharedBy}
                  sharing={sharingVideo}
                  onShare={
                    teacherMode
                      ? () => {
                          setSharingVideo(true)
                          void room.shareVideo(playing.embed.href)
                          toast('Everyone in the room sees this video now')
                        }
                      : undefined
                  }
                  onClose={() => {
                    if (sharingVideo) void room.shareVideo(null)
                    setSharingVideo(false)
                    setPlaying(null)
                  }}
                />
              )
            }
            onSwitchBack={teacherMode ? () => setMoved(null) : undefined}
            onOpenSettings={watchOnly ? undefined : () => openModal('settings')}
            moreActions={moreActions}
          />

          {teacherMode && panel === 'details' && (
            <ClassDetailsPanel
              classroomId={classroomId}
              source={data.source}
              students={students}
              student={student}
              onSelectStudent={setSelectedStudentId}
              material={material}
              activities={activities}
              now={timer.now}
              projects={projects}
              badgesGiven={badgesGiven}
              onClose={() => setPanel(null)}
              onOpenSubmit={() => openModal('submit')}
              onOpenAiTools={() => openModal('ai')}
              onOpenBadges={() => setToolbarMenu('badge')}
              classInfo={{
                title: classroom.title,
                tutor: classroom.teacher.name,
                scheduledAt: classroom.schedule.scheduledAt,
                durationMinutes:
                  classroom.schedule.durationMinutes ??
                  classroom.recommendedMinutes,
                roomCode: classroomId,
              }}
            />
          )}
          {panel === 'chat' && (
            <ChatPanel
              messages={room.messages}
              selfId={selfId}
              onSend={room.sendChat}
              draft={chatDraft}
              onDraftChange={setChatDraft}
              readOnly={watchOnly}
              onClose={() => togglePanel('chat')}
            />
          )}
          {panel === 'people' && (
            <PeoplePanel
              participants={participants}
              guestLink={watchOnly ? undefined : guestLink}
              parentLink={teacherMode ? parentLink : undefined}
              onControl={teacherMode ? controlStudent : undefined}
              onMuteAll={
                teacherMode
                  ? () => {
                      void room.sendControl(EVERYONE, 'mute-mic')
                      toast('Muted all students.')
                    }
                  : undefined
              }
              onClose={() => setPanel(null)}
            />
          )}
        </main>

        {aiHelperOpen && !teacherMode && !ended && (
          <StudentAiHelper
            roomId={classroomId}
            onClose={() => setAiHelperOpen(false)}
          />
        )}
        {teacherMode && helpOpen && (
          <NeedHelpWidget
            onClose={() => setHelpOpen(false)}
            historyKey={`tth-help-history:${viewer.userId ?? 'guest'}`}
            onAskAi={
              teacherMode
                ? (turns) => askClassroomAi('help', classroomId, turns)
                : undefined
            }
            onSendToAdmin={
              persist && sessionId
                ? (topic, message) =>
                    saveHelpRequest(sessionId, topic.label, message)
                : undefined
            }
          />
        )}

        {!teacherMode && !watchOnly && (
          <MyProjectModal
            key={`mine-${modalKey}`}
            open={modal === 'submit'}
            onClose={() => setModal(null)}
            onSubmit={submitMine}
          />
        )}
        {teacherMode && (
          <>
            <SubmitProjectModal
              key={`submit-${modalKey}`}
              open={modal === 'submit'}
              onClose={() => setModal(null)}
              students={students}
              initialStudentId={student?.id ?? null}
              activities={activities}
              onSubmit={submitProject}
            />
            {student && (
              <AiToolsModal
                key={`ai-${modalKey}`}
                open={modal === 'ai'}
                onClose={() => setModal(null)}
                student={student}
                activities={activities}
                onSendToChat={(text) => {
                  room.sendChat(text)
                  setModal(null)
                  setChatSeenAt(Date.now())
                  setPanel('chat')
                }}
              />
            )}
            <SwitchPlatformModal
              open={modal === 'platform'}
              onClose={() => setModal(null)}
              current={moved}
              onSwitch={(next) => {
                setMoved(next)
                setModal(null)
                const label =
                  PLATFORMS.find((p) => p.id === next?.platformId)?.label ??
                  BUILT_IN_PLATFORM.label
                toast(
                  next
                    ? `Class moved to ${label}. Everyone here can join from the room.`
                    : 'Class is back in this room',
                )
              }}
            />
            <EndClassModal
              key={`end-${modalKey}`}
              open={modal === 'end'}
              onClose={() => setModal(null)}
              elapsedMs={timer.elapsedMs}
              recording={recording.active}
              students={students}
              recommendedMinutes={classroom.recommendedMinutes}
              present={seenInRoom}
              nobodyJoined={seenInRoom.length === 0}
              activities={activities}
              trial={classroom.trial}
              platformId={moved?.platformId ?? BUILT_IN_PLATFORM.id}
              onConfirm={endClass}
            />
          </>
        )}
        {mediaControl.ask && !ended && (
          <MediaAskPrompt
            ask={mediaControl.ask}
            onAccept={mediaControl.accept}
            onDismiss={mediaControl.dismiss}
          />
        )}
        <SettingsModal
          open={modal === 'settings'}
          onClose={() => setModal(null)}
          media={media}
        />
        <ShareCallModal
          open={modal === 'share'}
          onClose={() => setModal(null)}
          guestLink={guestLink}
          parentLink={parentLink}
        />
      </div>
    </PlayLinkContext.Provider>
  )
}
