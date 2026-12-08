import { createContext, useContext } from 'react'

export type VideoEmbed = {
  /** The player address for an iframe. */
  src: string
  /** The link as shared, for "Open on YouTube". */
  href: string
  source: 'YouTube' | 'Google Drive'
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
])
const VIDEO_ID = /^[\w-]{11}$/
const DRIVE_ID = /^[\w-]{10,}$/

/** "1h2m3s", "90s" or "90" → seconds. */
function startSeconds(value: string | null): number {
  if (!value) return 0
  if (/^\d+$/.test(value)) return Number(value)
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value)
  if (!match) return 0
  const [, h = '0', m = '0', s = '0'] = match
  return Number(h) * 3600 + Number(m) * 60 + Number(s)
}

function youtubeId(url: URL): string | null {
  const host = url.hostname.toLowerCase()
  if (!YOUTUBE_HOSTS.has(host)) return null
  if (host === 'youtu.be') return url.pathname.split('/')[1] ?? null
  if (url.pathname === '/watch') return url.searchParams.get('v')
  const [, kind, id] = url.pathname.split('/')
  return kind && ['embed', 'shorts', 'live', 'v'].includes(kind)
    ? (id ?? null)
    : null
}

function driveId(url: URL): string | null {
  const host = url.hostname.toLowerCase()
  if (host !== 'drive.google.com') return null
  const file = /^\/file\/d\/([^/]+)/.exec(url.pathname)
  if (file) return file[1] ?? null
  if (url.pathname === '/open' || url.pathname === '/uc')
    return url.searchParams.get('id')
  return null
}

/**
 * The in-platform player for a YouTube video or a Google Drive file, or null
 * for any other link. Only these two sites can ever be framed.
 */
export function videoEmbed(link: string): VideoEmbed | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null

  const video = youtubeId(url)
  if (video && VIDEO_ID.test(video)) {
    const start = startSeconds(
      url.searchParams.get('t') ?? url.searchParams.get('start'),
    )
    const params = new URLSearchParams({ rel: '0', modestbranding: '1' })
    if (start > 0) params.set('start', String(start))
    return {
      src: `https://www.youtube-nocookie.com/embed/${video}?${params}`,
      href: url.href,
      source: 'YouTube',
    }
  }

  const file = driveId(url)
  if (file && DRIVE_ID.test(file)) {
    return {
      src: `https://drive.google.com/file/d/${file}/preview`,
      href: url.href,
      source: 'Google Drive',
    }
  }
  return null
}

/** Opens a link in the room's player; absent outside the classroom. */
export const PlayLinkContext = createContext<
  ((embed: VideoEmbed) => void) | null
>(null)

export const usePlayLink = () => useContext(PlayLinkContext)
