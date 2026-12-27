import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.DEMO_PORT = '0'; process.env.DEMO_FAST = '1'; process.env.LOG_SILENT = '1'
const { base } = await import('../demo/server.ts')

let cookie = ''
const req = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie }, body: body ? JSON.stringify(body) : undefined })
  const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]
  const text = await r.text(); assert.ok(r.ok, `${path}: ${text}`)
  return text
}
const ask = async (id: string, text: string) => (await req('POST', `/api/conversations/${id}/messages`, { text })).split('\n\n').filter(Boolean).map(l => JSON.parse(l.slice(6)))
const open = async () => JSON.parse(await req('POST', '/api/conversations', {})).id as string
await req('POST', '/api/session'); await req('POST', '/api/register', { email: 'demo@example.com', password: crypto.randomUUID(), name: 'Asha' })

for (const [text, agent, card] of [
  ['Find a hospital near me', 'health', 'place'], ['My car won’t start', 'vehicle', 'place'], ['EMI on ₹30 lakh at 8.5% for 20 years', 'finance', 'emi'],
  ['Photosynthesis Hindi mein samjhao', 'tutor', 'quiz'], ['Remind me to pay rent on the 1st at 10 am', 'daily', 'reminder'],
]) test(`demo story: ${text}`, async () => {
  const e = await ask(await open(), text)
  assert.equal(e.findLast(x => x.type === 'agent').agent, agent); assert.ok(e.some(x => x.type === 'card' && x.card.type === card)); assert.ok(e.some(x => x.type === 'text'))
})
test('demo mode lists its stories when asked something else', async () => {
  assert.match((await ask(await open(), 'tell me a joke')).filter(x => x.type === 'text').map(x => x.text).join(''), /demo mode[\s\S]*My car won’t start/)
})
test('demo call to a garage reports back about the garage', async () => {
  const id = await open(); await ask(id, 'My car won’t start')
  const action = (await ask(id, 'Please call Speedy Demo Garage for me.')).find(x => x.card?.type === 'action').card
  await req('POST', `/api/actions/${action.id}/approve`)
  for (let i = 0; i < 100; i++) {
    const last = JSON.parse(await req('GET', `/api/conversations/${id}`)).messages.at(-1).content
    if (/Outcome:/.test(last)) return assert.match(last, /₹300/)
    await new Promise(r => setTimeout(r, 100))
  }
  assert.fail('no summary arrived')
})
test('demo mode makes an agent that remembers and checks in', async () => {
  const draft = JSON.parse(await req('POST', '/api/agents/draft', { idea: 'A gym buddy who won’t let me skip' })); assert.equal(draft.name, 'Pehelwan')
  const a = JSON.parse(await req('POST', '/api/agents', draft)), id = JSON.parse(await req('POST', '/api/conversations', { agent: a.id })).id
  assert.ok((await ask(id, 'I love filter coffee')).some(x => x.card?.type === 'memory'))
  assert.match((await ask(id, 'What do you know about me?')).filter(x => x.type === 'text').map(x => x.text).join(''), /Loves filter coffee/)
  const conv = JSON.parse(await req('POST', `/api/agents/${a.id}/checkin`)).conversation; assert.match(JSON.parse(await req('GET', `/api/conversations/${conv}`)).messages.at(-1).content, /filter coffee/)
  for (const idea of ['My dadi, teaching me her recipes in Hinglish', 'Someone to quiz me for UPSC every night', 'A trip planner for broke weekends from Delhi', 'A calm friend for when I overthink', 'plant doctor']) assert.ok(JSON.parse(await req('POST', '/api/agents/draft', { idea })).name)
})
