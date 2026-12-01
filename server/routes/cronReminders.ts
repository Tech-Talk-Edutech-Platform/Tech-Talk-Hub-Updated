import express, { type Request, type Response } from 'express'
import { closeAbandonedClassrooms } from '../services/classroomSweep'
import { runNotificationEngine } from '../services/notificationEngine'
import { sendReminders } from '../services/smsService'
import { sendPendingTrialInvites } from '../services/trialInvites'

/**
 * /api/cron/reminders, every minute:
 *   - sends due WhatsApp / email / SMS messages from the notification engine
 *     (services/notificationEngine.ts),
 *   - emails trial invites that haven't gone out yet,
 *   - texts parents about classes starting in 10 minutes (old classes table),
 *   - closes classrooms left "live" after the class (services/classroomSweep.ts).
 *
 * On Vercel there is no long-running process for node-cron, so the database
 * calls this every minute (pg_cron + pg_net, see
 * supabase/migrations/20261202150000_server_tick.sql). It must send
 * `Authorization: Bearer <CRON_SECRET>`.
 */
const router = express.Router()

const JOBS = {
  notifications: () => runNotificationEngine(),
  trialInvites: () => sendPendingTrialInvites(),
  smsReminders: () => sendReminders(),
  classrooms: () => closeAbandonedClassrooms(),
} as const

/** Runs every job; one failing (e.g. SMS keys not set yet) doesn't stop the others. */
export async function runMinuteJobs() {
  const names = Object.keys(JOBS).filter(
    (name): name is keyof typeof JOBS => name in JOBS,
  )
  const results = await Promise.allSettled(names.map((name) => JOBS[name]()))
  const summary: Record<string, unknown> = {}
  results.forEach((result, index) => {
    const name = names[index]
    if (result.status === 'rejected') {
      console.error(`Scheduled job ${name} failed:`, result.reason)
      summary[name] = {
        error:
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason),
      }
    } else {
      summary[name] = result.value ?? 'ok'
    }
  })
  return {
    summary,
    allFailed: results.every((result) => result.status === 'rejected'),
  }
}

async function run(req: Request, res: Response): Promise<void> {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    res.status(503).json({ error: 'CRON_SECRET is not configured.' })
    return
  }
  if (req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  const { summary, allFailed } = await runMinuteJobs()
  res.status(allFailed ? 500 : 200).json({ ok: !allFailed, ...summary })
}

// Vercel Cron sends GET; pg_net and other schedulers POST.
router.get('/', (req, res) => void run(req, res))
router.post('/', (req, res) => void run(req, res))

export default router
