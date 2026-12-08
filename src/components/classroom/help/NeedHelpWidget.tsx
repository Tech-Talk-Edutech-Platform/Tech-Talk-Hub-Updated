import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ChevronLeft,
  History,
  MessageSquarePlus,
  SendHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { HELP_TOPICS } from '../../../data/classroom'
import { CLASSROOM_BRAND } from '../../../data/classroomBrand'
import {
  faqReply,
  GREETING,
  NOT_SAVED,
  PASSED_TO_ADMIN,
  replyForTopic,
  sendFailed,
  SENT_TO_ADMIN,
} from '../../../lib/classroom/helpBot'
import { uid } from '../../../lib/classroom/uid'
import {
  AiOffError,
  type AiAnswer,
  type AiTurn,
} from '../../../lib/classroom/ai'
import {
  loadHelpHistory,
  saveHelpConversation,
  type HelpConversation,
} from '../../../lib/classroom/helpHistory'
import type { HelpMessage, HelpTopic } from '../../../types/classroom'
import { BrandMark } from '../brand/BrandMark'
import { BotAvatar } from './BotAvatar'
import { HelpBubble } from './HelpBubble'

const SKELETON_HEIGHTS = [64, 44]
const TYPING_DOTS = [0, 1, 2]

const initialThread = (): HelpMessage[] => {
  const at = Date.now()
  return GREETING.map((text) => ({ id: uid(), from: 'bot', text, at }))
}

function clearTimers(pending: Set<number>) {
  for (const handle of pending) clearTimeout(handle)
  pending.clear()
}

type NeedHelpWidgetProps = {
  onClose: () => void
  /**
   * Sends the message to the admins' Class alerts inbox. Left out when the
   * room isn't a saved class: nothing could be filed against it.
   */
  onSendToAdmin?: (topic: HelpTopic, message: string) => Promise<void>
  /** Ask AI's real answers (Claude); left out, it uses the built-in ones. */
  onAskAi?: (turns: AiTurn[]) => Promise<AiAnswer>
  /** Where this person's past conversations are kept on this device. */
  historyKey: string
}

/** What was said after the topic was picked, as turns for the AI. */
function conversationTurns(thread: HelpMessage[]): AiTurn[] {
  const picked = thread.findIndex((message) => message.from === 'me')
  return thread.slice(picked + 2).map((message) => ({
    role: message.from === 'me' ? 'user' : 'assistant',
    text: message.text,
  }))
}

const shortDate = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/**
 * Floating support chat, top-left over the page (docs/breakdown/11-need-help.md).
 * Loads with a skeleton, greets, offers topics, then becomes a conversation.
 * What the tutor writes goes to the admin team.
 */
