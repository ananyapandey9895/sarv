import assert from 'node:assert/strict'
import { test } from 'node:test'
import WebSocket from 'ws'
process.env.TELEPHONY_PROVIDER = 'exotel'
const { base, Client, state, until, hear, isRouter, isSummary, summary } = await import('./harness.ts')

test('Exotel: inbound stream answers in valid PCM chunks', async () => {
  state.chat = b => isSummary(b) ? summary : isRouter(b) ? { json: { agent: 'daily', also: [], reason: '' } } : { text: 'Sure, happy to help.' }
  const bad = new WebSocket(base.replace('http', 'ws') + '/telephony/exotel/stream/in-wrong'); let closed = false
  bad.on('open', () => bad.send('{"event":"start","stream_sid":"s","start":{"call_sid":"c","from":"09000000001"}}')); bad.on('close', () => { closed = true }); await until(() => closed, 'bad secret rejected')
  const ws = new WebSocket(base.replace('http', 'ws') + '/telephony/exotel/stream/in-a-long-stream-secret'), got: any[] = []
  ws.on('open', () => ws.send('{"event":"start","stream_sid":"s1","start":{"call_sid":"c1","from":"09000000001"}}'))
  ws.on('message', d => { const m = JSON.parse(d.toString()); got.push(m); if (m.event === 'mark') ws.send(JSON.stringify(m)) })
  await until(() => got.some(m => m.event === 'mark'), 'greeting')
  hear('remind me'); await until(() => state.ttsText.some(t => /happy to help/.test(t)))
  for (const m of got.filter(m => m.event === 'media')) { assert.equal(Buffer.from(m.media.payload, 'base64').length % 320, 0); assert.equal(m.stream_sid, 's1') }
  assert.equal(state.ttsConfig.at(-1).output_audio_codec, 'linear16'); assert.equal(state.ttsConfig.at(-1).speech_sample_rate, '8000')
  ws.close()
})
test('Exotel: outbound uses StreamUrl, and unsupported modes are not advertised', async () => {
  const c = await Client.member('x@example.com'), r = await c.req('POST', '/api/calls/me', { conversationId: await c.conv(), phone: '9000000005' })
  assert.equal(r.status, 200); assert.match(state.exotel[0], /StreamUrl/); assert.match(state.exotel[0], /bidirectional/)
  const s = (await c.req('GET', '/api/status')).data.telephony; assert.equal(s.can.transfer, false); assert.equal(s.can.bridge, false)
})
test('browser voice: speech in, events and audio out, same conversation', async () => {
  const c = await Client.guest(), id = await c.conv({ agent: 'tutor' })
  state.chat = () => ({ text: 'Gravity pulls things down.' })
  const anon = new WebSocket(`${base.replace('http', 'ws')}/ws/voice?conversation=${id}`); let refused = false; anon.on('error', () => { refused = true }); await until(() => refused, 'anonymous refused')
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/voice?conversation=${id}`, { headers: { cookie: c.cookie } }), ev: any[] = []; let audio = 0; const n = state.stt.length
  ws.on('message', (d, bin) => { if (bin) audio += (d as Buffer).length; else ev.push(JSON.parse(d.toString())) })
  await until(() => state.stt.length > n); hear('explain gravity')
  await until(() => ev.some(e => e.type === 'mark') && audio > 0, 'spoken reply'); assert.ok(ev.some(e => e.type === 'turn' && e.event.type === 'done'))
  assert.equal((await c.req('GET', `/api/conversations/${id}`)).data.messages[0].channel, 'voice'); ws.close()
})
