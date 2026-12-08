import { Sparkles } from 'lucide-react'
import { levelFor, useStudentXp, XP_SOURCES } from './xp'

const card =
  'rounded-[32px] border border-purple-200/60 bg-white/90 p-6 shadow-xl backdrop-blur-2xl md:p-8 dark:border-purple-500/25 dark:bg-white/5'

/** Student home: level, progress to the next one, and where the XP came from. */
export function XpCard({ studentId }: { studentId: string }) {
  const xp = useStudentXp(studentId)
  if (xp.isPending || xp.data === null) return null
  if (xp.isError) {
    return (
      <section className={card}>
        <p role="alert" className="text-sm font-medium text-red-600">
          {xp.error.message}
        </p>
      </section>
    )
  }
  const { total, bySource } = xp.data
  const level = levelFor(total)

  return (
    <section className={card} aria-labelledby="xp-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-purple-600 to-pink-500 text-lg font-black text-white tabular-nums">
            {level.level}
          </span>
          <div>
            <h2
              id="xp-title"
              className="text-xl font-black text-gray-900 dark:text-white"
            >
              Level {level.level} · {level.name}
            </h2>
            <p className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
              {total.toLocaleString()} XP
            </p>
          </div>
        </div>
        <Sparkles size={22} aria-hidden="true" className="text-purple-500" />
      </div>

      <div className="mt-5">
        <progress
          value={level.into}
          max={level.span}
          aria-label={`Progress to level ${level.level + 1}`}
          className="block h-3 w-full appearance-none overflow-hidden rounded-full bg-purple-100 dark:bg-purple-950/40 [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-purple-600 [&::-webkit-progress-bar]:bg-purple-100 dark:[&::-webkit-progress-bar]:bg-purple-950/40 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-gradient-to-r [&::-webkit-progress-value]:from-purple-600 [&::-webkit-progress-value]:to-pink-500"
        />
        <p className="mt-2 text-sm text-gray-600 tabular-nums dark:text-gray-300">
          {level.toNext.toLocaleString()} XP to level {level.level + 1}
        </p>
      </div>

      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {XP_SOURCES.map((source) => {
          const row = bySource[source.id] ?? { items: 0, xp: 0 }
          return (
            <li
              key={source.id}
              className="rounded-2xl border border-purple-100 bg-purple-50/40 px-3 py-2.5 dark:border-purple-500/20 dark:bg-purple-950/20"
            >
              <p className="text-xs font-bold text-gray-500 dark:text-gray-400">
                {source.label}
              </p>
              <p className="mt-0.5 text-lg font-black text-gray-900 tabular-nums dark:text-white">
                {row.xp.toLocaleString()} XP
              </p>
              <p className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
                {row.items} · {source.each}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** A compact "Level 3 · Coder · 420 XP" for staff screens. */
export function LevelChip({ studentId }: { studentId: string }) {
  const xp = useStudentXp(studentId)
  if (!xp.data) return null
  const level = levelFor(xp.data.total)
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-purple-800 tabular-nums dark:bg-purple-500/15 dark:text-purple-200">
      <Sparkles size={12} aria-hidden="true" />
      Level {level.level} · {level.name} · {xp.data.total.toLocaleString()} XP
    </span>
  )
}
