import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { ArrowRight, CalendarClock, Check, Globe2, X, Zap } from 'lucide-react'
import { toast } from 'react-hot-toast'

import { TimeZoneSelect } from '../../components/TimeZoneSelect'
import { useNow } from '../../hooks/useNow'
import {
  browserTimeZone,
  clockIn,
  dateTimeIn,
  isTimeZone,
  sameClock,
  zonedParts,
  zoneFromPhone,
  zonePlace,
} from '../../lib/timeZones'
import { useUnavailablePeriods } from '../availability/api'
import type { UnavailablePeriod } from '../availability/tutorStatus'
import { BookingComplete } from './BookingComplete'
import { parentAlreadyMessaged } from './bookings'
import { eyebrowClass, stepHeadingClass } from './bookingStyles'
import {
  categoryForGrade,
  GRADE_CATEGORIES,
  gradeRange,
} from './gradeCategories'
import { formatPhone } from './phone'
import { problemText, useSalesData } from './salesDataContext'
import {
  StudentDetailsDialog,
  type BookingSession,
} from './StudentDetailsDialog'
import { draftFor, EMPTY_DRAFT, type StudentDraft } from './studentDraft'
import { InviteRequestError } from './trialInvites'
import { NOTICE_MS, TutorSlotCalendar } from './TutorSlotCalendar'
import type { GradeCategoryId, Lead, TrialBooking, TrialSlot } from './types'
import { Initials } from './ui'

const STEPS = ['Pick a free slot', 'Student details'] as const

type ProgramFilter = GradeCategoryId | 'all'

const msOf = (iso: string) => new Date(iso).getTime()

const NO_PERIODS: readonly UnavailablePeriod[] = []

/**
 * The family's zone to start from: the one saved on the parent, else their
 * phone's country (when it has one zone), else the rep's own.
 */
function familyZoneFor(lead: Lead | null, fallback: string): string {
  if (isTimeZone(lead?.timeZone)) return lead.timeZone
  return zoneFromPhone(lead?.phone) ?? fallback
}

/**
 * Free slot → student. The rep sees the tutors' calendars the way the tutors
 * see theirs (open slots empty, booked sessions filled in) and clicks a free
 * slot: a trial only goes where a tutor opened time, and never on a tutor
 * who set themselves unavailable. Booking puts the trial in that slot (with
 * the classroom link), emails the family and queues their WhatsApp
 * confirmation.
 */
