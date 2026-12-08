import { ExternalLink, Radio, X } from 'lucide-react'
import type { VideoEmbed } from '../../../lib/classroom/videoEmbed'

type VideoPlayerProps = {
  embed: VideoEmbed
  /** Who showed it to the room; null when this person opened it. */
  sharedBy: string | null
  /** Hosts only: show this video to everyone in the room. */
  onShare?: () => void
  /** The host is showing it to everyone. */
  sharing?: boolean
  onClose: () => void
}

/**
 * A YouTube video or Drive file playing over the stage, so the class stays
 * in the room. Each person streams it themselves; the call keeps running.
 */
export function VideoPlayer({
  embed,
  sharedBy,
  onShare,
  sharing = false,
  onClose,
}: VideoPlayerProps) {
  return (
    <div className="absolute inset-x-3 top-[64px] bottom-[92px] z-[6] grid place-items-center">
      <div className="pop flex max-h-full w-full max-w-[960px] flex-col overflow-hidden rounded-[10px] bg-black shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)]">
        <div className="flex items-center gap-2 bg-black/80 px-3 py-2 text-[13px] text-white">
          <span className="min-w-0 flex-1 truncate">
            {embed.source}
            {sharedBy && (
              <span className="text-white/70"> · shown by {sharedBy}</span>
            )}
            {sharing && (
              <span className="text-white/70"> · everyone sees this</span>
            )}
          </span>
          {onShare && !sharing && (
            <button
              type="button"
              onClick={onShare}
              className="press inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-brand px-2.5 font-medium hover:bg-brand-strong"
            >
              <Radio size={14} aria-hidden="true" />
              Show to everyone
            </button>
          )}
          <a
            href={embed.href}
            target="_blank"
            rel="noopener noreferrer"
            className="press inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 hover:bg-white/10"
          >
            Open on {embed.source}
            <ExternalLink size={13} aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label={sharing ? 'Stop showing the video' : 'Close the video'}
            className="press grid size-8 place-items-center rounded-[6px] hover:bg-white/10"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="aspect-video max-h-[calc(100dvh-240px)] w-full">
          <iframe
            src={embed.src}
            title={`${embed.source} video`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            // The frame is always YouTube's or Google's own origin (videoEmbed
            // allows nothing else), so scripts plus same-origin can't reach this
            // page; their players need both to play.
            // oxlint-disable-next-line react/iframe-missing-sandbox -- cross-origin video players only
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            className="size-full border-0"
          />
        </div>
      </div>
    </div>
  )
}
