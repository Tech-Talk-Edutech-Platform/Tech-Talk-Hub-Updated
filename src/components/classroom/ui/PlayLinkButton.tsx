import { Play } from 'lucide-react'
import { usePlayLink, videoEmbed } from '../../../lib/classroom/videoEmbed'

/**
 * "Play here" next to a YouTube or Google Drive link, in the classroom only.
 * Other links, and links outside the room, show nothing.
 */
export function PlayLinkButton({
  href,
  className = 'text-brand hover:bg-brand/10',
}: {
  href: string
  className?: string
}) {
  const play = usePlayLink()
  const embed = play ? videoEmbed(href) : null
  if (!play || !embed) return null
  return (
    <button
      type="button"
      onClick={() => play(embed)}
      className={`press ml-1 inline-flex h-6 items-center gap-1 rounded-full px-2 align-middle text-[12px] font-semibold ${className}`}
    >
      <Play size={11} fill="currentColor" aria-hidden="true" />
      Play here
    </button>
  )
}
