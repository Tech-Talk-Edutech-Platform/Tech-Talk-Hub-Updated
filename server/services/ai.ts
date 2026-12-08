import Anthropic from '@anthropic-ai/sdk'

/**
 * Claude for the classroom: the "Need help" bot (tutors) and the student
 * helper. Off until ANTHROPIC_API_KEY is set on the server; the routes then
 * answer 503 and the app falls back to its built-in answers.
 */
const MODEL = 'claude-opus-5-5'

export type AiMode = 'help' | 'student'
export type AiTurn = { role: 'user' | 'assistant'; text: string }
export type AiReply = { reply: string; handoff: boolean }

export class AiNotConfiguredError extends Error {}

let client: Anthropic | null = null

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY)

function getClient(): Anthropic {
  if (!aiConfigured()) {
    throw new AiNotConfiguredError('The AI helper isn’t switched on yet.')
  }
  client ??= new Anthropic()
  return client
}

const HELP_SYSTEM = `You are the "Need help" assistant inside Tech Talk Hub's online classroom. Tech Talk Hub teaches children coding (Scratch, Python, web, robotics) in live 1:1 and small-group classes. The people asking are tutors (sometimes admins) in the middle of a class, so answer in two to four short, plain sentences they can act on at once.

What the classroom has:
- Bottom bar: Cam, Mic, Share (a tab, window or whole screen), Record (pick this tab; the recording uploads or downloads when stopped), raise hand, reactions, Picture in Picture.
- Top toolbar for tutors: Submit project (for a student), Give badge, Class details (student info, activities, class material, copy details for rescheduling), Chat, Send alert (to the academic counsellor or support), AI tools, Switch platform (move the class to Zoom, Google Meet or Pencil by pasting the meeting link; everyone in the room gets a Join button), End class.
- Students can submit their own projects from their toolbar. YouTube and Google Drive links in chat and class material have "Play here", and tutors can show a video to everyone.
- End class asks for the outcome, who attended and what was covered. A class nobody joined can't be marked completed in this room.
- Settings (the gear, top right) picks camera, microphone and speakers. Camera or microphone blocked: allow it from the icon in the browser's address bar, then reload.

Hand over to the admin team (handoff true) when the question is about pay, payouts, leave, strikes, contracts, student or course mapping, refunds, schedules or bookings, account access, a specific student's or family's situation, a bug you can't explain, or anything you aren't sure about. Then say briefly that you've passed it to the admin team and they'll follow up. Never invent policies, prices, dates or features. If the message is a greeting or thanks, reply briefly with handoff false.`

const STUDENT_SYSTEM = `You are a friendly coding helper for a child (about 7 to 16 years old) in a live Tech Talk Hub coding class (Scratch, Python, web or robotics). Their tutor is in the class with them.

Help them learn, not copy:
- Give a hint, a question to think about, or the next small step. Never write the whole solution or a complete program. A line or two of example code is fine when it teaches one idea.
- Use simple words and short sentences: three to five at most. Be warm and encouraging.
- If they're stuck after a couple of hints, suggest they ask their tutor.
- Only talk about coding, their project and learning. For anything else, kindly steer back to the project.
- Never ask for or repeat personal details (full name, address, phone, school, passwords). If they share any, tell them gently not to share that online.
- If something sounds unsafe or upsetting, tell them to talk to their tutor or a trusted adult right away.`

const HELP_FORMAT = {
  type: 'json_schema' as const,
  schema: {
    type: 'object',
    properties: {
      reply: { type: 'string', description: 'What to say to the tutor.' },
      handoff: {
        type: 'boolean',
        description: 'True when the admin team should take this question.',
      },
    },
    required: ['reply', 'handoff'],
    additionalProperties: false,
  },
}

function parseHelp(text: string): AiReply | null {
  try {
    const value: unknown = JSON.parse(text)
    if (
      typeof value === 'object' &&
      value !== null &&
      'reply' in value &&
      typeof value.reply === 'string' &&
      'handoff' in value &&
      typeof value.handoff === 'boolean'
    ) {
      return { reply: value.reply, handoff: value.handoff }
    }
  } catch {
    // Not JSON: treated as no answer below.
  }
  return null
}

export async function askAi(mode: AiMode, turns: AiTurn[]): Promise<AiReply> {
  const response = await getClient().beta.messages.create({
    model: MODEL,
    // Replies are a few sentences; the rest is room for thinking.
    max_tokens: 8000,
    // Chat: low effort answers well and fast.
    output_config: {
      effort: 'low',
      ...(mode === 'help' ? { format: HELP_FORMAT } : {}),
    },
    // If a safety check declines, the API retries on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: mode === 'help' ? HELP_SYSTEM : STUDENT_SYSTEM,
    messages: turns.map((turn) => ({ role: turn.role, content: turn.text })),
  })

  if (response.stop_reason === 'refusal') {
    return mode === 'help'
      ? {
          reply:
            'I can’t answer that one, so I’ve passed it to the admin team. They’ll follow up shortly.',
          handoff: true,
        }
      : {
          reply:
            'I can’t help with that. Let’s get back to your project, or ask your tutor.',
          handoff: false,
        }
  }

  const text = response.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('')
    .trim()

  if (mode === 'student') {
    return {
      reply: text || 'Hmm, I’m not sure. Try asking your tutor!',
      handoff: false,
    }
  }
  return (
    parseHelp(text) ?? {
      reply:
        'I couldn’t work that out, so I’ve passed it to the admin team. They’ll follow up shortly.',
      handoff: true,
    }
  )
}
