import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { rateLimit } from '../middleware/rateLimit'
import { calendarFeedFile, parseFeed } from '../services/calendarFeed'
import { siteUrl } from '../services/trialInvites'
import { supabase } from '../supabase'

const router = express.Router()
const TOKEN_PATTERN = /^([0-9a-f]{64})(?:\.ics)?$/

/**
 * GET /api/calendar/feed/:token.ics: a student's or tutor's classes as an
 * iCalendar feed, for Google Calendar, Apple Calendar or Outlook to
 * subscribe to. The token (from my_calendar_feed) is the only key.
 */
async function feed(req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'private, max-age=300')
  const match = TOKEN_PATTERN.exec(String(req.params.token ?? ''))
  if (!match) {
    res.status(404).type('text/plain').send('No calendar here.')
    return
  }
  const { data, error } = await supabase.rpc('calendar_feed_events', {
    p_token: match[1],
  })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      res
        .status(503)
        .type('text/plain')
        .send('Calendar feeds aren’t set up yet.')
      return
    }
    throw new Error(error.message)
  }
  const parsed = parseFeed(data)
  if (!parsed) {
    res
      .status(404)
      .type('text/plain')
      .send('This calendar link was reset or is no longer valid.')
    return
  }
  res
    .status(200)
    .type('text/calendar; charset=utf-8')
    .setHeader(
      'Content-Disposition',
      'inline; filename="tech-talk-hub-classes.ics"',
    )
  res.send(calendarFeedFile(parsed, siteUrl()))
}

router.get(
  '/feed/:token',
  rateLimit({ limit: 60, windowMs: 60 * 1000 }),
  (req: Request, res: Response, next: NextFunction) => {
    feed(req, res).catch((error: unknown) => {
      console.error('Calendar feed failed:', error)
      next(error)
    })
  },
)

export default router
