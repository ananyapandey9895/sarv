import { createHmac, timingSafeEqual } from 'node:crypto'
import { config } from '../config.ts'
import { livekitProvider, livekitReady, missingLivekit } from '../livekit/provider.ts'
import { log } from '../log.ts'

export interface Capabilities { inbound: boolean; aiOutbound: boolean; bridge: boolean; transfer: boolean; conference: boolean; whatsapp: boolean; record: boolean }
export interface Provider {
  name: 'twilio' | 'exotel' | 'livekit'; number: string; can: Capabilities
  /** Rings a number and connects it to our AI voice stream. */
  dialAi(to: string, callId: string, token: string, record?: boolean): Promise<string>
  /** Rings the user, then dials the business and joins the two. */
  bridge?(user: string, business: string, callId: string): Promise<string>
  /** Moves a live call to another number. */
  transfer?(sid: string, to: string): Promise<void>
  /** Ends a call that is ringing or connected. */
  hangUp?(sid: string): Promise<void>
}
export const xml = (s: string) => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
export const wsOrigin = () => config.publicUrl.replace(/^http/, 'ws')
export const twimlStream = (token: string) => `<Response><Connect><Stream url="${xml(wsOrigin())}/telephony/twilio/stream"><Parameter name="token" value="${xml(token)}"/></Stream></Connect></Response>`

export function twilioSignature(url: string, params: Record<string, string>, authToken: string) {
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join('')
  return createHmac('sha1', authToken).update(data).digest('base64')
}
export function validTwilio(sig: string | undefined, path: string, params: Record<string, string>) {
  if (!sig || !config.twilio.token) return false
  const a = Buffer.from(sig), b = Buffer.from(twilioSignature(config.publicUrl + path, params, config.twilio.token))
  return a.length === b.length && timingSafeEqual(a, b)
}
const basic = (u: string, p: string) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64')
export const twilioAuth = () => basic(config.twilio.sid, config.twilio.token)

async function twilio(path: string, form: [string, string][]) {
  const r = await fetch(`${config.twilio.base}/2010-04-01/Accounts/${config.twilio.sid}/${path}`, { method: 'POST', headers: { authorization: twilioAuth() }, body: new URLSearchParams(form), signal: AbortSignal.timeout(15_000) })
  const j = await r.json().catch(() => ({})) as any
  if (!r.ok) {
    log('warn', 'twilio.error', { status: r.status, code: j.code })
    if (/trial accounts have limited parameter access|upgrade your account to unlock full functionality/i.test(String(j.message))) {
      throw new Error('Twilio trial cannot run Yapper’s live AI phone call. Upgrade the Twilio account for custom Media Streams, or use the browser Talk button to test the agent for free.')
    }
    throw new Error(j.message ? `Twilio: ${j.message}` : `Twilio returned ${r.status}.`)
  }
  return j
}
export const sendWhatsapp = async (to: string, body: string) => {
  for (let i = 0; i < body.length; i += 1500) await twilio('Messages.json', [['To', to], ['From', 'whatsapp:' + config.twilio.whatsapp.replace(/^whatsapp:/, '')], ['Body', body.slice(i, i + 1500)]])
}
const twilioProvider: Provider = {
  name: 'twilio', get number() { return config.twilio.number },
  can: { inbound: true, aiOutbound: true, bridge: true, transfer: true, conference: false, whatsapp: false, record: true },
  dialAi: (to, callId, token, record) => dial(to, callId, twimlStream(token), record ? [['Record', 'true'], ['RecordingStatusCallback', `${config.publicUrl}/telephony/twilio/recording?call=${callId}`], ['RecordingStatusCallbackEvent', 'completed']] : []),
  hangUp: async sid => { await twilio(`Calls/${sid}.json`, [['Status', 'completed']]) },
  bridge: (user, business, callId) => dial(user, callId, `<Response><Say>Connecting your call.</Say><Dial callerId="${xml(config.twilio.number)}" timeLimit="${config.limits.callSeconds}"><Number>${xml(business)}</Number></Dial></Response>`),
  transfer: async (sid, to) => { await twilio(`Calls/${sid}.json`, [['Twiml', `<Response><Say>Connecting you now.</Say><Dial callerId="${xml(config.twilio.number)}"><Number>${xml(to)}</Number></Dial></Response>`]]) },
}
const dial = async (to: string, callId: string, twiml: string, extra: [string, string][] = []) => (await twilio('Calls.json', [
  ['To', to], ['From', config.twilio.number], ['Twiml', twiml], ['TimeLimit', String(config.limits.callSeconds)], ['Timeout', '40'],
  ['StatusCallback', `${config.publicUrl}/telephony/twilio/status?call=${callId}`], ...['initiated', 'ringing', 'answered', 'completed'].map((e): [string, string] => ['StatusCallbackEvent', e]), ...extra,
])).sid as string

