import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client, isRouter, lastRole, state } from './harness.ts'
const { config } = await import('../server/config.ts')
const { calculate } = await import('../server/integrations/money.ts')
const { tagFilters } = await import('../server/tools/geo.ts')
const { toolsFor } = await import('../server/tools/registry.ts')
const { allAgents } = await import('../server/agents/registry.ts')

const loc = { location: { lat: 28.627, lon: 77.365 } }
/** Runs one tool through a real chat turn and returns what the model was told. */
async function use(name: string, args: object, agent = 'daily', c?: Client, conv?: string) {
  c ??= await Client.guest(); conv ??= await c.conv({ agent }); await c.req('PATCH', `/api/conversations/${conv}`, loc)
  let told = ''
  state.chat = b => isRouter(b) ? { json: { agent, also: [], reason: '' } } : lastRole(b) === 'tool' ? (told = b.messages.at(-1).content, { text: 'Done.' }) : { tools: [[name, args]] }
  const r = await c.say(conv, 'please help'); return { ...r, told, c, conv, tools: state.chats.at(-1).tools?.map((t: any) => t.function.name) as string[] }
}

test('every built-in agent can use the shared tools, and made agents only their skills', () => {
  for (const a of allAgents()) { const t = toolsFor(a.tools, 'web'); for (const n of ['find_places', 'web_search', 'look_up', 'convert_currency', 'calculate', 'read_page', 'request_call', 'compare_by_phone']) assert.ok(t.includes(n), `${a.id} ${n}`) }
  assert.ok(!toolsFor([], 'phone').includes('compare_by_phone'), 'its card only shows on the web')
  assert.deepEqual(toolsFor(['helplines'], 'web', ['money']).sort(), ['calculate', 'convert_currency', 'helplines'])
})
test('any kind of place can be searched, with map tags checked and a name search as backup', async () => {
  assert.deepEqual(tagFilters(['shop=florist', 'craft=Carpenter', 'shop=x"];out;', 'user=bob']), ['["shop"="florist"]', '["craft"="carpenter"]'])
  const r = await use('find_places', { query: 'cobbler', osm_tags: ['craft=cobbler', 'a=b"](1);'] }, 'tutor')
  assert.equal(r.cards[0].name, 'City Cobbler'); assert.equal(r.cards[0].phone, '+919811100001'); assert.match(r.told, /matched by name only/); assert.ok(!state.overpass.join().includes('](1);'))
  assert.match((await use('find_places', {})).told, /category or a query/)
  assert.match((await use('find_places', { category: 'restaurant', query: 'vegan restaurant', open_now: true })).told, /cannot check for .*vegan.*cannot check what is open/)
})
test('repeated searches show each place once', async () => {
  const c = await Client.guest(), conv = await c.conv({ agent: 'daily' }); await c.req('PATCH', `/api/conversations/${conv}`, loc)
  state.chat = b => lastRole(b) === 'tool' ? { text: 'Done.' } : { tools: [['find_places', { category: 'hospital' }], ['find_places', { category: 'hospital', with_phone: true }]] }
  const names = (await c.say(conv, 'hospitals')).cards.map(x => x.name); assert.equal(new Set(names).size, names.length); assert.ok(names.length)
})
test('sources that are not connected are named to the model and in the status', async () => {
  const r = await use('calculate', { expression: '1+1' }), sys = state.chats.at(-1).messages[0].content
  assert.match(sys, /NOT CONNECTED ON THIS SERVER: [^\n]*web_search/)
  const s = (await r.c.req('GET', '/api/status')).data.sources
  assert.deepEqual(s.find((x: any) => x.name === 'Web search').missing, ['TAVILY_API_KEY']); assert.deepEqual(s.find((x: any) => x.name === 'Wikipedia').missing, [])
})
test('facts, currency and sums come from their sources', async () => {
  const wiki = await use('look_up', { topic: 'Hampi' }); assert.equal(wiki.cards[0].site, 'wikipedia.org')
  assert.match((await use('convert_currency', { amount: 250, from: 'usd', to: 'INR' })).told, /"result":22500.*2026-12-28/)
  assert.match((await use('convert_currency', { amount: 1, from: 'USD', to: 'XXX' })).told, /No rate is published/)
  for (const [e, v] of [['(1250+340)*1.18/4', 469.05], ['500*18%', 90], ['2^3^2', 512], ['-3-2', -5], ['1,00,000 ÷ 4', 25000], ['0.1+0.2', 0.3]] as const) assert.equal(calculate(e), v, e)
  for (const e of ['1/0', 'process.exit()', '(1+2', '2 3 +', '']) assert.throws(() => calculate(e), Error, e)
})
test('a number on a web page can be called after approval, and is shown with its source', async () => {
  config.tavilyKey = 'k'
  try {
    state.hits = [{ title: 'Rao Pianos', url: 'https://rao.example/p', content: 'Piano lessons. Call 98222 00001.' }, { title: 'List', url: 'https://list.example', content: 'A 98222 00002, B 98222 00003' }]
    const r = await use('web_search', { query: 'piano teacher Noida' }); assert.deepEqual(r.cards.map(x => x.phone), ['+919822200001', undefined], 'several numbers on a page are not guessed between')
    const call = await use('request_call', { mode: 'ai_task', phone: '98222 00001', name: 'x', purpose: 'Ask about lessons', share: [] }, 'daily', r.c, r.conv)
    const card = call.cards.find(x => x.type === 'action'); assert.equal(card.call.name, 'Rao Pianos'); assert.equal(card.call.source, 'rao.example')
    state.page = 'Desk 98222 00004\nFees 98222 00005'; const p = await use('read_page', { url: 'https://rao.example/contact', title: 'Rao' }); assert.match(p.told, /Several numbers/); assert.equal(p.cards[0].phone, undefined)
    assert.match((await use('read_page', { url: 'file:///etc/passwd', title: 'x' })).told, /Invalid arguments/)
  } finally { config.tavilyKey = '' }
})
test('comparing by phone only uses numbers from the chat, and calls nobody', async () => {
  const n = state.twilio.length, first = await use('find_places', { category: 'hospital' })
  const bad = await use('compare_by_phone', { goal: 'Compare clinics in Noida', phones: ['9999999999'] }, 'daily', first.c, first.conv); assert.match(bad.told, /did not come from results/); assert.equal(bad.cards.length, 0)
  assert.match((await use('compare_by_phone', { goal: 'Compare clinics, call 9999999999' }, 'daily', first.c, first.conv)).told, /Leave phone numbers out/)
  const ok = await use('compare_by_phone', { goal: 'Compare clinics in Noida', phones: ['+911202400222'] }, 'daily', first.c, first.conv)
  const x = (await first.c.req('GET', '/api/investigations/' + ok.cards[0].id)).data
  assert.equal(x.status, 'draft'); assert.equal(x.find, false); assert.match(x.goal, /Test City Hospital, \+911202400222/); assert.equal(state.twilio.length, n)
})
