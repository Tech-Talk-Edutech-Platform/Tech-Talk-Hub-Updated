import { useEffect } from 'react'

/**
 * Title for a page that is shared by link but kept out of search: students'
 * profiles and the consent page (robots.txt disallows them too).
 */
export function usePrivatePageMeta(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = title ? `${title} · Tech Talk Hub` : 'Tech Talk Hub'
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex,nofollow'
    document.head.append(meta)
    return () => {
      document.title = previous
      meta.remove()
    }
  }, [title])
}