export function BookTrialWizard({
  salesRepId,
  initialLeadId = null,
}: {
  salesRepId: string | null
  /** Book for this parent (from the parents list or the trial queue). */
  initialLeadId?: string | null
}) {
  const data = useSalesData()
  const now = useNow(60_000)
  const [viewerZone] = useState(browserTimeZone)
  const [draft, setDraft] = useState<StudentDraft>(() =>
    draftFor(data.leads, data.bookings, initialLeadId),
  )
  // A rebooking starts on the student's program; otherwise every tutor shows.
  const [program, setProgram] = useState<ProgramFilter>(
    () => draft.program ?? categoryForGrade(draft.grade)?.id ?? 'all',
  )
  // A website parent arrives with the time they asked for: the calendar
  // opens on that day.
  const [opening] = useState(() => {
    const lead = data.leads.find((c) => c.id === initialLeadId) ?? null
    const asked = lead?.requestedStart ? msOf(lead.requestedStart) : NaN
    return {
      zone: familyZoneFor(lead, viewerZone),
      focus: asked > Date.now() ? asked : null,
    }
  })
  const [zone, setZone] = useState(opening.zone)
  const [focusMs, setFocusMs] = useState<number | null>(opening.focus)
  const [picked, setPicked] = useState<TrialSlot | null>(null)
  const [booked, setBooked] = useState<TrialBooking | null>(null)
  const [inviteSending, setInviteSending] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  // The preview's tutors are always available.
  const periodsQuery = useUnavailablePeriods('all', !data.isDemo)
  const periods = periodsQuery.data ?? NO_PERIODS

  const lead = data.leads.find((c) => c.id === draft.leadId) ?? null

  const mentors = useMemo(
    () =>
      program === 'all'
        ? data.mentors
        : data.mentors.filter((mentor) => mentor.categories.includes(program)),
    [data.mentors, program],
  )

  const trialTitles = useMemo(
    () =>
      new Map(
        data.bookings.map((booking) => [
          booking.id,
          `Trial: ${booking.studentName}`,
        ]),
      ),
    [data.bookings],
  )

  /** The soonest open slot with a tutor for the program. */
  const soonest = useMemo(() => {
    const ids = new Set(mentors.map((mentor) => mentor.id))
    return (
      data.slots
        .filter(
          (slot) =>
            !slot.bookingId &&
            ids.has(slot.mentorId) &&
            msOf(slot.start) > now + NOTICE_MS,
        )
        .toSorted((a, b) => msOf(a.start) - msOf(b.start))[0] ?? null
    )
  }, [data.slots, mentors, now])

  const mentor = picked
    ? data.mentors.find((candidate) => candidate.id === picked.mentorId)
    : undefined
  const mentorName = (id: string) =>
    data.mentors.find((candidate) => candidate.id === id)?.name ?? 'a tutor'

  const session: BookingSession | null = picked
    ? {
        start: picked.start,
        end: picked.end,
        slotId: picked.id,
        timeZone: zone,
      }
    : null

  // The time a website parent asked for, while it's still to come.
  const asked =
    lead?.requestedStart && msOf(lead.requestedStart) > now
      ? msOf(lead.requestedStart)
      : null

  // Each new stage takes focus (and scrolls into view) at its heading.
  const stage = booked ? 'done' : 'calendar'
  const shownStage = useRef(stage)
  useEffect(() => {
    if (shownStage.current === stage) return
    shownStage.current = stage
    headingRef.current?.focus()
  }, [stage])

  const step = booked ? STEPS.length : picked ? 1 : 0

  const onBooked = (booking: TrialBooking) => {
    setBooked(booking)
    setPicked(null)
    toast.success(`Trial booked with ${mentorName(booking.mentorId)}.`)
    if (booking.classroomCode && booking.parentEmail.trim()) {
      void emailClassLink(booking)
    }
  }

  // The parent gets the classroom link straight away. Failures show on the
  // booking with a "Try again"; a 409 means it's already on its way.
  const emailClassLink = async (booking: TrialBooking) => {
    setInviteSending(true)
    try {
      const result = await data.sendInvite(booking.id)
      if (result.status === 'failed') {
        toast.error(
          `The class link email didn’t send${result.error ? `: ${result.error}` : '.'}`,
        )
      }
    } catch (error) {
      if (!(error instanceof InviteRequestError && error.status === 409)) {
        toast.error(problemText(error, 'The class link email didn’t send.'))
      }
    } finally {
      setInviteSending(false)
    }
  }

  const reset = () => {
    setDraft(EMPTY_DRAFT)
    setProgram('all')
    setZone(viewerZone)
    setFocusMs(null)
    setPicked(null)
    setBooked(null)
  }

  // Booked by mistake: take it straight back off the calendar (a soft delete,
  // kept under "Removed") and return to that week, keeping the details.
  const undo = async (booking: TrialBooking) => {
    const emailed =
      data.bookings.find((candidate) => candidate.id === booking.id)
        ?.inviteEmail.status === 'sent'
    const messaged = emailed || parentAlreadyMessaged(booking, data.messages)
    try {
      await data.removeBooking(booking.id, {
        reason: 'mistake',
        note: 'Undone straight after booking.',
        byRepId: salesRepId,
      })
    } catch (error) {
      toast.error(problemText(error, 'Couldn’t undo the booking.'))
      return
    }
    setBooked(null)
    setFocusMs(msOf(booking.start))
    toast(
      messaged
        ? `Booking undone. The parent already had the ${emailed ? 'class link email' : 'confirmation'}, so let them know on WhatsApp.`
        : 'Booking undone. The slot is free again and the WhatsApp confirmation won’t be sent.',
      { duration: 6000 },
    )
  }

  return (
    <div className="overflow-hidden rounded-[28px] border border-orange-100/80 bg-[#fbf7f5] dark:border-white/10 dark:bg-slate-950/40">
      <header className="relative px-4 pt-8 pb-6 text-center sm:px-8 sm:pt-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_0%,rgba(251,146,60,0.16),transparent_45%),radial-gradient(circle_at_88%_8%,rgba(167,139,250,0.18),transparent_45%)]"
        />
        <div className="relative">
          <p className={eyebrowClass}>Coding trial bookings</p>
          <h2 className="mt-3 text-[32px] leading-[1.05] font-black tracking-tight text-balance sm:text-5xl">
            <span className="text-fuchsia-900 dark:text-white">
              Great learning{' '}
            </span>
            <span className="bg-linear-to-r from-orange-600 via-pink-500 to-violet-700 bg-clip-text text-transparent dark:from-orange-300 dark:via-pink-300 dark:to-violet-300">
              starts here.
            </span>
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-slate-600 sm:text-base dark:text-slate-300">
            Pick a tutor’s free slot on their calendar and get the student
            booked in minutes.
          </p>
          <Steps current={step} />
        </div>
      </header>

      <div className="px-2 pb-2 sm:px-6 sm:pb-6">
        {lead && !booked && (
          <ParentBanner lead={lead} onClear={() => setDraft(EMPTY_DRAFT)} />
        )}
        <section className="rounded-3xl border border-slate-200/70 bg-white p-4 shadow-[0_24px_60px_-36px_rgba(88,28,135,0.4)] sm:p-8 dark:border-white/10 dark:bg-slate-900 dark:shadow-none">
          {booked ? (
            <BookingComplete
              booking={booked}
              inviteSending={inviteSending}
              headingRef={headingRef}
              onBookAnother={reset}
              onUndo={() => void undo(booked)}
            />
          ) : (
            <SlotStage
              headingRef={headingRef}
              program={program}
              onProgram={setProgram}
              zone={zone}
              onZone={setZone}
              viewerZone={viewerZone}
              now={now}
              asked={asked}
              askedBy={lead?.parentName ?? ''}
              soonest={soonest}
              soonestTutor={soonest ? mentorName(soonest.mentorId) : ''}
              onSoonest={setPicked}
            >
              <TutorSlotCalendar
                mentors={mentors}
                slots={data.slots}
                classes={data.tutorClasses}
                trialTitles={trialTitles}
                periods={periods}
                now={now}
                familyZone={zone}
                viewerZone={viewerZone}
                focusMs={focusMs}
                onPick={setPicked}
              />
            </SlotStage>
          )}
        </section>
      </div>

      {session && mentor && !booked && (
        <StudentDetailsDialog
          session={session}
          mentor={mentor}
          draft={draft}
          onDraftChange={setDraft}
          salesRepId={salesRepId}
          onClose={() => setPicked(null)}
          onBooked={onBooked}
        />
      )}
    </div>
  )
}

