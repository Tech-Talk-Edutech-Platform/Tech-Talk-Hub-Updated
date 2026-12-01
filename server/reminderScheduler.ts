import cron from 'node-cron'
import { runMinuteJobs } from './routes/cronReminders'

/**
 * Every minute while the server runs as a long-lived process (locally, or
 * on a host other than Vercel): the same jobs as /api/cron/reminders.
 */
export function startReminderScheduler(): void {
  cron.schedule('* * * * *', async () => {
    await runMinuteJobs()
  })
}
