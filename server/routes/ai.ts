import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { APIError, RateLimitError } from '@anthropic-ai/sdk'
import { rateLimit } from '../middleware/rateLimit'
import {
  aiConfigured,
  AiNotConfiguredError,
  askAi,
  type AiMode,
  type AiTurn,
} from '../services/ai'
import {
  classroomAccess,
  ClassroomSetupError,
  type ClassroomAccess,
} from '../services/classroomAccess'

const router = express.Router()
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const MAX_TURNS = 20
const MAX_TEXT = 2000

type ChatBody = { mode?: unknown; roomId?: unknown; messages?: unknown }

function readTurns(value: unknown): AiTurn[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const turns: AiTurn[] = []
  for (const item of value.slice(-MAX_TURNS)) {
    if (typeof item !== 'object' || item === null) return null
    const role = 'role' in item ? item.role : null
    const text = 'text' in item ? item.text : null
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string')
      return null
    const trimmed = text.trim().slice(0, MAX_TEXT)
    if (trimmed) turns.push({ role, text: trimmed })
  }
  // The conversation starts and ends with the person asking.
  while (turns[0]?.role === 'assistant') turns.shift()
  return turns.length && turns.at(-1)?.role === 'user' ? turns : null
}

/** GET /api/ai/status: whether the AI helper is switched on. */
router.get('/status', (_req: Request, res: Response) => {
  res.json({ configured: aiConfigured() })
})

/**
 * POST /api/ai/chat: one reply from Claude. `help` is the tutors' Need help
 * bot (the class's tutor or an admin); `student` is the student helper, for
 * anyone in a class that's on.
 */
async function chat(
  req: Request<Record<string, string>, unknown, ChatBody>,
  res: Response,
): Promise<void> {
  const { mode, roomId, messages } = req.body ?? {}
  if (mode !== 'help' && mode !== 'student') {
    res.status(400).json({ error: 'mode must be help or student.' })
    return
  }
  if (typeof roomId !== 'string' || !IDENTIFIER_PATTERN.test(roomId)) {
    res.status(400).json({ error: 'Enter a valid room.' })
    return
  }
  const turns = readTurns(messages)
  if (!turns) {
    res
      .status(400)
      .json({ error: 'Send the conversation, ending with a question.' })
    return
  }
  if (!aiConfigured()) {
    res.status(503).json({
      error: 'The AI helper isn’t switched on yet.',
      configured: false,
    })
    return
  }

  let access: ClassroomAccess
  try {
    access = await classroomAccess(req, roomId)
  } catch (error) {
    if (!(error instanceof ClassroomSetupError)) throw error
    res.status(503).json({ error: error.message })
    return
  }
  if (access.status === null) {
    res.status(404).json({ error: 'No class uses this class ID.' })
    return
  }
  if (access.ended) {
    res.status(410).json({ error: 'This class has ended.' })
    return
  }
  const asking: AiMode = mode
  if (asking === 'help' && access.role !== 'host') {
    res.status(403).json({ error: 'Need help is for the class’s tutor.' })
    return
  }

  try {
    res.json(await askAi(asking, turns))
  } catch (error) {
    if (error instanceof AiNotConfiguredError) {
      res.status(503).json({ error: error.message, configured: false })
      return
    }
    if (error instanceof RateLimitError) {
      res
        .status(429)
        .json({ error: 'The AI helper is busy. Try again in a minute.' })
      return
    }
    if (error instanceof APIError) {
      console.error(`AI helper error ${error.status}:`, error.message)
      res.status(502).json({
        error: 'The AI helper couldn’t answer. Try again in a moment.',
      })
      return
    }
    throw error
  }
}

router.post(
  '/chat',
  rateLimit({ limit: 20, windowMs: 60 * 1000 }),
  (
    req: Request<Record<string, string>, unknown, ChatBody>,
    res: Response,
    next: NextFunction,
  ) => {
    chat(req, res).catch((error: unknown) => {
      console.error('AI helper failed:', error)
      next(error)
    })
  },
)

export default router
