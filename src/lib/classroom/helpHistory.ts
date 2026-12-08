import type { HelpMessage, HelpTopic } from '../../types/classroom'

/** A Need help conversation, kept on this device so Back can list it. */
export type HelpConversation = {
  id: string
  topicId: HelpTopic['id']
  topicLabel: string
  updatedAt: number
  messages: HelpMessage[]
}

const KEEP = 20

function isMessage(value: unknown): value is HelpMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'from' in value &&
    (value.from === 'bot' || value.from === 'me') &&
    'text' in value &&
    typeof value.text === 'string' &&
    'at' in value &&
    typeof value.at === 'number'
  )
}

function isConversation(
  value: unknown,
  topics: readonly HelpTopic[],
): value is HelpConversation {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'topicId' in value &&
    topics.some((topic) => topic.id === value.topicId) &&
    'topicLabel' in value &&
    typeof value.topicLabel === 'string' &&
    'updatedAt' in value &&
    typeof value.updatedAt === 'number' &&
    'messages' in value &&
    Array.isArray(value.messages) &&
    value.messages.every(isMessage)
  )
}

/** Past conversations, newest first. */
export function loadHelpHistory(
  key: string,
  topics: readonly HelpTopic[],
): HelpConversation[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(saved)
      ? saved.filter((item) => isConversation(item, topics))
      : []
  } catch {
    return []
  }
}

/** Adds or updates a conversation; keeps the newest 20. */
export function saveHelpConversation(
  key: string,
  topics: readonly HelpTopic[],
  conversation: HelpConversation,
): HelpConversation[] {
  const next = [
    conversation,
    ...loadHelpHistory(key, topics).filter((c) => c.id !== conversation.id),
  ]
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, KEEP)
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    // Storage full or blocked: the list lasts until the page closes.
  }
  return next
}
