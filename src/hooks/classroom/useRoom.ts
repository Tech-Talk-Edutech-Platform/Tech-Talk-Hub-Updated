import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { uid } from '../../lib/classroom/uid'
import { toast } from '../../lib/classroom/toast'
import { videoEmbed } from '../../lib/classroom/videoEmbed'
import {
  EVERYONE,
  MEDIA_CONTROLS,
  type BadgeAnnouncement,
  type ChatMessage,
  type MediaControl,
  type MovedClass,
  type Participant,
  type Reaction,
  type RoomMessage,
  type SubmittedProject,
} from '../../types/classroom'

// LiveKit carries room messages across devices; BroadcastChannel remains the
// local fallback when the live room is unavailable.

const HEARTBEAT_MS = 4000
const STALE_MS = 12000
const REACTION_MS = 3200

type RoomOptions = {
  roomId: string
  self: Participant
  onRemoteEnd?: (from: Participant) => void
  /** Another tab gave a badge; show it to everyone in the room. */
  onBadge?: (award: BadgeAnnouncement) => void
  /** The tutor muted this student, or asked them to turn something on. */
  onControl?: (action: MediaControl, from: Participant) => void
  /** A host moved the class to another platform, or back (null). */
  onPlatform?: (moved: MovedClass | null, from: Participant) => void
  /**
   * Host only: where the class is now. Sent to the room when it changes and
   * again to everyone who joins later. Leave undefined for others.
   */
  moved?: MovedClass | null
  /** A host showed a video to everyone, or stopped it (null). */
  onVideo?: (href: string | null, from: Participant) => void
  /** Someone handed in a project. */
  onProject?: (project: SubmittedProject, from: Participant) => void
  enabled?: boolean
  connected?: boolean
  sendMessage?: (message: RoomMessage) => Promise<void>
  /** Parent link: receive only. The server doesn't let viewers send data. */
  listenOnly?: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

function isParticipant(value: unknown): value is Participant {
  if (!isRecord(value)) return false
  const person = value
  return (
    typeof person.id === 'string' &&
    typeof person.name === 'string' &&
    typeof person.initial === 'string' &&
    typeof person.cam === 'boolean' &&
    typeof person.mic === 'boolean' &&
    typeof person.screen === 'boolean' &&
    typeof person.hand === 'boolean' &&
    typeof person.isSelf === 'boolean'
  )
}

/** Validate data from BroadcastChannel and the room's LiveKit data channel. */
function isRoomMessage(value: unknown): value is RoomMessage {
  if (!isRecord(value)) return false
  const message = value
  if (!isParticipant(message.from)) return false
  switch (message.type) {
    case 'hello':
    case 'here':
    case 'state':
    case 'bye':
    case 'end':
      return true
    case 'control':
      return (
        typeof message.to === 'string' &&
        message.to.length <= 128 &&
        MEDIA_CONTROLS.some((action) => action === message.action)
      )
    case 'chat': {
      const item = message.message
      if (!isRecord(item)) return false
      const from = item.from
      return (
        typeof item.id === 'string' &&
        typeof item.text === 'string' &&
        item.text.length <= 2000 &&
        typeof item.at === 'number' &&
        typeof from === 'object' &&
        from !== null &&
        'id' in from &&
        typeof from.id === 'string' &&
        'name' in from &&
        typeof from.name === 'string' &&
        'initial' in from &&
        typeof from.initial === 'string'
      )
    }
    case 'reaction': {
      const item = message.reaction
      if (!isRecord(item)) return false
      return (
        typeof item.id === 'string' &&
        typeof item.emoji === 'string' &&
        typeof item.fromId === 'string' &&
        typeof item.drift === 'number'
      )
    }
    case 'platform': {
      const moved = message.moved
      if (moved === null) return true
      if (!isRecord(moved)) return false
      return (
        typeof moved.platformId === 'string' &&
        moved.platformId.length <= 40 &&
        typeof moved.url === 'string' &&
        moved.url.length <= 600 &&
        /^https?:\/\//i.test(moved.url)
      )
    }
    case 'project': {
      const item = message.project
      if (!isRecord(item)) return false
      return (
        typeof item.id === 'string' &&
        typeof item.at === 'number' &&
        typeof item.activity === 'string' &&
        item.activity.length <= 160 &&
        typeof item.link === 'string' &&
        item.link.length <= 600 &&
        /^https?:\/\//i.test(item.link) &&
        typeof item.note === 'string' &&
        item.note.length <= 1000 &&
        typeof item.studentId === 'string' &&
        typeof item.studentName === 'string' &&
        item.studentName.length <= 120
      )
    }
    case 'video':
      return (
        message.href === null ||
        (typeof message.href === 'string' &&
          message.href.length <= 600 &&
          videoEmbed(message.href) !== null)
      )
    case 'badge': {
      const item = message.award
      if (!isRecord(item)) return false
      return (
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.name.length <= 120 &&
        typeof item.icon === 'string' &&
        typeof item.ornament === 'string' &&
        typeof item.studentName === 'string' &&
        item.studentName.length <= 120
      )
    }
    default:
      return false
  }
}

const seenKey = (roomId: string) => `tth-room-seen:${roomId}`

/** Names of people who joined this room earlier in this tab's session. */
function readSeen(roomId: string): string[] {
  try {
    const saved: unknown = JSON.parse(
      sessionStorage.getItem(seenKey(roomId)) ?? '[]',
    )
    return Array.isArray(saved)
      ? saved.filter((name): name is string => typeof name === 'string')
      : []
  } catch {
    return []
  }
}

function showReaction(
  setReactions: Dispatch<SetStateAction<Reaction[]>>,
  reaction: Reaction,
) {
  setReactions((current) => [...current, reaction])
  setTimeout(() => {
    setReactions((current) => current.filter((r) => r.id !== reaction.id))
  }, REACTION_MS)
}

export function useRoom({
  roomId,
  self,
  onRemoteEnd,
  onBadge,
  onControl,
  onPlatform,
  moved,
  onVideo,
  onProject,
  enabled = true,
  connected = false,
  sendMessage,
  listenOnly = false,
}: RoomOptions) {
  const [peers, setPeers] = useState<Record<string, Participant>>({})
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [reactions, setReactions] = useState<Reaction[]>([])
  // Everyone who joined as a participant (not a host, not a parent watching)
  // since this tab opened the room, kept across a reload. End class uses it
  // to tick who attended and to refuse "completed" when nobody came.
  const [joined, setJoined] = useState(() => readSeen(roomId))
  const channel = useRef<BroadcastChannel | null>(null)
  const selfRef = useRef(self)
  const endRef = useRef(onRemoteEnd)
  const badgeRef = useRef(onBadge)
  const controlRef = useRef(onControl)
  const platformRef = useRef(onPlatform)
  const videoRef = useRef(onVideo)
  const projectRef = useRef(onProject)
  const movedRef = useRef<MovedClass | null>(moved ?? null)
  const transportRef = useRef({ connected, sendMessage, listenOnly })
  useEffect(() => {
    selfRef.current = self
    endRef.current = onRemoteEnd
    badgeRef.current = onBadge
    controlRef.current = onControl
    platformRef.current = onPlatform
    videoRef.current = onVideo
    projectRef.current = onProject
    movedRef.current = moved ?? null
  })
  useEffect(() => {
    transportRef.current = { connected, sendMessage, listenOnly }
  }, [connected, sendMessage, listenOnly])

  const post = useCallback((message: RoomMessage): Promise<void> => {
    const transport = transportRef.current
    if (transport.listenOnly) return Promise.resolve()
    if (transport.connected && transport.sendMessage) {
      return transport.sendMessage(message).catch(() => {
        toast('Couldn’t send this update. Check your connection and try again.')
      })
    }
    const ch = channel.current
    if (!ch) return Promise.resolve()
    // BroadcastChannel is restricted to this origin and has no targetOrigin.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel.postMessage takes no targetOrigin
    ch.postMessage(message)
    return Promise.resolve()
  }, [])

  const receiveMessage = useCallback(
    /**
     * `sender` comes from LiveKit (vouched for by the server). Messages from
     * this browser's other tabs (BroadcastChannel) have none.
     */
    (value: unknown, sender?: { isHost: boolean }) => {
      if (!isRoomMessage(value) || value.from.id === selfRef.current.id) return
      const { from } = value
      const name = from.name.trim()
      if (!from.host && !from.watching && name) {
        setJoined((current) => {
          if (
            current.some((known) => known.toLowerCase() === name.toLowerCase())
          )
            return current
          const next = [...current, name]
          try {
            sessionStorage.setItem(seenKey(roomId), JSON.stringify(next))
          } catch {
            // Private mode: still counted for this page.
          }
          return next
        })
      }
      const upsert = () =>
        setPeers((current) => ({
          ...current,
          [from.id]: { ...from, isSelf: false, lastSeen: Date.now() },
        }))

      switch (value.type) {
        case 'hello':
          upsert()
          void post({ type: 'here', from: selfRef.current })
          // Someone new: tell them if the class has moved elsewhere.
          if (selfRef.current.host && movedRef.current) {
            void post({
              type: 'platform',
              from: selfRef.current,
              moved: movedRef.current,
            })
          }
          break
        case 'here':
        case 'state':
          upsert()
          break
        case 'bye':
          setPeers((current) =>
            Object.fromEntries(
              Object.entries(current).filter(([id]) => id !== from.id),
            ),
          )
          break
        case 'chat':
          upsert()
          setMessages((current) => [...current, value.message])
          break
        case 'reaction':
          showReaction(setReactions, value.reaction)
          break
        case 'badge':
          badgeRef.current?.(value.award)
          break
        case 'project':
          projectRef.current?.(value.project, from)
          break
        case 'video':
          if (sender && !sender.isHost) break
          videoRef.current?.(value.href, from)
          break
        case 'platform':
          // Only a host moves the class.
          if (sender && !sender.isHost) break
          platformRef.current?.(value.moved, from)
          break
        case 'end':
          // Only a host can end the class for everyone.
          if (sender && !sender.isHost) break
          endRef.current?.(from)
          break
        case 'control': {
          // Only a host (the server says so in their token) controls
          // someone else's mic and camera, and never another host's.
          if (sender && !sender.isHost) break
          const me = selfRef.current
          if (me.host || (value.to !== EVERYONE && value.to !== me.id)) break
          controlRef.current?.(value.action, from)
          break
        }
      }
    },
    [post, roomId],
  )

  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined') return undefined
    const ch = new BroadcastChannel(`tech-talk-hub:room:${roomId}`)
    channel.current = ch
    const onMessage = ({ data }: MessageEvent<unknown>) => receiveMessage(data)
    ch.addEventListener('message', onMessage)
    void post({ type: 'hello', from: selfRef.current })
    const beat = setInterval(() => {
      void post({ type: 'here', from: selfRef.current })
      const cutoff = Date.now() - STALE_MS
      setPeers((current) => {
        const alive = Object.fromEntries(
          Object.entries(current).filter(
            ([, peer]) => (peer.lastSeen ?? 0) > cutoff,
          ),
        )
        return Object.keys(alive).length === Object.keys(current).length
          ? current
          : alive
      })
    }, HEARTBEAT_MS)
    const bye = () => {
      void post({ type: 'bye', from: selfRef.current })
    }
    window.addEventListener('pagehide', bye)

    return () => {
      clearInterval(beat)
      window.removeEventListener('pagehide', bye)
      void post({ type: 'bye', from: selfRef.current })
      ch.removeEventListener('message', onMessage)
      ch.close()
      channel.current = null
      setPeers({})
    }
  }, [roomId, enabled, post, receiveMessage])

  // Once the live call connects, messages travel over LiveKit: say hello there
  // so people already in the call learn about this tab.
  useEffect(() => {
    if (enabled && connected) {
      void post({ type: 'hello', from: selfRef.current })
    }
  }, [enabled, connected, post])

  // Tell the room when my camera/mic/hand/name changes.
  const { id, name, initial, cam, mic, screen, hand, isSelf, host, watching } =
    self
  useEffect(() => {
    const from: Participant = {
      id,
      name,
      initial,
      cam,
      mic,
      screen,
      hand,
      isSelf,
      speaking: self.speaking,
      // So others can tell the tutor and parents apart from students.
      host,
      watching,
    }
    void post({ type: 'state', from })
  }, [
    id,
    name,
    initial,
    cam,
    mic,
    screen,
    hand,
    isSelf,
    self.speaking,
    host,
    watching,
    post,
  ])

  // Host: tell the room when the class moves to another platform, or back.
  const movedKey =
    moved === undefined
      ? undefined
      : moved
        ? `${moved.platformId} ${moved.url}`
        : ''
  const lastMoved = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!enabled || movedKey === undefined || movedKey === lastMoved.current)
      return
    const first = lastMoved.current === undefined
    lastMoved.current = movedKey
    // Still here: nothing to announce until the class first moves.
    if (first && movedKey === '') return
    void post({
      type: 'platform',
      from: selfRef.current,
      moved: movedRef.current,
    })
  }, [movedKey, enabled, post])

  const sendChat = (text: string) => {
    const me = selfRef.current
    const message: ChatMessage = {
      id: uid(),
      text,
      at: Date.now(),
      from: { id: me.id, name: me.name, initial: me.initial },
    }
    setMessages((current) => [...current, message])
    void post({
      type: 'chat',
      from: me,
      message,
    })
  }

  const sendReaction = (emoji: string) => {
    const me = selfRef.current
    const reaction: Reaction = {
      id: uid(),
      emoji,
      fromId: me.id,
      drift: Math.round(Math.random() * 60 - 30),
    }
    showReaction(setReactions, reaction)
    void post({
      type: 'reaction',
      from: me,
      reaction,
    })
  }

  /** Tell everyone else in the room about a badge just given. */
  const announceBadge = (award: BadgeAnnouncement) => {
    void post({ type: 'badge', from: selfRef.current, award })
  }

  /** Tutor only: mute a student, turn off their camera, or ask them to turn one on. */
  const sendControl = (to: string, action: MediaControl) =>
    post({ type: 'control', from: selfRef.current, to, action })

  /** Tell the room's hosts about a project just handed in. */
  const announceProject = (project: SubmittedProject) =>
    post({ type: 'project', from: selfRef.current, project })

  /** Host: show a YouTube or Drive video to everyone, or stop (null). */
  const shareVideo = (href: string | null) =>
    post({ type: 'video', from: selfRef.current, href })

  const endForAll = () =>
    post({
      type: 'end',
      from: selfRef.current,
    })

  const others = Object.values(peers).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  )

  return {
    participants: [self, ...others],
    joined,
    messages,
    reactions,
    receiveMessage,
    sendChat,
    sendReaction,
    announceBadge,
    sendControl,
    shareVideo,
    announceProject,
    endForAll,
  }
}
