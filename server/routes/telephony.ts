import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { WebSocket } from 'ws'
import type { User } from '../auth.ts'
import { config } from '../config.ts'
import { id, one, q } from '../db.ts'
import { errText, log } from '../log.ts'
import { newConversation, runTurn } from '../orchestrator/engine.ts'
import { transcribe } from '../sarvam/speech.ts'
import { reverse } from '../tools/geo.ts'
import { callSig, isRecordingId, provider, sendWhatsapp, twilioAuth, twimlStream, validTwilio, whatsappReady } from '../telephony/providers.ts'
import { attach, claimStream, createInbound, saveRecording, setStatus, type LiveCall } from '../telephony/service.ts'
import type { Conversation, Loc } from '../types.ts'

const signed = (r: FastifyRequest) => validTwilio(r.headers['x-twilio-signature'] as string, r.url, (r.body ?? {}) as Record<string, string>)
const STATUS: Record<string, string> = { queued: 'queued', initiated: 'queued', ringing: 'ringing', answered: 'in-progress', 'in-progress': 'in-progress', completed: 'completed', busy: 'busy', 'no-answer': 'no-answer', failed: 'failed', canceled: 'canceled' }

export function telephonyRoutes(app: FastifyInstance) {
  app.post('/telephony/twilio/voice', async (r, rep) => {
    if (provider()?.name !== 'twilio' || !signed(r)) return rep.code(403).send('Forbidden')
    const b = r.body as Record<string, string>
    return rep.type('text/xml').send(twimlStream(await createInbound(b.CallSid, b.From)))
  })
  app.post('/telephony/twilio/status', async (r, rep) => {
    if (!signed(r)) return rep.code(403).send('Forbidden')
    const s = STATUS[(r.body as any).CallStatus]
    if (s) await setStatus((r.query as any).call, s)
    return rep.code(204).send()
  })
  app.post('/telephony/twilio/recording', async (r, rep) => {
    const b = r.body as Record<string, string>
    if (!signed(r)) return rep.code(403).send('Forbidden')
    if (b.RecordingStatus === 'completed' && isRecordingId(b.RecordingSid)) await saveRecording(String((r.query as any).call), b.RecordingSid)
    return rep.code(204).send()
  })
  app.post('/telephony/exotel/status', async (r, rep) => {
    const { call, k } = r.query as Record<string, string>
    if (!call || k !== callSig(call)) return rep.code(403).send('Forbidden')
    const s = STATUS[String((r.body as any)?.Status ?? '').toLowerCase()]
    if (s) await setStatus(call, s)
    return rep.code(204).send()
  })
  app.post('/telephony/twilio/whatsapp', async (r, rep) => {
    if (!whatsappReady() || !signed(r)) return rep.code(403).send('Forbidden')
    // Twilio gives webhooks a short deadline, so the answer goes out separately.
    void whatsapp(r.body as Record<string, string>).catch(e => log('error', 'whatsapp', { e: errText(e) }))
    return rep.type('text/xml').send('<Response/>')
  })
}

async function whatsapp(b: Record<string, string>) {
  const phone = b.From.replace('whatsapp:', '')
  // WhatsApp has already verified the sender's number.
  const user = await one<User>('select * from users where phone=$1', [phone]) ?? (await one<User>(`insert into users(id,name,phone) values($1,$2,$3) returning *`, [id(), (b.ProfileName || 'WhatsApp user').slice(0, 60), phone]))!
  const conv = await one<Conversation>('select * from conversations where user_id=$1 order by updated desc limit 1', [user.id]) ?? await newConversation(user.id)
  let text = (b.Body ?? '').slice(0, 4000), stt: string | undefined
  if (b.Latitude && b.Longitude) {
    const l: Loc = { lat: +b.Latitude, lon: +b.Longitude, label: await reverse(+b.Latitude, +b.Longitude) }
    conv.location = l
    await q('update conversations set location=$1 where id=$2', [JSON.stringify(l), conv.id])
    text ||= `My location is ${l.label}.`
  }
  if (b.MediaUrl0 && b.MediaContentType0?.startsWith('audio/') && new URL(b.MediaUrl0).hostname === 'api.twilio.com') {
    const m = await fetch(b.MediaUrl0, { headers: { authorization: twilioAuth() }, signal: AbortSignal.timeout(15_000) })
    const t = await transcribe(Buffer.from(await m.arrayBuffer()), b.MediaContentType0, conv.language).catch(() => null)
    if (!t?.text) return sendWhatsapp(b.From, 'Sorry, I could not hear that. Please send a voice note under 30 seconds, or type your message.')
    text = t.text; stt = t.language
  }
  if (!text) return sendWhatsapp(b.From, 'Please send a text, a voice note or your location.')
  let err = ''
  const r = await runTurn({ user, conv, text, sttLanguage: stt, channel: 'whatsapp', onEvent: e => { if (e.type === 'error') err = e.message } })
  await sendWhatsapp(b.From, r.text || err || 'Sorry, something went wrong. Please try again.')
}

