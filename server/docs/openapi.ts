/**
 * OpenAPI description of every endpoint this server exposes. /docs renders it
 * with Swagger UI and the status page at / lists it, so update it whenever a
 * route is added or its request/response shape changes.
 */

export type HttpMethod = 'get' | 'post'

/** Browser-tab icon for the API's HTML pages: "TT" on the brand blue. */
export const FAVICON_LINK = `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#3f51b5"/><text x="16" y="21" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#fff" text-anchor="middle">TT</text></svg>',
)}">`

export type ApiOperation = {
  operationId: string
  tags: [string]
  summary: string
  description?: string
  security?: Record<string, string[]>[]
  parameters?: Record<string, unknown>[]
  requestBody?: Record<string, unknown>
  responses: Record<string, Record<string, unknown>>
}

type OpenApiDocument = {
  openapi: string
  info: { title: string; version: string; description: string }
  tags: { name: string; description: string }[]
  paths: Record<string, Partial<Record<HttpMethod, ApiOperation>>>
  components: Record<string, Record<string, unknown>>
}

const IDENTIFIER = {
  type: 'string',
  pattern: '^[A-Za-z0-9_-]{1,64}$',
} as const

function json(schema: Record<string, unknown>, description: string) {
  return { description, content: { 'application/json': { schema } } }
}

function ref(name: string) {
  return { $ref: `#/components/schemas/${name}` }
}

function response(name: string) {
  return { $ref: `#/components/responses/${name}` }
}

function body(schemaName: string) {
  return {
    required: true,
    content: { 'application/json': { schema: ref(schemaName) } },
  }
}

const error = (description: string) => json(ref('Error'), description)

