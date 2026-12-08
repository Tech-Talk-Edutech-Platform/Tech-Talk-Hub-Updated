import type { ReactNode } from 'react'
import { Award, CalendarDays, GraduationCap, Sparkles } from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { BadgeMedal } from '../../components/classroom/ui/BadgeMedal'
import { asBadgeIcon } from '../../lib/classroom/repository'
import { levelFor } from '../xp/xp'
import type { PublicProfile } from './types'

const PROGRESS_TEXT = {
  beginner: 'Beginner',
  developing: 'Developing',
  confident: 'Confident',
  advanced: 'Advanced',
} as const

const monthText = (value: string | null) => {
  if (!value) return null
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return null
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

const dateText = (value: string | null) =>
  value
    ? new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
        undefined,
        { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
      )
    : null

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-black tracking-wide text-slate-500 uppercase dark:text-slate-400">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Chips({ items, tone }: { items: string[]; tone: 'pink' | 'indigo' }) {
  const colour =
    tone === 'pink'
      ? 'bg-pink-50 text-pink-700 dark:bg-pink-500/10 dark:text-pink-300'
      : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300'
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className={`rounded-full px-3 py-1 text-sm font-bold ${colour}`}
        >
          {item}
        </li>
      ))}
    </ul>
  )
}

/**
 * A student's profile as the public sees it: what they wrote, plus what they
 * earned here (level, badges, certificates), which they can't type in.
 */
export function ProfileCard({
  profile,
  footer,
}: {
  profile: PublicProfile
  footer?: ReactNode
}) {
  const level = levelFor(profile.xp)
  const since = monthText(profile.member_since)
  return (
    <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-slate-900">
      <div className="h-24 bg-linear-to-r from-pink-500 via-purple-500 to-indigo-500" />
      <div className="space-y-6 p-5 sm:p-7">
        <div className="-mt-16 flex flex-wrap items-end gap-4">
          <div className="rounded-full bg-white p-1 dark:bg-slate-900">
            <Avatar
              name={profile.display_name}
              src={profile.avatar_url}
              userRole="student"
              size={88}
            />
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="text-2xl font-black break-words text-slate-900 dark:text-white">
              {profile.display_name}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Young coder at Tech Talk Hub
            </p>
          </div>
        </div>

        <ul className="flex flex-wrap gap-2 text-sm">
          <li className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 font-bold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <Sparkles size={14} aria-hidden /> Level {level.level} ·{' '}
            {level.name}
          </li>
          {profile.level && (
            <li className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
              <GraduationCap size={14} aria-hidden />{' '}
              {PROGRESS_TEXT[profile.level]}
            </li>
          )}
          {profile.programme && (
            <li className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
              {profile.programme}
            </li>
          )}
          {since && (
            <li className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
              <CalendarDays size={14} aria-hidden /> Learning since {since}
            </li>
          )}
        </ul>

        {profile.bio && (
          <p className="text-base leading-7 whitespace-pre-line text-slate-700 dark:text-slate-200">
            {profile.bio}
          </p>
        )}

        {profile.interests.length > 0 && (
          <Section title="Interests">
            <Chips items={profile.interests} tone="pink" />
          </Section>
        )}
        {profile.skills.length > 0 && (
          <Section title="Skills">
            <Chips items={profile.skills} tone="indigo" />
          </Section>
        )}

        {profile.badges.length > 0 && (
          <Section title="Badges">
            <ul className="flex flex-wrap gap-3">
              {profile.badges.map((badge) => (
                <li
                  key={badge.name}
                  className="flex w-24 flex-col items-center text-center"
                >
                  <BadgeMedal
                    icon={asBadgeIcon(badge.icon ?? '')}
                    ornament="none"
                    size={56}
                  />
                  <span className="mt-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    {badge.name}
                    {badge.count > 1 && (
                      <span className="text-slate-500"> ×{badge.count}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {profile.certificates.length > 0 && (
          <Section title="Certificates">
            <ul className="space-y-2">
              {profile.certificates.map((certificate) => (
                <li
                  key={`${certificate.title}-${certificate.course}-${certificate.date}-${certificate.label}`}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10"
                >
                  <Award
                    size={20}
                    className="mt-0.5 shrink-0 text-amber-500"
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white">
                      {certificate.title ?? certificate.course ?? 'Certificate'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {[certificate.label, dateText(certificate.date)]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {footer}
      </div>
    </article>
  )
}
