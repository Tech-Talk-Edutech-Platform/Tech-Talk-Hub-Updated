import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { SendHorizontal, Sparkles, X } from 'lucide-react'
import {
  aiStatus,
  askClassroomAi,
  AiOffError,
  type AiTurn,
} from '../../../lib/classroom/ai'

const TYPING_DOTS = [0, 1, 2]

const STARTERS = [
  'My code doesn’t work. Where should I look?',
  'What does this block do?',
  'Give me a hint for the next step',
]

/**
 * The student's AI helper: hints and questions, never whole answers. Off
 * until the server has an Anthropic key; then it says so and points to the
 * tutor.
 */
export function StudentAiHelper({
  roomId,
  onClose,
}: {
  roomId: string
  onClose: () => void
}) {
  const status = useQuery({ queryKey: ['ai-status'], queryFn: aiStatus })
  const [turns, setTurns] = useState<AiTurn[]>([])
  const [draft, setDraft] = useState('')
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listRef = useRef<HTMLOListElement>(null)

  // Keep the newest reply (or the thinking dots) in view.
  const tail = thinking ? 'thinking' : turns.length
  useEffect(() => {
    const list = listRef.current
    if (list && tail) list.scrollTop = list.scrollHeight
  }, [tail])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const ask = async (text: string) => {
    const question = text.trim()
    if (!question || thinking) return
    const next: AiTurn[] = [...turns, { role: 'user', text: question }]
    setTurns(next)
    setDraft('')
    setError(null)
    setThinking(true)
    try {
      const answer = await askClassroomAi('student', roomId, next)
      setTurns((current) => [
        ...current,
        { role: 'assistant', text: answer.reply },
      ])
    } catch (caught) {
      setError(
        caught instanceof AiOffError
          ? 'The AI helper isn’t switched on yet. Ask your tutor in Chat.'
          : caught instanceof Error
            ? caught.message
            : 'Something went wrong. Try again.',
      )
    } finally {
      setThinking(false)
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void ask(draft)
  }

  const off = status.data === false

  return (
    <dialog
      open
      aria-label="AI helper"
      className="pop fixed right-5 bottom-24 z-50 flex h-[min(520px,calc(100dvh-8rem))] w-[360px] origin-bottom-right flex-col overflow-hidden rounded-[10px] bg-white text-ink shadow-[0_24px_64px_-16px_rgb(0_0_0/0.45)] max-sm:inset-x-3 max-sm:w-auto"
    >
      <header className="flex h-14 shrink-0 items-center gap-2.5 bg-brand px-3 text-white">
        <Sparkles size={18} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15.5px] leading-5 font-bold">AI helper</h2>
          <p className="text-[12px] leading-4 text-white/90">
            Hints to help you think, not the answers
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the AI helper"
          className="press grid size-8 place-items-center rounded-md hover:bg-white/15"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>

      <ol
        ref={listRef}
        aria-live="polite"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
      >
        {off ? (
          <li className="rounded-[8px] bg-surface-2 px-3 py-2.5 text-[14px] leading-5 text-ink-soft">
            The AI helper is coming soon. For now, ask your tutor in Chat or
            raise your hand.
          </li>
        ) : turns.length === 0 ? (
          <li className="space-y-2">
            <p className="text-[14px] leading-5 text-ink-soft">
              Stuck on your project? Ask me, and I’ll help you work it out.
            </p>
            {STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={() => void ask(starter)}
                className="press block w-full rounded-[10px] border border-brand/60 px-3 py-2 text-left text-[13.5px] hover:bg-brand-soft"
              >
                {starter}
              </button>
            ))}
          </li>
        ) : (
          turns.map((turn, index) => (
            <li
              // oxlint-disable-next-line react/no-array-index-key -- the conversation only grows; turns are never reordered
              key={index}
              className={`max-w-[88%] rounded-[8px] px-3 py-2 text-[14px] leading-5 whitespace-pre-wrap ${
                turn.role === 'user'
                  ? 'self-end bg-brand text-white'
                  : 'self-start bg-surface-2 text-ink'
              }`}
            >
              {turn.text}
            </li>
          ))
        )}
        {thinking && (
          <li
            className="flex items-center gap-1 self-start rounded-[8px] bg-surface-2 px-3 py-3"
            aria-label="The AI helper is thinking"
          >
            {TYPING_DOTS.map((dot) => (
              <span
                key={dot}
                className="size-1.5 rounded-full bg-muted"
                style={{ animation: `typing 1.2s ${dot * 0.15}s infinite` }}
              />
            ))}
          </li>
        )}
        {error && (
          <li role="alert" className="text-[13px] text-danger-ink">
            {error}
          </li>
        )}
      </ol>

      <form
        onSubmit={submit}
        className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-3"
      >
        <label htmlFor="student-ai-input" className="sr-only">
          Ask the AI helper
        </label>
        <input
          id="student-ai-input"
          value={draft}
          maxLength={2000}
          disabled={off}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={off ? 'Coming soon' : 'Ask for a hint'}
          className="h-10 flex-1 rounded-[10px] border border-line-strong px-3 text-[14px] outline-none placeholder:text-faint focus:border-brand disabled:bg-surface-2"
        />
        <button
          type="submit"
          disabled={off || !draft.trim() || thinking}
          aria-label="Send"
          className="press grid size-10 place-items-center rounded-[10px] bg-brand text-white hover:bg-brand-strong disabled:bg-brand-faded"
        >
          <SendHorizontal size={17} aria-hidden="true" />
        </button>
      </form>
    </dialog>
  )
}
