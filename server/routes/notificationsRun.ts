import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { closeAbandonedClassrooms } from '../services/classroomSweep'
import { dashboardActor, dashboardAdmins } from '../services/dashboardActor'
import { emailProviders } from '../services/emailSender'
import { runNotificationEngine } from '../services/notificationEngine'
import { voiceConfig } from '../services/voiceCalls'
import { whatsAppConfig, whatsAppWebhookReady } from '../services/whatsappCloud'

/**
 * GET  /api/notifications/status  which channels are connected (no secrets)
 * POST /api/notifications/run     sends what's due now
 *
 * Staff dashboards call /run every couple of minutes while open, a backstop
 * for the every-minute database tick (20261202150000_server_tick.sql) in
 * case that isn't set up yet. Runs are shared, so this can't double-send.
 */
const router = express.Router()

const isStaff = (role: string) =>
  dashboardAdmins.has(role) || role === 'marketer'
let lastRun = 0

router.get('/status', (req: Request, res: Response, next: NextFunction) => {
  dashboardActor(req)
    .then((actor) => {
      if (!actor || !isStaff(actor.role)) {
        res.status(401).json({ error: 'Sign in as admin or sales.' })
        return
      }
      res.json({
        whatsapp: {
          api: Boolean(whatsAppConfig()),
          webhook: whatsAppWebhookReady(),
        },
        email: { providers: emailProviders() },
        sms: Boolean(
          process.env.AT_USERNAME?.trim() && process.env.AT_API_KEY?.trim(),
        ),
        calls: { clickToCall: Boolean(voiceConfig()) },
        scheduler: { cronSecret: Boolean(process.env.CRON_SECRET) },
      })
    })
    .catch(next)
})

router.post('/run', (req: Request, res: Response, next: NextFunction) => {
  dashboardActor(req)
    .then(async (actor) => {
      if (!actor || !isStaff(actor.role)) {
        res.status(401).json({ error: 'Sign in as admin or sales.' })
        return
      }
      if (Date.now() - lastRun < 20_000) {
        res.json({ skipped: true })
        return
      }
      lastRun = Date.now()
      const [engine, classrooms] = await Promise.allSettled([
        runNotificationEngine({ budgetMs: 20_000 }),
        closeAbandonedClassrooms(),
      ])
      res.json({
        engine:
          engine.status === 'fulfilled'
            ? engine.value
            : { error: String(engine.reason) },
        classrooms:
          classrooms.status === 'fulfilled'
            ? classrooms.value
            : { error: String(classrooms.reason) },
      })
    })
    .catch(next)
})

export default router
