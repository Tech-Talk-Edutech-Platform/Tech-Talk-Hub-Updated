import { LayoutDashboard } from 'lucide-react'
import { formatElapsed } from '../../lib/classroom/time'
import type { ClassEndInfo } from '../../types/classroom'
import { BrandMark } from './brand/BrandMark'
import { Toaster } from './ui/Toaster'

type ClassEndedProps = {
  info: ClassEndInfo
  /** Show the rejoin / start-again button. */
  canRejoin?: boolean
  onRejoin: () => void
  /** The signed-in person's dashboard; guests and parents have none. */
  dashboardHref?: string | null
}

function endDetail(info: ClassEndInfo) {
  if (info.reason === 'left') {
    return 'The class is still running for everyone else.'
  }
  return info.by
    ? `${info.by} ended the class.`
    : 'The room is closed for everyone.'
}

/** After End class (or Leave room). Keeps the room's ground so the change reads as the same place. */
export function ClassEnded({
  info,
  canRejoin = true,
  onRejoin,
  dashboardHref = null,
}: ClassEndedProps) {
  const left = info.reason === 'left'

  return (
    <main
      data-surface="stage"
      className="relative grid h-dvh place-items-center overflow-hidden bg-stage bg-[url(/stage-bg.svg)] bg-cover bg-bottom p-4"
    >
      <div className="pop w-full max-w-[400px] rounded-[8px] bg-white p-8 text-center shadow-[0_24px_60px_-20px_rgb(0_0_0/0.5)]">
        <BrandMark size={44} className="mx-auto" />
        <h1 className="mt-5 text-[22px] font-semibold text-ink">
          {left ? 'You left the room' : 'Class ended'}
        </h1>
        <p className="mt-1.5 text-[15px] text-ink-soft">{endDetail(info)}</p>
        {!left && (
          <p className="mt-4 text-[14px] text-muted">
            {'Duration '}
            <span className="font-semibold text-ink tabular-nums">
              {formatElapsed(info.elapsedMs)}
            </span>
          </p>
        )}
        <div className="mt-7 space-y-2.5">
          {dashboardHref && (
            // A full page load: the dashboard is a different app shell.
            <a
              href={dashboardHref}
              className="press flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-brand text-[15px] font-medium text-white hover:bg-brand-strong"
            >
              <LayoutDashboard size={17} strokeWidth={2} aria-hidden="true" />
              Back to dashboard
            </a>
          )}
          {canRejoin && (
            <button
              type="button"
              onClick={onRejoin}
              className={`press h-10 w-full rounded-[8px] text-[15px] font-medium ${
                dashboardHref
                  ? 'border border-line-strong bg-white text-ink hover:bg-surface-2'
                  : 'bg-brand text-white hover:bg-brand-strong'
              }`}
            >
              {left ? 'Rejoin the room' : 'Start a new class'}
            </button>
          )}
        </div>
      </div>
      <Toaster className="bottom-10" />
    </main>
  )
}
