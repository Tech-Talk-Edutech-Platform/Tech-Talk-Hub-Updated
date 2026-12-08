import type { CSSProperties } from 'react'
import type { BadgeAnnouncement } from '../../../types/classroom'
import { BadgeMedal } from '../ui/BadgeMedal'

type BadgeCelebrationProps = { award: BadgeAnnouncement | null }

const CONFETTI_COLOURS = [
  '#ec4899', // pink
  '#8b5cf6', // purple
  '#facc15', // yellow
  '#22d3ee', // cyan
  '#4ade80', // green
  '#fb923c', // orange
]
const PIECES = 90

/** Inline style with the custom properties the confetti animation reads. */
type ConfettiStyle = CSSProperties & Record<`--${string}`, string>

/** The same award always throws the same confetti (no randomness in render). */
function seeded(text: string) {
  let seed = 0
  for (const char of text) seed = (seed * 31 + char.charCodeAt(0)) | 0
  seed = Math.abs(seed) || 1
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

function confetti(id: string) {
  const random = seeded(id)
  return Array.from({ length: PIECES }, (_, i) => {
    const wide = random() > 0.5
    const style: ConfettiStyle = {
      '--x': `${(random() * 100).toFixed(1)}%`,
      '--w': `${wide ? 10 : 6}px`,
      '--h': `${wide ? 6 : 12}px`,
      '--c': CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
      '--delay': `${Math.round(random() * 700)}ms`,
      '--d': `${Math.round(2200 + random() * 1100)}ms`,
      '--drift': `${Math.round((random() - 0.5) * 160)}px`,
      '--spin': `${Math.round((random() - 0.5) * 1440)}deg`,
    }
    return { key: i, style, round: random() > 0.8 }
  })
}

/**
 * The medal pops in at the top of the room for everyone when the teacher gives
 * a badge, with confetti falling across the stage. Decorative motion only;
 * the toast below carries the words. Reduced motion: no confetti.
 */
export function BadgeCelebration({ award }: BadgeCelebrationProps) {
  if (!award) return null
  return (
    <>
      <div
        key={`confetti-${award.id}`}
        aria-hidden="true"
        className="confetti pointer-events-none absolute inset-0 z-20 overflow-hidden"
      >
        {confetti(award.id).map((piece) => (
          <span
            key={piece.key}
            className={`confetti-piece ${piece.round ? 'rounded-full' : 'rounded-[2px]'}`}
            style={piece.style}
          />
        ))}
      </div>
      <div
        key={award.id}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[18%] z-20 flex justify-center px-4"
      >
        <div className="badge-celebrate flex flex-col items-center rounded-[20px] bg-white/95 px-6 pt-3 pb-4 shadow-[0_24px_60px_-20px_rgb(15_23_42/0.6)] backdrop-blur-sm">
          <BadgeMedal icon={award.icon} ornament={award.ornament} size={132} />
          <p className="-mt-1 text-[13px] font-medium text-muted">
            {award.studentName} earned
          </p>
          <p className="text-[18px] leading-6 font-bold text-ink">
            {award.name}
          </p>
          <p className="mt-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[12.5px] font-bold text-brand tabular-nums">
            +50 XP
          </p>
        </div>
      </div>
    </>
  )
}
