import { Copy, ExternalLink } from 'lucide-react'
import type { VideoPlatform } from '../../../types/classroom'
import { toast } from '../../../lib/classroom/toast'

type ExternalPlatformNoticeProps = {
  platform: VideoPlatform
  /** The meeting link the tutor pasted. */
  url: string | null
  /** Hosts only: bring the class back to this room. */
  onSwitchBack?: () => void
}

/** Shown in the room while the class runs on another video platform. */
export function ExternalPlatformNotice({
  platform,
  url,
  onSwitchBack,
}: ExternalPlatformNoticeProps) {
  const host = Boolean(onSwitchBack)
  const copy = () => {
    if (!url) return
    navigator.clipboard.writeText(url).then(
      () => toast('Meeting link copied'),
      () => toast('Couldn’t copy. Select the link and copy it.'),
    )
  }
  return (
    <div className="absolute inset-0 z-[5] grid place-items-center p-6">
      <div className="pop w-full max-w-[420px] rounded-[8px] bg-white p-7 text-center shadow-[0_24px_60px_-20px_rgb(0_0_0/0.5)]">
        <h2 className="text-[19px] font-semibold text-ink">
          This class is on {platform.label}
        </h2>
        <p className="mt-2 text-[14.5px] leading-[22px] text-ink-soft">
          {host
            ? `You moved this class to ${platform.label}. Everyone here has a button to join you. Switch back to use this room again.`
            : `Your tutor moved this class to ${platform.label}. Join them there, and keep this tab open in case the class comes back here.`}
        </p>
        {url && (
          <p className="mt-3 truncate text-[13px] text-muted" title={url}>
            {url}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="press inline-flex h-10 items-center gap-2 rounded-[8px] bg-brand px-4 text-[14.5px] font-medium text-white hover:bg-brand-strong"
            >
              {host ? `Open ${platform.label}` : `Join on ${platform.label}`}
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          )}
          {url && host && (
            <button
              type="button"
              onClick={copy}
              className="press inline-flex h-10 items-center gap-2 rounded-[8px] border border-line-strong px-4 text-[14.5px] font-medium text-ink hover:bg-surface-2"
            >
              <Copy size={15} aria-hidden="true" />
              Copy link
            </button>
          )}
          {onSwitchBack && (
            <button
              type="button"
              onClick={onSwitchBack}
              className="press h-10 rounded-[8px] border border-line-strong px-4 text-[14.5px] font-medium text-ink hover:bg-surface-2"
            >
              Back to this room
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