export const isRecordingId = (s: unknown): s is string => /^RE[0-9a-f]{32}$/.test(String(s))
const recordingUrl = (sid: string, ext: string) => `${config.twilio.base}/2010-04-01/Accounts/${config.twilio.sid}/Recordings/${sid}.${ext}`
/** Recordings stay with Twilio and are only fetched for the person who made the call. */
export async function fetchRecording(sid: string) {
  const r = await fetch(recordingUrl(sid, 'mp3'), { headers: { authorization: twilioAuth() }, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`Twilio returned ${r.status} for the recording.`)
  return Buffer.from(await r.arrayBuffer())
}
export async function deleteRecording(sid: string) {
  const r = await fetch(recordingUrl(sid, 'json'), { method: 'DELETE', headers: { authorization: twilioAuth() }, signal: AbortSignal.timeout(15_000) })
  if (!r.ok && r.status !== 404) throw new Error(`Twilio returned ${r.status}.`)
}

/** Exotel callbacks aren't signed, so our callback URL carries its own signature. */
export const callSig = (callId: string) => createHmac('sha256', config.exotel.token || 'unset').update(callId).digest('hex').slice(0, 32)
const exotelProvider: Provider = {
  name: 'exotel', get number() { return config.exotel.number },
  can: { inbound: true, aiOutbound: true, bridge: false, transfer: false, conference: false, whatsapp: false, record: false },
  dialAi: async (to, callId, token) => {
    const f = new FormData()
    const fields: [string, string][] = [['From', to], ['CallerId', config.exotel.number], ['StreamUrl', `${wsOrigin()}/telephony/exotel/stream/${token}`], ['StreamType', 'bidirectional'], ['TimeLimit', String(config.limits.callSeconds)],
      ['StatusCallback', `${config.publicUrl}/telephony/exotel/status?call=${callId}&k=${callSig(callId)}`], ['StatusCallbackEvents[]', 'answered'], ['StatusCallbackEvents[]', 'terminal']]
    for (const [k, v] of fields) f.append(k, v)
    const r = await fetch(`${config.exotel.base}/v1/Accounts/${config.exotel.sid}/Calls/connect.json`, { method: 'POST', headers: { authorization: basic(config.exotel.key, config.exotel.token) }, body: f, signal: AbortSignal.timeout(15_000) })
    const j = await r.json().catch(() => ({})) as any
    if (!r.ok || !j.Call?.Sid) throw new Error(`Exotel: ${j.RestException?.Message ?? `returned ${r.status}`}`)
    return j.Call.Sid
  },
}
export function provider(): Provider | null {
  // LiveKit reaches its server over LIVEKIT_URL, so it needs no public https webhook address.
  if (config.telephony === 'livekit' && livekitReady()) return livekitProvider
  if (!/^https:/.test(config.publicUrl) && !process.env.NO_DOTENV) return null
  if (config.telephony === 'twilio' && config.twilio.sid && config.twilio.token && config.twilio.number) return twilioProvider
  if (config.telephony === 'exotel' && config.exotel.sid && config.exotel.key && config.exotel.token && config.exotel.number) return exotelProvider
  return null
}
export const whatsappReady = () => !!(config.twilio.sid && config.twilio.token && config.twilio.whatsapp && config.publicUrl)
export function missingTelephony(): string[] {
  if (config.telephony === 'livekit') return missingLivekit()
  const need: [string, string][] = config.telephony === 'exotel'
    ? [['PUBLIC_URL', config.publicUrl], ['EXOTEL_ACCOUNT_SID', config.exotel.sid], ['EXOTEL_API_KEY', config.exotel.key], ['EXOTEL_API_TOKEN', config.exotel.token], ['EXOTEL_PHONE_NUMBER', config.exotel.number]]
    : [['TELEPHONY_PROVIDER', config.telephony], ['PUBLIC_URL', config.publicUrl], ['TWILIO_ACCOUNT_SID', config.twilio.sid], ['TWILIO_AUTH_TOKEN', config.twilio.token], ['TWILIO_PHONE_NUMBER', config.twilio.number]]
  return need.filter(([, v]) => !v).map(([k]) => k)
}