export function NeedHelpWidget({
  onClose,
  onSendToAdmin,
  onAskAi,
  historyKey,
}: NeedHelpWidgetProps) {
  const [loading, setLoading] = useState(true)
  const [thread, setThread] = useState(initialThread)
  const [topic, setTopic] = useState<HelpTopic | null>(null)
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  // Back lists past conversations; one can be opened and carried on.
  const [view, setView] = useState<'chat' | 'history'>('chat')
  const [conversationId, setConversationId] = useState(uid)
  const [history, setHistory] = useState(() =>
    loadHelpHistory(historyKey, HELP_TOPICS),
  )
  const listRef = useRef<HTMLOListElement>(null)
  const panelRef = useRef<HTMLDialogElement>(null)
  // Pending bot replies. Cleared in place (never replaced) so unmount clears them all.
  const timers = useRef(new Set<number>())

  const later = (run: () => void, ms: number) => {
    timers.current.add(window.setTimeout(run, ms))
  }

  // Saved when it matters (Back, New, closing, leaving the page), from the
  // latest state.
  const latest = useRef({ thread, topic, conversationId, historyKey })
  useEffect(() => {
    latest.current = { thread, topic, conversationId, historyKey }
  })
  const persist = useCallback(() => {
    const current = latest.current
    if (!current.topic || current.thread.length === 0)
      return loadHelpHistory(current.historyKey, HELP_TOPICS)
    return saveHelpConversation(current.historyKey, HELP_TOPICS, {
      id: current.conversationId,
      topicId: current.topic.id,
      topicLabel: current.topic.label,
      updatedAt: current.thread.at(-1)?.at ?? Date.now(),
      messages: current.thread,
    })
  }, [])
  useEffect(() => {
    const save = () => void persist()
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('pagehide', save)
      save()
    }
  }, [persist])

  const showHistory = () => {
    setHistory(persist())
    setView('history')
  }

  const reset = () => {
    persist()
    clearTimers(timers.current)
    setTopic(null)
    setTyping(false)
    setDraft('')
    setThread(initialThread())
    setConversationId(uid())
    setView('chat')
  }

  const openPast = (past: HelpConversation) => {
    clearTimers(timers.current)
    setTyping(false)
    setDraft('')
    setThread(past.messages)
    setTopic(HELP_TOPICS.find((option) => option.id === past.topicId) ?? null)
    setConversationId(past.id)
    setView('chat')
  }

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 650)
    panelRef.current?.focus()
    const pending = timers.current // a ref: listed below only because the lint can't prove it stable
    return () => {
      clearTimeout(t)
      clearTimers(pending)
    }
  }, [timers])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Keep the end of the conversation in view: the typing dots, or the last message.
  const tail = typing ? 'typing' : thread.at(-1)?.id
  useEffect(() => {
    const list = listRef.current
    if (list && tail) list.scrollTop = list.scrollHeight
  }, [tail])

  const botSays = (text: string) => {
    setTyping(true)
    later(() => {
      setTyping(false)
      setThread((t) => [...t, { id: uid(), from: 'bot', text, at: Date.now() }])
    }, 900)
  }

  const pickTopic = (picked: HelpTopic) => {
    setTopic(picked)
    setThread((t) => [
      ...t,
      { id: uid(), from: 'me', text: picked.label, at: Date.now() },
    ])
    botSays(replyForTopic(picked.id))
  }

  const say = (text: string) =>
    setThread((t) => [...t, { id: uid(), from: 'bot', text, at: Date.now() }])

  const sendToAdmin = async (
    picked: HelpTopic,
    text: string,
    reply: string,
  ) => {
    if (!onSendToAdmin) {
      botSays(NOT_SAVED)
      return
    }
    setSending(true)
    setTyping(true)
    try {
      await onSendToAdmin(picked, text)
      say(reply)
    } catch (error) {
      say(
        sendFailed(
          error instanceof Error && error.message
            ? error.message.replace(/\.?$/, '.')
            : 'the connection dropped.',
        ),
      )
      // Put the words back so they can be sent again.
      setDraft((current) => current || text)
    } finally {
      setTyping(false)
      setSending(false)
    }
  }

  /** Claude when it's on; else the built-in answers; else the admins. */
  const answerWithAi = async (picked: HelpTopic, text: string) => {
    if (onAskAi) {
      setTyping(true)
      try {
        const answer = await onAskAi([
          ...conversationTurns(thread),
          { role: 'user', text },
        ])
        setTyping(false)
        if (answer.handoff) void sendToAdmin(picked, text, answer.reply)
        else say(answer.reply)
        return
      } catch (error) {
        setTyping(false)
        if (!(error instanceof AiOffError)) console.warn('Ask AI:', error)
      }
    }
    const answer = faqReply(text)
    if (answer) botSays(answer)
    else void sendToAdmin(picked, text, PASSED_TO_ADMIN)
  }

  const ask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || !topic || sending) return
    setDraft('')
    setThread((t) => [...t, { id: uid(), from: 'me', text, at: Date.now() }])
    if (topic.ai) {
      void answerWithAi(topic, text)
      return
    }
    void sendToAdmin(topic, text, SENT_TO_ADMIN)
  }

  return (
    <dialog
      open
      ref={panelRef}
      aria-label="Need help?"
      tabIndex={-1}
      className="pop fixed top-[19px] bottom-5 left-5 z-50 flex h-auto w-[400px] origin-top-left flex-col overflow-hidden rounded-[10px] bg-white text-ink shadow-[0_24px_64px_-16px_rgb(0_0_0/0.45)] outline-none max-sm:inset-x-3 max-sm:top-3 max-sm:bottom-3 max-sm:w-auto"
    >
      <header className="flex h-[78px] shrink-0 items-center gap-2.5 bg-brand px-3 text-white">
        <button
          type="button"
          onClick={() => (view === 'history' ? reset() : showHistory())}
          aria-label={
            view === 'history'
              ? 'Start a new conversation'
              : 'Past conversations'
          }
          className="press grid size-8 place-items-center rounded-md hover:bg-white/15"
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <span className="grid size-[34px] place-items-center rounded-full bg-white">
          <BrandMark size={28} radius={14} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16.5px] leading-6 font-bold">Need help?</h2>
          <p className="text-[13px] leading-4 text-white/90">
            Messages go to the admin team
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close help"
          className="press grid size-8 place-items-center rounded-md hover:bg-white/15"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      {view === 'history' && !loading ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
            <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
              <History size={16} aria-hidden="true" />
              Past conversations
            </h3>
            <button
              type="button"
              onClick={reset}
              className="press flex h-8 items-center gap-1.5 rounded-[8px] bg-brand px-2.5 text-[13px] font-medium text-white hover:bg-brand-strong"
            >
              <MessageSquarePlus size={14} aria-hidden="true" />
              New
            </button>
          </div>
          {history.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13.5px] text-muted">
              No past conversations on this device yet.
            </p>
          ) : (
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
              {history.map((past) => {
                const last = past.messages.at(-1)
                return (
                  <li key={past.id}>
                    <button
                      type="button"
                      onClick={() => openPast(past)}
                      aria-current={past.id === conversationId || undefined}
                      className="press w-full rounded-[8px] px-2.5 py-2 text-left hover:bg-surface-2 aria-[current]:bg-brand-soft"
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[14px] font-medium text-ink">
                          {past.topicLabel}
                        </span>
                        <span className="shrink-0 text-[12px] text-muted tabular-nums">
                          {shortDate(past.updatedAt)}
                        </span>
                      </span>
                      {last && (
                        <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-soft">
                          {last.from === 'me' ? 'You: ' : ''}
                          {last.text}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ) : loading ? (
        <div
          className="flex flex-1 flex-col justify-end gap-4 px-4 pb-6"
          aria-busy="true"
          aria-label="Loading"
        >
          {SKELETON_HEIGHTS.map((height) => (
            <div key={height} className="flex items-end gap-3">
              <span className="skeleton size-[30px] shrink-0 rounded-full" />
              <span className="skeleton w-[72%]" style={{ height }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <ol
            ref={listRef}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-16 pb-4"
            aria-live="polite"
          >
            {thread.map((message) => (
              <HelpBubble key={message.id} message={message} />
            ))}
            {typing && (
              <li className="flex gap-3" aria-label="Support is typing">
                <BotAvatar />
                <p className="flex items-center gap-1 rounded-[8px] bg-surface-2 px-3 py-3">
                  {TYPING_DOTS.map((dot) => (
                    <span
                      key={dot}
                      className="size-1.5 rounded-full bg-muted"
                      style={{
                        animation: `typing 1.2s ${dot * 0.15}s infinite`,
                      }}
                    />
                  ))}
                </p>
              </li>
            )}
          </ol>

          {topic ? (
            <form
              onSubmit={ask}
              className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-3"
            >
              <label htmlFor="help-input" className="sr-only">
                Message support
              </label>
              <input
                id="help-input"
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={topic.ai ? 'Ask a question' : 'Describe the issue'}
                className="h-10 flex-1 rounded-[10px] border border-line-strong px-3 text-[14px] outline-none placeholder:text-faint focus:border-brand"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                aria-label="Send"
                className="press grid size-10 place-items-center rounded-[10px] bg-brand text-white hover:bg-brand-strong disabled:bg-brand-faded"
              >
                <SendHorizontal size={17} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="shrink-0 border-t border-line px-4 pt-3 pb-4">
              <ul className="flex flex-wrap gap-x-[7px] gap-y-2">
                {HELP_TOPICS.map((option) => (
                  <li key={option.id}>
                    <button
                      type="button"
                      onClick={() => pickTopic(option)}
                      className="press flex h-8 items-center gap-1.5 rounded-[10px] border border-brand/70 px-2 text-[13px] text-ink hover:bg-brand-soft"
                    >
                      {option.ai && (
                        <Sparkles
                          size={13}
                          aria-hidden="true"
                          className="text-brand"
                        />
                      )}
                      {option.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <footer className="shrink-0 bg-surface-2/70 py-2 text-center text-[11px] text-muted">
        {CLASSROOM_BRAND.supportName}
      </footer>
    </dialog>
  )
}