/** Twilio Media Streams: 8 kHz mulaw both ways. */
export function twilioStream(ws: WebSocket) {
  let live: LiveCall | undefined, sid = ''
  const send = (o: object) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(o))
  const timer = setTimeout(() => { if (!sid) ws.close() }, 8000)
  let chain: Promise<void> = Promise.resolve()
  ws.on('message', raw => {
    const m = JSON.parse(raw.toString())
    if (m.event === 'media') return live?.session.audio(m.media.payload)
    chain = chain.then(async () => {
      if (m.event === 'start') {
        const call = await claimStream(String(m.start.customParameters?.token ?? ''))
        if (!call) { log('warn', 'stream.rejected'); return ws.close() }
        sid = m.start.streamSid
        if (!call.provider_sid) await q('update calls set provider_sid=$2 where id=$1', [call.id, m.start.callSid])
        live = await attach(call, {
          audio: b => send({ event: 'media', streamSid: sid, media: { payload: b } }), clear: () => send({ event: 'clear', streamSid: sid }),
          mark: n => send({ event: 'mark', streamSid: sid, mark: { name: n } }), close: () => ws.close(),
        }, { stt: { encoding: 'mulaw', rate: 8000 }, tts: { codec: 'mulaw', rate: 8000 } })
      } else if (m.event === 'mark') live?.session.played(m.mark.name)
      else if (m.event === 'dtmf') live?.dtmf(m.dtmf.digit)
      else if (m.event === 'stop') live?.session.close()
    }).catch(e => { log('error', 'twilio.stream', { e: errText(e) }); ws.close() })
  })
  ws.on('close', () => { clearTimeout(timer); void chain.then(() => live?.session.close()) })
}

/** Exotel AgentStream: 8 kHz 16-bit PCM, sent in 100 ms chunks that are multiples of 320 bytes. */
export function exotelStream(ws: WebSocket, key: string) {
  let live: LiveCall | undefined, sid = '', buf = Buffer.alloc(0)
  const send = (o: object) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(o))
  const chunk = (b: Buffer) => send({ event: 'media', stream_sid: sid, media: { payload: b.toString('base64') } })
  let chain: Promise<void> = Promise.resolve()
  ws.on('message', raw => {
    const m = JSON.parse(raw.toString())
    if (m.event === 'media') return live?.session.audio(m.media.payload)
    chain = chain.then(async () => {
      if (m.event === 'start') {
        const secret = config.exotel.streamSecret
        const t = secret.length >= 16 && key === `in-${secret}` ? await createInbound(m.start.call_sid, m.start.from) : key
        const call = await claimStream(t)
        if (!call) { log('warn', 'stream.rejected'); return ws.close() }
        sid = m.stream_sid ?? m.start.stream_sid
        live = await attach(call, {
          audio: b => { buf = Buffer.concat([buf, Buffer.from(b, 'base64')]); while (buf.length >= 1600) { chunk(buf.subarray(0, 1600)); buf = buf.subarray(1600) } },
          clear: () => { buf = Buffer.alloc(0); send({ event: 'clear', stream_sid: sid }) },
          mark: n => { if (buf.length) { chunk(Buffer.concat([buf, Buffer.alloc((320 - buf.length % 320) % 320)])); buf = Buffer.alloc(0) } send({ event: 'mark', stream_sid: sid, mark: { name: n } }) },
          close: () => ws.close(),
        }, { stt: { encoding: 'linear16', rate: 8000 }, tts: { codec: 'linear16', rate: 8000 } })
      } else if (m.event === 'mark') live?.session.played(m.mark.name)
      else if (m.event === 'dtmf') live?.dtmf(m.dtmf.digit)
      else if (m.event === 'stop') live?.session.close()
    }).catch(e => { log('error', 'exotel.stream', { e: errText(e) }); ws.close() })
  })
  ws.on('close', () => void chain.then(() => live?.session.close()))
}
