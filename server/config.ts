import { existsSync } from 'node:fs'
if (!process.env.NO_DOTENV && existsSync('.env')) process.loadEnvFile('.env')

const env = (k: string, d = '') => (process.env[k] ?? '').trim() || d
const int = (k: string, d: number) => { const n = Number(env(k)); return Number.isFinite(n) && env(k) ? n : d }

export const config = {
  port: int('PORT', 8787),
  host: env('HOST', '127.0.0.1'),
  /** Public https origin, needed for phone webhooks. */
  publicUrl: env('PUBLIC_URL').replace(/\/$/, ''),
  /** Where people open the app. Used in links sent by email. */
  appUrl: (env('APP_URL') || env('PUBLIC_URL') || `http://localhost:${int('PORT', 8787)}`).replace(/\/$/, ''),
  email: { key: env('RESEND_API_KEY'), from: env('EMAIL_FROM'), base: env('RESEND_BASE_URL', 'https://api.resend.com'), logLinks: env('RESET_LINK_LOG') === '1' || !env('PUBLIC_URL') && ['127.0.0.1', 'localhost'].includes(env('HOST', '127.0.0.1')) },
  databaseUrl: env('DATABASE_URL'),
  dataDir: env('DATA_DIR', './data/pg'),
  retentionDays: int('TRANSCRIPT_RETENTION_DAYS', 30),
  sarvam: {
    key: env('SARVAM_API_KEY'),
    base: env('SARVAM_BASE_URL', 'https://api.sarvam.ai'),
    chatModel: env('SARVAM_CHAT_MODEL', 'sarvam-105b'),
    voiceModel: env('SARVAM_VOICE_MODEL', 'sarvam-105b-conversations'),
    sttModel: env('SARVAM_STT_MODEL', 'saaras:v4'),
  },
  googleKey: env('GOOGLE_PLACES_API_KEY'),
  tavilyKey: env('TAVILY_API_KEY'),
  tavilyUrl: env('TAVILY_BASE_URL', 'https://api.tavily.com'),
  wikipediaUrl: env('WIKIPEDIA_URL', 'https://en.wikipedia.org'),
  exchangeUrl: env('EXCHANGE_RATE_URL', 'https://api.frankfurter.dev'),
  adzuna: { id: env('ADZUNA_APP_ID'), key: env('ADZUNA_APP_KEY') },
  dataGovKey: env('DATA_GOV_IN_API_KEY'),
  nominatimUrl: env('NOMINATIM_URL', 'https://nominatim.openstreetmap.org'),
  overpassUrls: env('OVERPASS_URLS', 'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter').split(','),
  telephony: env('TELEPHONY_PROVIDER') as '' | 'twilio' | 'exotel' | 'livekit',
  livekit: {
    url: env('LIVEKIT_URL'), apiKey: env('LIVEKIT_API_KEY'), apiSecret: env('LIVEKIT_API_SECRET'),
    sipTrunk: env('LIVEKIT_SIP_TRUNK_ID'), number: env('LIVEKIT_SIP_NUMBER'),
    // Blank means the agent auto-joins every room (best for the free playground test). Set a name only for explicit SIP dispatch.
    agentName: env('LIVEKIT_AGENT_NAME'),
  },
  // When both are set, the whole site is locked behind this one shared code (e.g. for private judging). Blank means open to all.
  access: { user: env('ACCESS_USER'), pass: env('ACCESS_PASS') },
  twilio: {
    base: env('TWILIO_BASE_URL', 'https://api.twilio.com'),
    sid: env('TWILIO_ACCOUNT_SID'), token: env('TWILIO_AUTH_TOKEN'),
    number: env('TWILIO_PHONE_NUMBER'), whatsapp: env('TWILIO_WHATSAPP_NUMBER'),
  },
  exotel: {
    base: env('EXOTEL_BASE_URL', 'https://api.in.exotel.com'),
    sid: env('EXOTEL_ACCOUNT_SID'), key: env('EXOTEL_API_KEY'), token: env('EXOTEL_API_TOKEN'),
    number: env('EXOTEL_PHONE_NUMBER'), streamSecret: env('EXOTEL_STREAM_SECRET'),
  },
  limits: { callsPerDay: int('MAX_CALLS_PER_DAY', 10), callSeconds: int('MAX_CALL_SECONDS', 600), turnsPerMinute: int('MAX_TURNS_PER_MINUTE', 20) },
}
export const USER_AGENT = 'yapper-prototype/0.1'
