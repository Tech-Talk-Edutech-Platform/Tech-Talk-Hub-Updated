import type { ReactNode } from 'react'
import { PlayLinkButton } from '../ui/PlayLinkButton'

// A web address in a chat message: http(s)://… or www.…
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi
// Punctuation that usually ends the sentence rather than the link.
const TRAILING = /[.,;:!?'"\]}]+$/

/**
 * Drops sentence punctuation from the end of a link, and a closing bracket
 * unless it closes one inside the link, e.g. Wikipedia's …_(language).
 */
function trimLink(raw: string) {
  let link = raw
  for (;;) {
    const before = link
    link = link.replace(TRAILING, '')
    const opens = link.split('(').length
    const closes = link.split(')').length
    if (link.endsWith(')') && closes > opens) link = link.slice(0, -1)
    if (link === before) return link
  }
}

/** Turns a typed address into a link that opens safely in a new tab. */
function chatHref(raw: string): string | null {
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(withScheme)
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.href
      : null
  } catch {
    return null
  }
}

/**
 * Chat text with every web address clickable. Everything else stays plain
 * text, so nothing typed in chat can become markup.
 */
export function LinkifiedText({
  text,
  linkClassName,
  playClassName,
}: {
  text: string
  linkClassName: string
  /** Colours for "Play here" after YouTube and Drive links. */
  playClassName?: string
}) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index
    let raw = match[0]
    raw = trimLink(raw)
    const href = chatHref(raw)
    if (!href) continue
    if (start > last) parts.push(text.slice(last, start))
    parts.push(
      <a
        key={start}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClassName}
      >
        {raw}
      </a>,
      <PlayLinkButton
        key={`play-${start}`}
        href={href}
        className={playClassName}
      />,
    )
    last = start + raw.length
  }
  if (last < text.length) parts.push(text.slice(last))
  // Text runs need no key; each link is keyed by where it starts.
  return parts
}
