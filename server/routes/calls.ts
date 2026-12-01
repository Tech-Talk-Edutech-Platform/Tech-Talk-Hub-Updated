import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { rateLimit } from '../middleware/rateLimit'
import { dashboardActor, dashboardAdmins } from '../services/dashboardActor'
import {
  dialXml,
  sayXml,
  startAgentCall,
  voiceConfig,
  VoiceCallError,
} from '../services/voiceCalls'
import { whatsAppNumber } from '../services/whatsappCloud'
import { supabase } from '../supabase'

/**
 * Calls to parents.
 *   GET  /api/calls/status          what the Call button can do for this user
 *   POST /api/calls/click-to-call   rings the rep, then connects the parent
 *   POST /api/calls/voice?token=…   Africa's Talking's callback (not for people)
 */
const router = express.Router()

const canCall = (role: string) =>
  dashboardAdmins.has(role) || role === 'marketer'

const asyncRoute =
  (handler: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next)
  }

router.get(
  '/status',
  asyncRoute(async (req, res) => {
    const actor = await dashboardActor(req)
    if (!actor || !canCall(actor.role)) {
      res.status(401).json({ error: 'Sign in as admin or sales.' })
      return
    }
    const { data } = await supabase
      .from('users')
      .select('phone')
      .eq('id', actor.id)
      .maybeSingle()
    res.json({
      clickToCall: Boolean(voiceConfig()),
      myPhone: data?.phone ?? null,
    })
  }),
)

type CallBody = { to?: unknown; followUpId?: unknown; leadId?: unknown }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

router.post(
  '/click-to-call',
  rateLimit({ limit: 10, windowMs: 60_000 }),
  asyncRoute(async (req, res) => {
    const body: CallBody = req.body ?? {}
    const actor = await dashboardActor(req)
    if (!actor || !canCall(actor.role)) {
      res.status(401).json({ error: 'Sign in as admin or sales.' })
      return
    }
    const config = voiceConfig()
    if (!config) {
      res.status(503).json({
        error:
          'Calling through the platform isn’t set up yet. Use your phone and log the call.',
      })
      return
    }
    const parent = whatsAppNumber(
      typeof body.to === 'string' ? req.body.to : null,
    )
    if (!parent) {
      res.status(400).json({ error: 'That phone number doesn’t look right.' })
      return
    }
    const followUpId =
      typeof body.followUpId === 'string' && UUID.test(body.followUpId)
        ? body.followUpId
        : null
    const leadId =
      typeof body.leadId === 'string' && UUID.test(body.leadId)
        ? body.leadId
        : null
    const { data: me } = await supabase
      .from('users')
      .select('phone')
      .eq('id', actor.id)
      .maybeSingle()
    const agent = whatsAppNumber(me?.phone ?? null)
    if (!agent) {
      res.status(400).json({
        error:
          'Add your own phone number in Settings first: the platform rings you, then connects the parent.',
      })
      return
    }

    let sessionId: string
    try {
      sessionId = await startAgentCall(config, `+${agent}`)
    } catch (error) {
      if (!(error instanceof VoiceCallError)) throw error
      res.status(502).json({ error: error.message })
      return
    }
    const { data: followUp } = followUpId
      ? await supabase
          .from('follow_ups')
          .select('lead_id, trial_booking_id')
          .eq('id', followUpId)
          .maybeSingle()
      : { data: null }
    const { data: call, error } = await supabase
      .from('call_logs')
      .insert({
        follow_up_id: followUpId,
        lead_id: leadId ?? followUp?.lead_id ?? null,
        trial_booking_id: followUp?.trial_booking_id ?? null,
        caller_id: actor.id,
        to_phone: `+${parent}`,
        from_phone: `+${agent}`,
        method: 'click_to_call',
        status: 'initiated',
        provider_session_id: sessionId,
      })
      .select('id')
      .single()
    if (error) throw new Error(`Couldn’t log the call: ${error.message}`)
    res.json({
      callId: call.id,
      message:
        'Your phone will ring now. Answer it and you’ll be connected to the parent.',
    })
  }),
)

type VoiceCallback = {
  sessionId?: string
  isActive?: string
  durationInSeconds?: string
  amount?: string
  currencyCode?: string
  recordingUrl?: string
  status?: string
  callSessionState?: string
  hangupCause?: string
}

router.post(
  '/voice',
  express.urlencoded({ extended: false, limit: '50kb' }),
  asyncRoute(async (req, res) => {
    const config = voiceConfig()
    if (!config || req.query.token !== config.callbackToken) {
      res.status(403).type('text/plain').send('Forbidden')
      return
    }
    const body: VoiceCallback = req.body ?? {}
    const sessionId = body.sessionId ?? ''
    const { data: call } = sessionId
      ? await supabase
          .from('call_logs')
          .select('id, to_phone, follow_up_id, lead_id, status')
          .eq('provider_session_id', sessionId)
          .maybeSingle()
      : { data: null }

    if (body.isActive === '1') {
      if (!call) {
        res
          .type('application/xml')
          .send(
            sayXml(
              'Thank you for calling Tech Talk Hub. Please send us a WhatsApp message and we will get back to you shortly.',
            ),
          )
        return
      }
      await supabase
        .from('call_logs')
        .update({ status: 'answered', updated_at: new Date().toISOString() })
        .eq('id', call.id)
      res
        .type('application/xml')
        .send(dialXml(call.to_phone, config.record, config.number))
      return
    }

    if (call) {
      const seconds = Number(body.durationInSeconds ?? 0)
      const ok =
        /success|completed/i.test(body.status ?? body.callSessionState ?? '') &&
        seconds > 0
      const noAnswer = /NO_ANSWER|USER_BUSY|CALL_REJECTED/i.test(
        body.hangupCause ?? '',
      )
      await supabase
        .from('call_logs')
        .update({
          status: ok ? 'completed' : noAnswer ? 'no_answer' : 'failed',
          duration_seconds: Number.isFinite(seconds)
            ? Math.round(seconds)
            : null,
          cost: body.amount
            ? `${body.currencyCode ?? ''} ${body.amount}`.trim()
            : null,
          recording_url: body.recordingUrl || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', call.id)
      if (call.follow_up_id) {
        await supabase.from('follow_up_events').insert({
          follow_up_id: call.follow_up_id,
          kind: 'call',
          note: ok
            ? `Platform call to ${call.to_phone}: ${Math.round(seconds / 60)} min ${Math.round(seconds % 60)} s.`
            : `Platform call to ${call.to_phone} didn’t connect (${body.hangupCause ?? body.status ?? 'no answer'}).`,
          actor_id: null,
        })
      }
      if (ok && call.lead_id) {
        await supabase
          .from('leads')
          .update({ last_contacted_at: new Date().toISOString() })
          .eq('id', call.lead_id)
      }
    }
    res.type('text/plain').send('')
  }),
)

export default router