export const openApiDocument: OpenApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Tech Talk Hub API',
    version: '1.0.0',
    description: [
      'Backend for the Tech Talk Hub website and dashboards.',
      '',
      'Requests and responses are JSON unless noted. Failures return `{ "error": "message" }` with a message that can be shown to the user.',
      'Rate-limited endpoints answer `429` with a `Retry-After` header (seconds).',
      '',
      'Endpoints marked with a lock need `Authorization: Bearer <token>`. Use **Authorize** above to set it for "Try it out".',
    ].join('\n'),
  },
  tags: [
    { name: 'Classroom', description: 'Live classes on LiveKit.' },
    { name: 'Admin', description: 'Account management for admins.' },
    { name: 'Accounts', description: 'Signing in and password resets.' },
    { name: 'Payments', description: 'Receipts and receipt verification.' },
    { name: 'Leads', description: 'Website lead capture.' },
    { name: 'Trials', description: 'Trial class invites and family links.' },
    {
      name: 'Notifications',
      description:
        'Web push to tutors, and the message queue that sends WhatsApp, email and SMS.',
    },
    { name: 'Calls', description: 'Phone calls from sales to parents.' },
    { name: 'Scheduler', description: 'Jobs run by a cron scheduler.' },
    {
      name: 'Webhooks',
      description:
        'Callbacks from Meta (WhatsApp) and Africa’s Talking (calls). Not for people or the dashboards.',
    },
  ],
  paths: {
    '/api/classroom/token': {
      post: {
        operationId: 'classroomToken',
        tags: ['Classroom'],
        summary: 'Get a token to join a class',
        description: [
          'Checks that the class exists and is open, creates the LiveKit room if needed (25 people max), and returns a token valid for 2 hours.',
          '',
          'Anyone with the class link can join as a participant, signed in or not. Joining as `host` needs the class’s tutor or an admin signed in.',
          '',
          'Rate limit: 30 requests per minute per IP.',
        ].join('\n'),
        security: [{ supabaseAuth: [] }, {}],
        requestBody: body('ClassroomTokenRequest'),
        responses: {
          '200': json(ref('ClassroomTokenResponse'), 'Token issued.'),
          '400': error('roomId, identity or name is missing or invalid.'),
          '403': json(
            ref('ClassroomError'),
            'The class hasn’t opened yet (`opensAt` says when), or the caller asked to host without being allowed to.',
          ),
          '404': error('No class uses this class ID.'),
          '409': error('The LiveKit room exists with a different capacity.'),
          '410': error(
            'The class has ended, was cancelled, or its link expired.',
          ),
          '429': response('TooManyRequests'),
          '503': error(
            'LiveKit or the classroom tables aren’t set up on the server.',
          ),
        },
      },
    },
    '/api/ai/status': {
      get: {
        operationId: 'aiStatus',
        tags: ['Classroom'],
        summary: 'Is the AI helper on?',
        description:
          'True once ANTHROPIC_API_KEY is set on the server. Until then the Need help bot uses its built-in answers and the student helper says it isn’t switched on.',
        responses: {
          '200': json(
            {
              type: 'object',
              required: ['configured'],
              properties: { configured: { type: 'boolean', example: false } },
            },
            'Whether the AI helper can answer.',
          ),
        },
      },
    },
    '/api/ai/chat': {
      post: {
        operationId: 'aiChat',
        tags: ['Classroom'],
        summary: 'One reply from the classroom AI helper',
        description:
          '`help`: the tutors’ Need help bot, for the class’s tutor or an admin; `handoff` is true when the admin team should take the question. `student`: hints (not full answers) for anyone in a class that hasn’t ended; guests may call it without signing in. Uses Claude (claude-opus-5-5).\n\nRate limit: 20 requests per minute per IP.',
        security: [{ supabaseAuth: [] }, {}],
        requestBody: body('AiChatRequest'),
        responses: {
          '200': json(
            {
              type: 'object',
              required: ['reply', 'handoff'],
              properties: {
                reply: { type: 'string' },
                handoff: { type: 'boolean', example: false },
              },
            },
            'The reply.',
          ),
          '400': error('mode, roomId or messages is missing or invalid.'),
          '403': error(
            'Need help asked by someone who isn’t the class’s tutor or an admin.',
          ),
          '404': error('No class uses this class ID.'),
          '410': error('The class has ended.'),
          '429': response('TooManyRequests'),
          '502': error('Claude couldn’t answer.'),
          '503': error(
            'ANTHROPIC_API_KEY isn’t set (configured: false), or the classroom tables aren’t set up.',
          ),
        },
      },
    },
    '/api/calendar/feed/{token}': {
      get: {
        operationId: 'calendarFeed',
        tags: ['Classroom'],
        summary: 'A student’s or tutor’s classes as a calendar feed',
        description:
          'An iCalendar (.ics) feed that Google Calendar, Apple Calendar and Outlook subscribe to, so classes appear and stay up to date with no Google sign-in. The token comes from the database function my_calendar_feed (Schedule page → Calendar sync) and is the only key; resetting it stops the old link. Classes from 30 days ago to 180 days ahead; tutors’ open slots are left out; cancelled classes are sent as cancelled.\n\nRate limit: 60 requests per minute per IP.',
        security: [],
        parameters: [
          {
            name: 'token',
            in: 'path',
            required: true,
            description: '64 hex characters, optionally followed by .ics.',
            schema: { type: 'string', pattern: '^[0-9a-f]{64}([.]ics)?$' },
          },
        ],
        responses: {
          '200': {
            description: 'The feed.',
            content: { 'text/calendar': { schema: { type: 'string' } } },
          },
          '404': {
            description: 'The link was reset or never existed.',
            content: { 'text/plain': { schema: { type: 'string' } } },
          },
          '429': response('TooManyRequests'),
          '503': {
            description: 'The calendar feed migration isn’t applied yet.',
            content: { 'text/plain': { schema: { type: 'string' } } },
          },
        },
      },
    },
    '/api/classroom/end': {
      post: {
        operationId: 'classroomEnd',
        tags: ['Classroom'],
        summary: 'End a class for everyone',
        description:
          'Deletes the LiveKit room, which disconnects every participant. Only the class’s tutor or an admin can do this.\n\nRate limit: 10 requests per minute per IP.',
        security: [{ supabaseAuth: [] }],
        requestBody: body('ClassroomEndRequest'),
        responses: {
          '200': json(
            {
              type: 'object',
              required: ['ended'],
              properties: { ended: { type: 'boolean', example: true } },
            },
            'The room is closed (or was already gone).',
          ),
          '400': error('roomId is missing or invalid.'),
          '401': error('Not signed in.'),
          '403': error('Signed in, but not this class’s tutor or an admin.'),
          '404': error('No class uses this class ID.'),
          '429': response('TooManyRequests'),
          '503': error(
            'LiveKit or the classroom tables aren’t set up on the server.',
          ),
        },
      },
    },
    '/api/recordings/{id}': {
      get: {
        operationId: 'sharedRecording',
        tags: ['Classroom'],
        summary: 'Open a shared class recording',
        description:
          'Public: anyone with a recording’s link can watch it. Classroom recordings come back as a signed video URL that expires after `expiresInSeconds`; pasted links (YouTube, Drive, Loom) come back unchanged. Student details are never returned.\n\nRate limit: 60 requests per minute per IP.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'The recording’s ID (a UUID).',
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        responses: {
          '200': json(
            {
              type: 'object',
              required: ['id', 'title', 'url', 'external'],
              properties: {
                id: { type: 'string', format: 'uuid' },
                title: { type: 'string', example: 'Intro to Loops' },
                createdAt: {
                  type: 'string',
                  format: 'date-time',
                  nullable: true,
                },
                tutorName: { type: 'string', nullable: true },
                url: { type: 'string', format: 'uri' },
                external: {
                  type: 'boolean',
                  description: 'True for a pasted YouTube/Drive/Loom link.',
                },
                expiresInSeconds: { type: 'integer', nullable: true },
              },
            },
            'The recording and a link to play it.',
          ),
          '404': error('The ID is invalid or the recording was removed.'),
          '429': response('TooManyRequests'),
        },
      },
    },
    '/api/auth/password-reset': {
      post: {
        operationId: 'sendPasswordReset',
        tags: ['Accounts'],
        summary: 'Email a password-reset link',
        description: [
          'Sends Tech Talk Hub’s branded reset email with a one-time link to /reset-password on the calling site.',
          '',
          'Answers the same whether or not the email has an account. 503 means email isn’t set up on the server; the app then asks Supabase to send its default email.',
          '',
          'Rate limit: 5 requests per 15 minutes per IP.',
        ].join('\n'),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: {
                    type: 'string',
                    format: 'email',
                    example: 'parent@example.com',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': json(
            {
              type: 'object',
              properties: { ok: { type: 'boolean', example: true } },
            },
            'Handled. A link was sent if the email has an account.',
          ),
          '400': error('The email address is missing or invalid.'),
          '429': response('TooManyRequests'),
          '502': error('Supabase or the mail server failed.'),
          '503': error('Email isn’t set up on the server.'),
        },
      },
    },
    '/api/auth/username-login': {
      post: {
        operationId: 'usernameLogin',
        tags: ['Accounts'],
        summary: 'Sign in with a username',
        description: [
          'Signs in with a username instead of an email. Returns only the session tokens, for supabase.auth.setSession(); the account\u2019s email is never sent back.',
          '',
          'A wrong username and a wrong password get the same 401.',
          '',
          'Rate limit: 10 requests per 15 minutes per IP.',
        ].join('\n'),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password'],
                properties: {
                  username: { type: 'string', example: 'alex.rivera' },
                  password: { type: 'string', format: 'password' },
                },
              },
            },
          },
        },
        responses: {
          '200': json(
            {
              type: 'object',
              properties: {
                access_token: { type: 'string' },
                refresh_token: { type: 'string' },
              },
            },
            'Signed in.',
          ),
          '400': error('Username or password is missing.'),
          '401': error('Wrong username or password.'),
          '429': response('TooManyRequests'),
          '500': error('The account lookup failed.'),
        },
      },
    },
    '/api/admin/users': {
      post: {
        operationId: 'createUser',
        tags: ['Admin'],
        summary: 'Create a user account',
        description: [
          'Creates a confirmed account with a one-time temporary password, which is returned once and never stored. The new person signs in with it, then changes it.',
          '',
          'The caller must be an `owner`, `operations_admin` or `tech_admin`. Only an owner can create another owner.',
          '',
          'Rate limit: 30 requests per minute per IP.',
        ].join('\n'),
        security: [{ supabaseAuth: [] }],
        requestBody: body('CreateUserRequest'),
        responses: {
          '201': json(ref('CreateUserResponse'), 'Account created.'),
          '400': error(
            'Invalid email, missing name, unknown role, or a meet link that isn’t https.',
          ),
          '401': error('Not signed in, or the session expired.'),
          '403': error(
            'The caller isn’t an admin, or a non-owner tried to add an owner.',
          ),
          '409': error('Someone already has an account with this email.'),
          '429': response('TooManyRequests'),
          '500': error('Supabase refused to create the account or profile.'),
        },
      },
    },
    '/api/send-receipt/api/receipts': {
      post: {
        operationId: 'sendReceipt',
        tags: ['Payments'],
        summary: 'Email a payment receipt',
        description:
          'Emails the parent a receipt with a QR code that opens the receipt verification page.',
        requestBody: body('ReceiptRequest'),
        responses: {
          '200': json(
            {
              type: 'object',
              properties: {
                success: { type: 'boolean', example: true },
                data: {
                  type: 'object',
                  description: 'The email provider’s response.',
                },
              },
            },
            'Email handed to the provider.',
          ),
          '500': json(
            {
              type: 'object',
              properties: {
                success: { type: 'boolean', example: false },
                error: { type: 'string', example: 'Internal Server Error' },
              },
            },
            'The email could not be sent.',
          ),
        },
      },
    },
    '/api/send-receipt/receipt/{receiptNumber}': {
      get: {
        operationId: 'verifyReceipt',
        tags: ['Payments'],
        summary: 'Receipt verification page',
        description:
          'The page a receipt’s QR code opens. Returns HTML, not JSON.',
        parameters: [
          {
            name: 'receiptNumber',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'TTH-2026-0001',
          },
        ],
        responses: {
          '200': {
            description: 'The receipt, marked as verified.',
            content: { 'text/html': { schema: { type: 'string' } } },
          },
          '404': {
            description: 'No receipt has this number.',
            content: { 'text/html': { schema: { type: 'string' } } },
          },
          '500': {
            description: 'The receipt lookup failed.',
            content: { 'text/plain': { schema: { type: 'string' } } },
          },
        },
      },
    },
    '/api/send-curriculum': {
      post: {
        operationId: 'sendCurriculum',
        tags: ['Leads'],
        summary: 'Email the curriculum roadmap',
        description:
          'Emails the roadmap PDF link to a parent and, when a lead inbox is configured, tells the team about the new lead.\n\nRate limit: 5 requests per 15 minutes per IP.',
        requestBody: body('CurriculumRequest'),
        responses: {
          '200': json(ref('Success'), 'Roadmap sent.'),
          '400': error('Invalid email address.'),
          '429': response('TooManyRequests'),
          '502': error('The email provider rejected the message.'),
          '503': error('Roadmap emails aren’t configured on the server.'),
        },
      },
    },
    '/api/push': {
      post: {
        operationId: 'sendPush',
        tags: ['Notifications'],
        summary: 'Send a push notification to a tutor',
        description:
          'Sends a web push to the tutor’s saved subscription. Clicking it opens `/calendar`.',
        requestBody: body('PushRequest'),
        responses: {
          '200': json(ref('Success'), 'Notification sent.'),
          '404': error('The tutor has no push subscription.'),
          '500': error('The push service rejected the notification.'),
        },
      },
    },
    '/api/notifications/status': {
      get: {
        operationId: 'notificationChannels',
        tags: ['Notifications'],
        summary: 'Which message channels are connected',
        description:
          'Says which channels the server can use right now, without showing any keys. Shown under Reminders & Follow-ups › Channels & calls.\n\nAdmins and sales only.',
        security: [{ supabaseAuth: [] }],
        responses: {
          '200': json(ref('ChannelStatus'), 'Channel status.'),
          '401': error('Not signed in as an admin or sales rep.'),
        },
      },
    },
    '/api/notifications/run': {
      post: {
        operationId: 'runNotifications',
        tags: ['Notifications'],
        summary: 'Send the messages that are due now',
        description: [
          'Sends due WhatsApp, email and SMS messages from the queue, retries failed ones, and closes classrooms left open after their class. Open admin and sales dashboards call this every 2 minutes as a backup for the minute job (`/api/cron/reminders`).',
          '',
          'A call less than 20 seconds after the previous one returns `{ "skipped": true }`. Messages are claimed in the database before sending, so overlapping runs never send one twice.',
          '',
          'Admins and sales only.',
        ].join('\n'),
        security: [{ supabaseAuth: [] }],
        responses: {
          '200': json(
            ref('NotificationRunResponse'),
            'Run finished, or skipped because one ran less than 20 seconds ago.',
          ),
          '401': error('Not signed in as an admin or sales rep.'),
        },
      },
    },
    '/api/trials/email-status': {
      get: {
        operationId: 'trialEmailStatus',
        tags: ['Trials'],
        summary: 'Check that trial emails can be sent',
        description:
          'Says whether the server’s email is set up, and why not if it isn’t. Staff only (admins, sales, tutors).',
        security: [{ supabaseAuth: [] }],
        responses: {
          '200': json(ref('EmailStatus'), 'Email status.'),
          '401': error('Not signed in as staff.'),
        },
      },
    },
    '/api/trials/send-pending': {
      post: {
        operationId: 'sendPendingTrialInvites',
        tags: ['Trials'],
        summary: 'Send queued trial invites',
        description: [
          'Emails the classroom link for trials still waiting for their invite, each to the address on its booking and only once. The website calls it right after a family books, so it takes no input and needs no sign-in: calling it early or often only changes the timing. The minute job sends the same queue.',
          '',
          'Rate limit: 6 requests per minute per IP.',
        ].join('\n'),
        responses: {
          '200': json(ref('Ok'), 'Queue processed.'),
          '429': response('TooManyRequests'),
          '503': error('The invite queue couldn’t be processed.'),
        },
      },
    },
    '/api/trials/{bookingId}/invite': {
      post: {
        operationId: 'sendTrialInvite',
        tags: ['Trials'],
        summary: 'Email a family their trial classroom link',
        description: [
          'Emails the family the link to join their trial class. An invite that was already sent isn’t sent again unless `resend` is true.',
          '',
          'Admins may email any trial, sales reps the trials credited to them, and tutors their own.',
          '',
          'Rate limit: 20 requests per minute per IP.',
        ].join('\n'),
        security: [{ supabaseAuth: [] }],
        parameters: [
          {
            name: 'bookingId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'The trial booking.',
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': { schema: ref('TrialInviteRequest') },
          },
        },
        responses: {
          '200': json(
            ref('TrialInviteResult'),
            '`status` says whether it was sent, skipped or failed; `error` says why.',
          ),
          '400': error('bookingId isn’t a booking id.'),
          '401': error('Not signed in, or the session expired.'),
          '403': error('Not your trial.'),
          '404': error('No booking has this id.'),
          '409': error(
            'The trial finished, was cancelled, has no classroom yet, or its invite is being sent right now.',
          ),
          '429': response('TooManyRequests'),
          '500': error('The invite couldn’t be sent.'),
          '503': error(
            'Email isn’t set up on the server, or the trial tables are missing.',
          ),
        },
      },
    },
    '/api/trials/{bookingId}/guest-link': {
      post: {
        operationId: 'trialGuestLink',
        tags: ['Trials'],
        summary: 'Get a family join link for a trial',
        description: [
          'Returns a link the family can open to join the trial classroom without signing in. It stops working once the trial is over.',
          '',
          'Admins may share any trial, sales reps the trials credited to them, and tutors their own.',
          '',
          'Rate limit: 20 requests per minute per IP.',
        ].join('\n'),
        security: [{ supabaseAuth: [] }],
        parameters: [
          {
            name: 'bookingId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'The trial booking.',
          },
        ],
        responses: {
          '200': json(ref('GuestLinkResponse'), 'Join link.'),
          '400': error('bookingId isn’t a booking id.'),
          '401': error('Not signed in.'),
          '403': error('Not staff, or not your trial.'),
          '404': error('No booking has this id.'),
          '409': error(
            'The trial finished, was cancelled, uses a Meet link, or has no classroom yet.',
          ),
          '429': response('TooManyRequests'),
          '503': error('The trial tables are missing in the database.'),
        },
      },
    },
    '/api/calls/status': {
      get: {
        operationId: 'callStatus',
        tags: ['Calls'],
        summary: 'What the Call button can do',
        description:
          'Says whether calling through the platform is set up, and which phone number the signed-in rep has saved (the platform rings it first).\n\nAdmins and sales only.',
        security: [{ supabaseAuth: [] }],
        responses: {
          '200': json(ref('CallStatus'), 'Call options for this user.'),
          '401': error('Not signed in as an admin or sales rep.'),
        },
      },
    },
    '/api/calls/click-to-call': {
      post: {
        operationId: 'clickToCall',
        tags: ['Calls'],
        summary: 'Call a parent through the platform',
        description: [
          'Rings the rep’s own phone through Africa’s Talking. When they answer, the parent is dialled and sees the company number. The call is logged against the follow-up or lead, and its length and cost are added when it ends.',
          '',
          'Needs `AT_VOICE_NUMBER` on the server and the rep’s phone saved under Reminders & Follow-ups › Channels & calls. Without them, reps call from their own phone and log the call.',
          '',
          'Admins and sales only. Rate limit: 10 requests per minute per IP.',
        ].join('\n'),
        security: [{ supabaseAuth: [] }],
        requestBody: body('ClickToCallRequest'),
        responses: {
          '200': json(
            ref('ClickToCallResponse'),
            'The rep’s phone is ringing.',
          ),
          '400': error(
            'The parent’s number doesn’t look right, or the rep hasn’t saved their own phone.',
          ),
          '401': error('Not signed in as an admin or sales rep.'),
          '429': response('TooManyRequests'),
          '502': error('Africa’s Talking refused the call.'),
          '503': error('Calling through the platform isn’t set up.'),
        },
      },
    },
    '/api/cron/recordings': {
      get: {
        operationId: 'cleanUpRecordings',
        tags: ['Scheduler'],
        summary: 'Delete recordings older than three months',
        description:
          'Deletes class recordings made more than three months ago, with their video files. Run once a day. Add ?dryRun=1 to count what would go without deleting. POST works the same way.',
        security: [{ cronSecret: [] }],
        parameters: [
          {
            name: 'dryRun',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['1', 'true'] },
            description: 'Report what would be deleted, and delete nothing.',
          },
        ],
        responses: {
          '200': json(
            {
              type: 'object',
              properties: {
                ok: { type: 'boolean', example: true },
                dryRun: { type: 'boolean', example: false },
                cutoff: { type: 'string', format: 'date-time' },
                recordings: { type: 'integer', example: 12 },
                files: { type: 'integer', example: 9 },
              },
            },
            'Old recordings deleted (or counted, on a dry run).',
          ),
          '401': error('Missing or wrong cron secret.'),
          '500': error('Listing or deleting recordings failed.'),
          '503': error('No cron secret is configured on the server.'),
        },
      },
    },
    '/api/cron/reminders': {
      get: {
        operationId: 'runReminders',
        tags: ['Scheduler'],
        summary: 'Run the minute jobs',
        description: [
          'Runs everything that has to happen on time:',
          '',
          '- **notifications**: sends due WhatsApp, email and SMS messages (trial messages A–I, class reminders, invoice emails) and retries failed ones',
          '- **trialInvites**: emails trial classroom links still waiting',
          '- **smsReminders**: texts parents about classes starting in 10 minutes',
          '- **classrooms**: closes classrooms left open after their class',
          '',
          'A failing job doesn’t stop the others; each job’s result or error is in the response.',
          '',
          'The database calls this every minute with POST (pg_cron job `tth-server-tick`, which reads the URL and secret from the Supabase vault). Vercel Cron uses GET.',
        ].join('\n'),
        security: [{ cronSecret: [] }],
        responses: {
          '200': json(
            ref('MinuteJobsResponse'),
            'Jobs ran. A job that failed reports its error.',
          ),
          '401': error('Missing or wrong cron secret.'),
          '500': json(
            ref('MinuteJobsResponse'),
            'Every job failed. Each job’s error is listed.',
          ),
          '503': error('No cron secret is configured on the server.'),
        },
      },
      post: {
        operationId: 'runRemindersPost',
        tags: ['Scheduler'],
        summary: 'Run the minute jobs (POST)',
        description:
          'Same as the GET form. This is what the database’s minute job calls.',
        security: [{ cronSecret: [] }],
        responses: {
          '200': json(
            ref('MinuteJobsResponse'),
            'Jobs ran. A job that failed reports its error.',
          ),
          '401': error('Missing or wrong cron secret.'),
          '500': json(
            ref('MinuteJobsResponse'),
            'Every job failed. Each job’s error is listed.',
          ),
          '503': error('No cron secret is configured on the server.'),
        },
      },
    },
    '/api/whatsapp/webhook': {
      get: {
        operationId: 'whatsAppWebhookVerify',
        tags: ['Webhooks'],
        summary: 'WhatsApp webhook check',
        description:
          'Meta calls this once when the webhook is saved in the Meta app (WhatsApp › Configuration › Webhook). It answers with `hub.challenge` when `hub.verify_token` matches `WHATSAPP_VERIFY_TOKEN`.',
        parameters: [
          {
            name: 'hub.mode',
            in: 'query',
            required: true,
            schema: { type: 'string', enum: ['subscribe'] },
          },
          {
            name: 'hub.verify_token',
            in: 'query',
            required: true,
            schema: { type: 'string' },
            description: 'Must equal `WHATSAPP_VERIFY_TOKEN`.',
          },
          {
            name: 'hub.challenge',
            in: 'query',
            required: true,
            schema: { type: 'string' },
            description: 'Sent back as the response body.',
          },
        ],
        responses: {
          '200': {
            description: 'Verified. The body is `hub.challenge`.',
            content: {
              'text/plain': {
                schema: { type: 'string', example: '1158201444' },
              },
            },
          },
          '403': {
            description:
              'The token doesn’t match, or `WHATSAPP_VERIFY_TOKEN` isn’t set.',
          },
        },
      },
      post: {
        operationId: 'whatsAppWebhook',
        tags: ['Webhooks'],
        summary: 'WhatsApp delivery updates and replies',
        description: [
          'Meta posts message status changes (sent, delivered, read, failed) and parents’ replies here. Status changes update the message log under Reminders & Follow-ups › Messages.',
          '',
          'Replies show in the sales WhatsApp view and notify the family’s rep. `STOP` opts the number out of follow-ups (class reminders and invoices still go), `START` opts back in, and `YES` creates a call-back follow-up.',
          '',
          'The body is checked against `X-Hub-Signature-256` with `WHATSAPP_APP_SECRET`, so it must be the exact bytes Meta sent. Repeated deliveries of the same event are ignored.',
        ].join('\n'),
        parameters: [
          {
            name: 'X-Hub-Signature-256',
            in: 'header',
            required: true,
            schema: { type: 'string', example: 'sha256=5d41402abc4b2a76…' },
            description:
              'HMAC-SHA256 of the raw body with the Meta app secret.',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                description:
                  'Meta’s webhook payload: `entry[].changes[].value` with `statuses` and `messages`.',
              },
            },
          },
        },
        responses: {
          '200': { description: 'Received.' },
          '400': { description: 'The body isn’t JSON.' },
          '401': {
            description:
              'Missing or wrong signature, or `WHATSAPP_APP_SECRET` isn’t set.',
          },
        },
      },
    },
    '/api/calls/voice': {
      post: {
        operationId: 'voiceCallback',
        tags: ['Webhooks'],
        summary: 'Africa’s Talking voice callback',
        description: [
          'Africa’s Talking calls this when a platform call is answered and when it ends. Set it as the voice number’s callback URL, with `token` set to `AT_VOICE_CALLBACK_TOKEN`.',
          '',
          'When the rep answers (`isActive=1`) it replies with XML that dials the parent, recorded if `AT_VOICE_RECORD` is on. When the call ends it saves the outcome, length, cost and recording on the call log and adds a note to the follow-up.',
        ].join('\n'),
        parameters: [
          {
            name: 'token',
            in: 'query',
            required: true,
            schema: { type: 'string' },
            description: 'Must equal `AT_VOICE_CALLBACK_TOKEN`.',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/x-www-form-urlencoded': {
              schema: ref('VoiceCallback'),
            },
          },
        },
        responses: {
          '200': {
            description:
              'While the call is active: call instructions as XML. When it has ended: an empty body.',
            content: {
              'application/xml': {
                schema: {
                  type: 'string',
                  example:
                    '<?xml version="1.0" encoding="UTF-8"?><Response><Dial phoneNumbers="+254712345678" record="false" sequential="true" callerId="+254711000000"/></Response>',
                },
              },
            },
          },
          '403': {
            description: 'Wrong or missing token, or calls aren’t set up.',
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      supabaseAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'The signed-in user’s Supabase access token (`session.access_token`).',
      },
      cronSecret: {
        type: 'http',
        scheme: 'bearer',
        description: 'The cron secret configured on the server.',
      },
    },
    responses: {
      TooManyRequests: {
        description: 'Rate limit reached. Try again after `Retry-After`.',
        headers: {
          'Retry-After': {
            description: 'Seconds until the limit resets.',
            schema: { type: 'integer' },
          },
        },
        content: { 'application/json': { schema: ref('Error') } },
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string', example: 'Enter a valid email address.' },
        },
      },
      Success: {
        type: 'object',
        required: ['success'],
        properties: { success: { type: 'boolean', example: true } },
      },
      ClassroomError: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string' },
          opensAt: {
            type: 'string',
            format: 'date-time',
            description: 'When the class opens, if it hasn’t yet.',
          },
        },
      },
      ClassroomTokenRequest: {
        type: 'object',
        required: ['roomId', 'identity', 'name'],
        properties: {
          roomId: { ...IDENTIFIER, example: 'math-101-a' },
          identity: {
            ...IDENTIFIER,
            description: 'Unique per participant.',
            example: 'student_42',
          },
          name: {
            type: 'string',
            minLength: 1,
            maxLength: 80,
            description: 'Display name in the call.',
            example: 'Amina W.',
          },
          role: {
            type: 'string',
            enum: ['participant', 'host'],
            default: 'participant',
            description:
              'What to join as. `host` is refused unless the caller may host.',
          },
        },
      },
      ClassroomTokenResponse: {
        type: 'object',
        required: ['serverUrl', 'token', 'role'],
        properties: {
          serverUrl: {
            type: 'string',
            example: 'wss://example.livekit.cloud',
          },
          token: { type: 'string', description: 'LiveKit access token.' },
          role: { type: 'string', enum: ['participant', 'host'] },
        },
      },
      AiChatRequest: {
        type: 'object',
        required: ['mode', 'roomId', 'messages'],
        properties: {
          mode: { type: 'string', enum: ['help', 'student'] },
          roomId: { ...IDENTIFIER, example: '50813276' },
          messages: {
            type: 'array',
            maxItems: 20,
            description:
              'The conversation so far, oldest first, ending with the question.',
            items: {
              type: 'object',
              required: ['role', 'text'],
              properties: {
                role: { type: 'string', enum: ['user', 'assistant'] },
                text: { type: 'string', maxLength: 2000 },
              },
            },
          },
        },
      },
      ClassroomEndRequest: {
        type: 'object',
        required: ['roomId'],
        properties: { roomId: { ...IDENTIFIER, example: 'math-101-a' } },
      },
      CreateUserRequest: {
        type: 'object',
        required: ['email', 'fullName', 'role'],
        properties: {
          email: {
            type: 'string',
            format: 'email',
            maxLength: 254,
            example: 'parent@example.com',
          },
          fullName: {
            type: 'string',
            maxLength: 120,
            example: 'Amina Wanjiku',
          },
          role: {
            type: 'string',
            enum: [
              'student',
              'tutor',
              'marketer',
              'operations_admin',
              'tech_admin',
              'owner',
            ],
          },
          meetLink: {
            type: 'string',
            format: 'uri',
            description: 'Tutors only. Must be https.',
            example: 'https://meet.google.com/abc-defg-hij',
          },
          subscriptionTier: {
            type: 'string',
            maxLength: 60,
            default: 'Starter',
            description: 'Students only.',
          },
          totalClasses: {
            type: 'integer',
            minimum: 0,
            maximum: 1000,
            description: 'Students only.',
            example: 8,
          },
          classesRemaining: {
            type: 'integer',
            minimum: 0,
            maximum: 1000,
            description: 'Students only.',
            example: 8,
          },
        },
      },
      CreateUserResponse: {
        type: 'object',
        required: ['id', 'email', 'role', 'temporaryPassword'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string' },
          temporaryPassword: {
            type: 'string',
            description: 'Shown once. Give it to the person to sign in with.',
            example: 'Hk7q-Xm2P-wd9R-42',
          },
        },
      },
      ReceiptRequest: {
        type: 'object',
        required: [
          'studentName',
          'parentEmail',
          'planName',
          'billingCycle',
          'currency',
          'amountPaid',
          'gatewayMethod',
          'transactionId',
          'receiptNumber',
        ],
        properties: {
          studentName: { type: 'string', example: 'Amina Wanjiku' },
          parentEmail: {
            type: 'string',
            format: 'email',
            example: 'parent@example.com',
          },
          planName: { type: 'string', example: 'Junior Coders' },
          billingCycle: { type: 'string', example: 'Monthly' },
          currency: { type: 'string', example: 'KES' },
          amountPaid: {
            oneOf: [{ type: 'number' }, { type: 'string' }],
            example: 4500,
          },
          gatewayMethod: { type: 'string', example: 'M-Pesa' },
          transactionId: { type: 'string', example: 'SKL3H7XQ2P' },
          receiptNumber: { type: 'string', example: 'TTH-2026-0001' },
        },
      },
      CurriculumRequest: {
        type: 'object',
        required: ['email'],
        properties: {
          email: {
            type: 'string',
            format: 'email',
            maxLength: 254,
            example: 'parent@example.com',
          },
        },
      },
      PushRequest: {
        type: 'object',
        required: ['tutor_id', 'title', 'body'],
        properties: {
          tutor_id: { type: 'string', format: 'uuid' },
          title: { type: 'string', example: 'New class booked' },
          body: { type: 'string', example: 'Tomorrow at 4:00 PM' },
        },
      },
      Ok: {
        type: 'object',
        required: ['ok'],
        properties: { ok: { type: 'boolean', example: true } },
      },
      JobError: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string', description: 'Why the job failed.' },
        },
      },
      EmailStatus: {
        type: 'object',
        required: ['ready'],
        properties: {
          ready: { type: 'boolean', example: true },
          reason: {
            type: 'string',
            description: 'Why email can’t be sent, when `ready` is false.',
          },
        },
      },
      TrialInviteRequest: {
        type: 'object',
        properties: {
          resend: {
            type: 'boolean',
            default: false,
            description: 'Send again even if the invite was already sent.',
          },
        },
      },
      TrialInviteResult: {
        type: 'object',
        required: ['status', 'to', 'error'],
        properties: {
          status: { type: 'string', enum: ['sent', 'skipped', 'failed'] },
          to: {
            type: 'string',
            format: 'email',
            nullable: true,
            example: 'parent@example.com',
          },
          error: {
            type: 'string',
            nullable: true,
            description: 'Why it was skipped or failed.',
          },
        },
      },
      GuestLinkResponse: {
        type: 'object',
        required: ['url'],
        properties: {
          url: {
            type: 'string',
            format: 'uri',
            example:
              'https://www.techtalk-hub.com/classroom/trial-k3x9p2?join=1#guest=1796220000.Zx8…',
          },
        },
      },
      ChannelStatus: {
        type: 'object',
        properties: {
          whatsapp: {
            type: 'object',
            properties: {
              api: {
                type: 'boolean',
                description:
                  'WhatsApp Cloud API keys are set, so messages send by themselves. When false they wait for a rep to send by hand.',
              },
              webhook: {
                type: 'boolean',
                description: 'Delivery updates and replies can be received.',
              },
            },
          },
          email: {
            type: 'object',
            properties: {
              providers: {
                type: 'array',
                items: { type: 'string', enum: ['smtp', 'resend'] },
                description: 'Email providers set up, in the order tried.',
                example: ['smtp'],
              },
            },
          },
          sms: {
            type: 'boolean',
            description: 'Africa’s Talking SMS keys are set.',
          },
          calls: {
            type: 'object',
            properties: {
              clickToCall: {
                type: 'boolean',
                description: 'Calling through the platform is set up.',
              },
            },
          },
          scheduler: {
            type: 'object',
            properties: {
              cronSecret: {
                type: 'boolean',
                description: '`CRON_SECRET` is set, so the minute job can run.',
              },
            },
          },
        },
      },
      EngineRun: {
        type: 'object',
        description: 'What one run of the message queue did.',
        properties: {
          claimed: {
            type: 'integer',
            description: 'Messages picked up.',
            example: 4,
          },
          sent: { type: 'integer', example: 3 },
          queuedForManual: {
            type: 'integer',
            description:
              'WhatsApp messages put in the rep’s queue to send by hand (no API keys yet).',
            example: 1,
          },
          deferred: {
            type: 'integer',
            description:
              'Held until 08:00 in the family’s time zone (communication hours).',
          },
          retrying: {
            type: 'integer',
            description:
              'Will be tried again: after a failure, or in 30 minutes if the channel’s keys aren’t set.',
          },
          failed: {
            type: 'integer',
            description:
              'Gave up after the last try, or the message was invalid.',
          },
          cancelled: {
            type: 'integer',
            description: 'Dropped because the number opted out.',
          },
        },
      },
      ClassroomSweep: {
        type: 'object',
        properties: {
          checked: {
            type: 'integer',
            description: 'Live classrooms looked at.',
            example: 2,
          },
          closed: {
            type: 'integer',
            description: 'Closed because their class was over.',
            example: 1,
          },
        },
      },
      NotificationRunResponse: {
        type: 'object',
        properties: {
          skipped: {
            type: 'boolean',
            description:
              'True when a run happened less than 20 seconds ago. Nothing else is returned then.',
          },
          engine: { oneOf: [ref('EngineRun'), ref('JobError')] },
          classrooms: { oneOf: [ref('ClassroomSweep'), ref('JobError')] },
        },
      },
      MinuteJobsResponse: {
        type: 'object',
        required: ['ok'],
        properties: {
          ok: {
            type: 'boolean',
            description: 'False only when every job failed.',
            example: true,
          },
          notifications: { oneOf: [ref('EngineRun'), ref('JobError')] },
          trialInvites: {
            oneOf: [{ type: 'string', enum: ['ok'] }, ref('JobError')],
          },
          smsReminders: {
            oneOf: [{ type: 'string', enum: ['ok'] }, ref('JobError')],
          },
          classrooms: { oneOf: [ref('ClassroomSweep'), ref('JobError')] },
        },
      },
      CallStatus: {
        type: 'object',
        required: ['clickToCall', 'myPhone'],
        properties: {
          clickToCall: {
            type: 'boolean',
            description: 'Calling through the platform is set up.',
          },
          myPhone: {
            type: 'string',
            nullable: true,
            description:
              'The rep’s saved phone, which the platform rings first.',
            example: '+254712345678',
          },
        },
      },
      ClickToCallRequest: {
        type: 'object',
        required: ['to'],
        properties: {
          to: {
            type: 'string',
            description:
              'The parent’s phone. A number starting with 0 is read as Kenyan; other countries need their country code.',
            example: '0712 345 678',
          },
          followUpId: {
            type: 'string',
            format: 'uuid',
            description: 'Log the call on this follow-up.',
          },
          leadId: {
            type: 'string',
            format: 'uuid',
            description: 'Log the call on this lead.',
          },
        },
      },
      ClickToCallResponse: {
        type: 'object',
        required: ['callId', 'message'],
        properties: {
          callId: { type: 'string', format: 'uuid' },
          message: {
            type: 'string',
            example:
              'Your phone will ring now. Answer it and you’ll be connected to the parent.',
          },
        },
      },
      VoiceCallback: {
        type: 'object',
        description: 'Fields Africa’s Talking sends. All arrive as text.',
        properties: {
          sessionId: { type: 'string' },
          isActive: {
            type: 'string',
            enum: ['0', '1'],
            description: '`1` while the call is up, `0` once it has ended.',
          },
          durationInSeconds: { type: 'string', example: '184' },
          amount: { type: 'string', example: '15.00' },
          currencyCode: { type: 'string', example: 'KES' },
          recordingUrl: { type: 'string', format: 'uri' },
          status: { type: 'string', example: 'Success' },
          callSessionState: { type: 'string' },
          hangupCause: { type: 'string', example: 'NORMAL_CLEARING' },
        },
      },
    },
  },
}

/** Each endpoint once per method, in document order, for listings. */
export function apiOperations() {
  return Object.entries(openApiDocument.paths).flatMap(([path, item]) =>
    (['get', 'post'] as const).flatMap((method) => {
      const operation = item[method]
      return operation ? [{ path, method, operation }] : []
    }),
  )
}