function Steps({ current }: { current: number }) {
  return (
    <ol
      aria-label="Booking progress"
      className="mt-7 flex items-center justify-center gap-2 sm:gap-3"
    >
      {STEPS.map((label, index) => {
        const done = index < current
        const active = index === current
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className="flex items-center gap-2 sm:gap-3"
          >
            {index > 0 && (
              <span
                aria-hidden
                className={`h-px w-5 sm:w-10 ${
                  done || active
                    ? 'bg-violet-900/40 dark:bg-violet-300/50'
                    : 'bg-slate-300 dark:bg-white/15'
                }`}
              />
            )}
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-black transition-colors duration-300 ${
                done || active
                  ? 'bg-violet-900 text-white dark:bg-violet-300 dark:text-slate-950'
                  : 'bg-slate-200/80 text-slate-500 dark:bg-white/10 dark:text-slate-400'
              } ${active ? 'ring-4 ring-violet-900/10 dark:ring-violet-300/20' : ''}`}
            >
              {done ? (
                <Check size={14} strokeWidth={3} aria-hidden />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={`text-xs font-bold ${active ? 'inline' : 'hidden sm:inline'} ${
                done || active
                  ? 'text-violet-950 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {label}
              {done && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function ParentBanner({ lead, onClear }: { lead: Lead; onClear: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-3 rounded-2xl border border-violet-200/70 bg-white/70 px-4 py-2.5 dark:border-violet-400/20 dark:bg-white/5">
      <Initials name={lead.parentName} size={30} />
      <p className="min-w-0 flex-1 truncate text-sm text-slate-600 dark:text-slate-300">
        Booking for{' '}
        <strong className="font-extrabold text-slate-900 dark:text-white">
          {lead.parentName}
        </strong>
        <span className="tabular-nums"> · {formatPhone(lead.phone)}</span>
      </p>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <X size={14} aria-hidden /> Someone else
      </button>
    </div>
  )
}

function StepHeading({
  eyebrow,
  title,
  subtitle,
  headingRef,
}: {
  eyebrow: string
  title: string
  subtitle: string
  headingRef: RefObject<HTMLHeadingElement>
}) {
  return (
    <div>
      <p className={eyebrowClass}>{eyebrow}</p>
      <h3 ref={headingRef} tabIndex={-1} className={`mt-2 ${stepHeadingClass}`}>
        {title}
      </h3>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {subtitle}
      </p>
    </div>
  )
}

const PROGRAM_OPTIONS: { id: ProgramFilter; label: string; grades: string }[] =
  [
    { id: 'all', label: 'All programs', grades: 'K–12' },
    ...GRADE_CATEGORIES.map((category) => ({
      id: category.id,
      label: category.label,
      grades: gradeRange(category),
    })),
  ]

/** Narrows the tutors to those who teach the student's program. */
function ProgramFilterChips({
  value,
  onChange,
}: {
  value: ProgramFilter
  onChange: (program: ProgramFilter) => void
}) {
  return (
    <fieldset className="mt-6 min-w-0">
      <legend className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">
        Who’s the trial for?
      </legend>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {PROGRAM_OPTIONS.map((option) => {
          const active = value === option.id
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                active
                  ? 'border-violet-900 bg-violet-900 text-white dark:border-violet-300 dark:bg-violet-300 dark:text-slate-950'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:text-violet-900 dark:border-white/10 dark:bg-transparent dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {option.label}{' '}
              <span className={active ? 'opacity-70' : 'text-slate-400'}>
                · {option.grades}
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function SlotStage({
  headingRef,
  program,
  onProgram,
  zone,
  onZone,
  viewerZone,
  now,
  asked,
  askedBy,
  soonest,
  soonestTutor,
  onSoonest,
  children,
}: {
  headingRef: RefObject<HTMLHeadingElement>
  program: ProgramFilter
  onProgram: (program: ProgramFilter) => void
  zone: string
  onZone: (zone: string) => void
  viewerZone: string
  now: number
  /** The time a website parent asked for, if any. */
  asked: number | null
  askedBy: string
  soonest: TrialSlot | null
  soonestTutor: string
  onSoonest: (slot: TrialSlot) => void
  /** The tutors' calendar. */
  children: ReactNode
}) {
  const showYours = !sameClock(now, zone, viewerZone)
  const nowThere = zonedParts(now, zone)

  return (
    <>
      <StepHeading
        headingRef={headingRef}
        eyebrow="Step 01"
        title="Pick a free slot"
        subtitle="Empty boxes are the hours tutors opened: click one to book it. Filled boxes are already booked."
      />
      <ProgramFilterChips value={program} onChange={onProgram} />

      <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,22rem)_1fr] sm:items-end">
        <div className="min-w-0">
          <label
            htmlFor="family-zone"
            className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400"
          >
            <Globe2 size={14} aria-hidden /> Family’s time zone
          </label>
          <TimeZoneSelect
            id="family-zone"
            value={zone}
            onChange={onZone}
            aria-describedby="family-zone-now"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 focus:border-violet-400 focus:ring-2 focus:ring-violet-200 focus:outline-none dark:border-white/10 dark:bg-slate-950 dark:text-white dark:focus:ring-violet-500/30"
          />
        </div>
        <p
          id="family-zone-now"
          className="pb-2.5 text-xs text-slate-500 dark:text-slate-400"
        >
          It’s{' '}
          <strong className="font-extrabold text-slate-800 tabular-nums dark:text-white">
            {clockIn(now, zone)}
          </strong>{' '}
          {nowThere.hour < 5 ? 'at night ' : ''}in {zonePlace(zone)} now
          {showYours ? ` (${clockIn(now, viewerZone)} for you)` : ''}.
        </p>
      </div>

      {asked !== null && (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-100">
          <CalendarClock size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            {askedBy || 'The parent'} asked for{' '}
            <strong className="font-extrabold">
              {dateTimeIn(asked, zone)}
            </strong>{' '}
            ({zonePlace(zone)}) on the website. Pick a free slot at or near that
            time.
          </span>
        </p>
      )}

      {children}

      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-violet-50/80 px-4 py-3 text-sm text-slate-600 dark:bg-white/5 dark:text-slate-300">
        <Zap size={16} className="shrink-0 text-orange-500" aria-hidden />
        {soonest ? (
          <>
            <span className="min-w-0 flex-1">
              Soonest free slot:{' '}
              <strong className="font-extrabold text-slate-900 dark:text-white">
                {dateTimeIn(soonest.start, zone)}
              </strong>{' '}
              ({zonePlace(zone)}) with {soonestTutor}
            </span>
            <button
              type="button"
              onClick={() => onSoonest(soonest)}
              className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 font-extrabold text-violet-800 transition-colors hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-white/10"
            >
              Book it <ArrowRight size={14} aria-hidden />
            </button>
          </>
        ) : (
          <span className="min-w-0 flex-1">
            No free slots coming up
            {program === 'all' ? '' : ' for this program'}. Ask a tutor to open
            slots on their calendar.
          </span>
        )}
      </div>
    </>
  )
}
