import { z } from 'zod'
import { BRAND } from '../../shared/brand.ts'
import type { Skill } from '../../shared/agent.ts'
import { addMemory, isCustom } from '../agents/custom.ts'
import { allAgents, getAgent } from '../agents/registry.ts'
import { config } from '../config.ts'
import { id, metric, one, q } from '../db.ts'
import { errText, log } from '../log.ts'
import { HELPLINES, helplineCards, isEmergencyNumber, phoneKey, phonesIn } from '../orchestrator/safety.ts'
import type { ToolSpec } from '../sarvam/llm.ts'
import type { CallRequest, Card, Channel, Contact, Loc, ToolCtx, ToolResult } from '../types.ts'
import { CATEGORIES, findPlaces, geocode, normPhone, route, weather } from './geo.ts'
import { numbersIn } from './phones.ts'
import { GOV, jobs, mandi, NotConfigured, priceIn, PROPERTY, webSearch, type Hit } from './web.ts'

/** One thing the assistant can do. Adding a capability takes one registerTool call, usually in a new file in server/integrations. */
interface Extras {
  /** Shown while it runs. */ label?: string
  /** Every built-in agent can use it, whatever its speciality. */ common?: boolean
  /** Agents people make get it with this skill. */ skill?: Skill
  /** Makes a card only the web app can show. */ webOnly?: boolean
  /** The live service behind it, and the settings it still needs. */ source?: { name: string; for: string; missing: () => string[] }
}
interface Tool extends Extras { name: string; description: string; schema: z.ZodType; run: (a: any, c: ToolCtx) => Promise<ToolResult> }
const tools = new Map<string, Tool>()
export const registerTool = <S extends z.ZodType>(t: { name: string; description: string; schema: S; run: (a: z.infer<S>, c: ToolCtx) => Promise<ToolResult> } & Extras) => { if (tools.has(t.name)) throw new Error(`Duplicate tool ${t.name}`); tools.set(t.name, t as Tool) }
const COMMON_TOOLS = ['find_places', 'web_search', 'official_search', 'get_route', 'get_weather', 'helplines', 'create_reminder', 'request_call']
/** What an agent can use: its own tools, plus the shared ones, or the ones its skills bring. */
export function toolsFor(own: string[], channel: Channel, skills?: readonly string[]) {
  const extra = [...tools.values()].filter(t => skills ? t.skill && skills.includes(t.skill) : t.common).map(t => t.name)
  return [...new Set([...own, ...(skills ? [] : COMMON_TOOLS), ...extra])].filter(n => channel === 'web' || !tools.get(n)?.webOnly)
}
export const toolLabel = (name: string) => tools.get(name)?.label
/** Every outside service, for the Settings page and for telling the model what isn't connected. */
export const sources = () => [...new Map([...tools.values()].filter(t => t.source).map(t => [t.source!.name, { name: t.source!.name, for: t.source!.for, missing: t.source!.missing() }])).values()]
export const notConnected = (names: string[]) => names.filter(n => tools.get(n)?.source?.missing().length)
const tavily = { name: 'Web search', for: 'Current facts, prices, news and listing pages', missing: () => config.tavilyKey ? [] : ['TAVILY_API_KEY'] }

export function toolSpecs(names: string[]): ToolSpec[] {
  return names.map(n => tools.get(n)).filter(t => !!t).map(t => {
    const { $schema: _, ...parameters } = z.toJSONSchema(t.schema, { io: 'input' }) as any
    return { type: 'function', function: { name: t.name, description: t.description, parameters } }
  })
}
export async function runTool(name: string, rawArgs: string, ctx: ToolCtx, allowed: string[]): Promise<ToolResult> {
  const t0 = performance.now(), t = tools.get(name)
  const done = (r: ToolResult, ok: boolean) => { metric({ user: ctx.user.id, agent: ctx.agentId, kind: 'tool', name, ms: performance.now() - t0, ok, channel: ctx.channel }); return r }
  if (!t || !allowed.includes(name)) return done({ data: { error: `Tool ${name} is not available to this agent.` } }, false)
  try {
    let args: unknown
    try { args = JSON.parse(rawArgs || '{}') } catch { return done({ data: { error: 'Arguments were not valid JSON.' } }, false) }
    const p = t.schema.safeParse(args)
    if (!p.success) return done({ data: { error: 'Invalid arguments: ' + p.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') } }, false)
    return done(await t.run(p.data, ctx), true)
  } catch (e) {
    log('warn', 'tool.failed', { name, e: errText(e) })
    return done({ data: { error: errText(e), instruction: e instanceof NotConfigured ? 'Tell the user this live source is not connected. Do not invent results.' : 'Tell the user the live lookup failed. Do not invent results.' } }, false)
  }
}

export async function locate(near: string | undefined, c: ToolCtx): Promise<Loc> {
  if (near && !/^(me|here|near me|my location|current location|nearby)$/i.test(near.trim())) {
    const g = await geocode(near)
    if (!g) throw new Error(`Could not find "${near}" on the map. Ask the user for a nearby landmark, area or city.`)
    if (!c.conv.location) await setLocation(c, g)
    return g
  }
  if (c.conv.location) return c.conv.location
  throw new Error('The location is unknown. Ask the user for their area and city, or to tap the location button.')
}
async function setLocation(c: ToolCtx, l: Loc) { c.conv.location = l; await q('update conversations set location=$1 where id=$2', [JSON.stringify(l), c.conv.id]) }
const near = z.string().max(120).optional().describe('Area and city, e.g. "Sector 62, Noida". Leave out to use the location already known for this conversation.')
const links = (hits: Hit[], kind: 'web' | 'official' | 'property' | 'job'): Card[] => hits.map(h => ({ type: 'link', kind, title: h.title, url: h.url, site: h.site, snippet: h.content.slice(0, 220), phone: lone(h), source: h.site }))
/** A page with several numbers can't tell us whose is whose, so only a lone one is used. */
const lone = (h: Hit) => { const n = numbersIn(h.content); return n.length === 1 ? n[0] : undefined }
const pageContacts = (hits: Hit[]): Contact[] => hits.flatMap(h => { const phone = lone(h); return phone ? [{ phone, name: h.title.slice(0, 100), source: h.site }] : [] })

registerTool({
  name: 'find_places', description: 'Find any kind of real place, shop, business or local service near a location, with address, distance, and phone, rating and hours when a source lists them.',
  schema: z.object({
    category: z.enum(Object.keys(CATEGORIES) as [string, ...string[]]).optional().describe('Use only when it is exactly what they asked for, not something close. Otherwise leave it out and fill in query and osm_tags.'), near,
    query: z.string().max(100).optional().describe('What to look for in English, with any specifics: "vegetarian restaurant", "florist", "piano teacher", "wedding photographer"'),
    osm_tags: z.array(z.string().max(60)).max(4).optional().describe('When no category fits: the closest OpenStreetMap tags, e.g. ["shop=florist"], ["craft=photographer"]'),
    sort: z.enum(['distance', 'rating']).optional().describe('rating when they want the best or top ones'), open_now: z.boolean().optional(), with_phone: z.boolean().optional().describe('true when they want to call: lists places with a phone number first'), radius_km: z.number().min(1).max(40).optional(),
  }).refine(a => a.category || a.query || a.osm_tags?.length, 'Give a category or a query.'),
  run: async (a, c) => {
    const l = await locate(a.near, c)
    const r = await findPlaces(a.category ?? '', l, { query: a.query, osm: a.osm_tags, sort: a.sort, openNow: a.open_now, phoneFirst: a.with_phone, radiusKm: a.radius_km })
    return {
      data: { near: l.label, source: r.source, note: r.note, results: r.places.map((p, i) => ({ n: i + 1, name: p.name, address: p.address, km: p.distanceKm, phone: p.phone ?? 'not listed', rating: p.rating, ratings: p.ratings, hours: p.hours, website: p.website })), ...(r.places.length ? {} : { message: 'No results. Say so. You may offer a wider radius.' }) },
      cards: r.places, contacts: r.places.filter(p => p.phone).map(p => ({ phone: p.phone!, name: p.name, source: p.source })),
    }
  },
})
registerTool({
  name: 'set_location', description: 'Save the area the user says they are in, for later searches.',
  schema: z.object({ place: z.string().min(2).max(120) }),
  run: async (a, c) => { const g = await geocode(a.place); if (!g) return { data: { error: 'Not found on the map. Ask for a landmark or city.' } }; await setLocation(c, g); return { data: { saved: g.label } } },
})
registerTool({
  name: 'get_weather', description: 'Current weather and a 5-day forecast.', schema: z.object({ near }),
  run: async (a, c) => {
    const l = await locate(a.near, c), w = await weather(l), d = w.daily
    const days = d.time.map((date: string, i: number) => ({ date, min: d.temperature_2m_min[i], max: d.temperature_2m_max[i], rainMm: d.precipitation_sum[i], rainChance: d.precipitation_probability_max[i] }))
    const now = `${w.current.temperature_2m}°C, humidity ${w.current.relative_humidity_2m}%, wind ${w.current.wind_speed_10m} km/h`
    return { data: { place: l.label, now, days }, cards: [{ type: 'weather', place: l.label, now, days, source: 'Open-Meteo' }] }
  },
})
registerTool({
  name: 'get_route', description: 'Driving distance and time between two places, without live traffic.',
  schema: z.object({ from: z.string().max(120).optional().describe('Leave out for the user’s location'), to: z.string().min(2).max(120) }),
  run: async (a, c) => {
    const f = await locate(a.from, c), t = await geocode(a.to)
    if (!t) return { data: { error: `Could not find ${a.to}.` } }
    const r = await route(f, t)
    return { data: { from: f.label, to: t.label, ...r }, cards: [{ type: 'route', from: f.label, to: t.label, ...r, mapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${f.lat},${f.lon}&destination=${t.lat},${t.lon}`, source: 'OSRM / OpenStreetMap' }] }
  },
})
registerTool({
  name: 'web_search', source: tavily, description: 'Search the live web. Use for news, current facts, prices, products, events, and businesses that find_places cannot find.', schema: z.object({ query: z.string().min(3).max(200) }),
  run: async a => { const h = await webSearch(a.query); return { data: h.map(({ images: _, ...x }) => x), cards: links(h.slice(0, 4), 'web'), contacts: pageContacts(h) } },
})
registerTool({
  name: 'official_search', source: tavily, description: 'Search Indian government websites only.', schema: z.object({ query: z.string().min(3).max(200) }),
  run: async a => { const h = await webSearch(a.query, GOV); return { data: h.length ? h.map(({ images: _, ...x }) => x) : 'No official page found. Say so.', cards: links(h.slice(0, 4), 'official'), contacts: pageContacts(h) } },
})
registerTool({
  name: 'search_properties', source: tavily, description: 'Search Indian property sites for homes or offices to rent or buy.',
  schema: z.object({ locality: z.string().max(100), city: z.string().max(60), deal: z.enum(['rent', 'buy']), kind: z.string().max(40).optional().describe('e.g. "2BHK apartment", "office"'), max_price: z.number().positive().optional().describe('In rupees; monthly for rent'), furnishing: z.string().max(30).optional(), extra: z.string().max(80).optional().describe('e.g. "near metro"') }),
  run: async a => {
    const query = [a.furnishing, a.kind ?? 'apartment', 'for', a.deal === 'rent' ? 'rent' : 'sale', 'in', a.locality, a.city, a.max_price ? `under ₹${a.max_price}` : '', a.extra].filter(Boolean).join(' ')
    const hits = await webSearch(query, PROPERTY, 10)
    const rows = hits.map(h => ({ h, p: priceIn(h.content) })).sort((x, y) => Number(over(x.p, a.max_price)) - Number(over(y.p, a.max_price))).slice(0, 6)
    return {
      data: { searched: query, note: 'These are pages on property sites. Prices were read from page text and are not confirmed.', results: rows.map(({ h, p }, i) => ({ n: i + 1, title: h.title, site: h.site, url: h.url, text: h.content.slice(0, 500), price_seen: p?.label, over_budget: over(p, a.max_price) || undefined })) },
      cards: rows.map(({ h, p }): Card => ({ type: 'link', kind: 'property', title: h.title, url: h.url, site: h.site, snippet: h.content.slice(0, 180), price: p?.label, priceNote: p ? (over(p, a.max_price) ? 'Seen on page, above budget' : 'Seen on page') : undefined, image: h.images?.[0], phone: lone(h), source: h.site })), contacts: pageContacts(rows.map(r => r.h)),
    }
  },
})
const over = (p: { value: number } | undefined, max?: number) => !!(p && max && p.value > max)
registerTool({
  name: 'search_jobs', source: { name: 'Job listings', for: 'Openings and internships, from Adzuna', missing: () => config.adzuna.id && config.adzuna.key ? [] : ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY'] }, description: 'Search current job and internship openings in India.', schema: z.object({ role: z.string().min(2).max(100), city: z.string().max(60).optional(), internship: z.boolean().optional() }),
  run: async a => {
    try {
      const r = await jobs(a.role, a.city ?? '', !!a.internship)
      const strip = (s: string) => String(s ?? '').replace(/<[^>]+>/g, '')
      return { data: r.map(j => ({ title: strip(j.title), company: j.company?.display_name, place: j.location?.display_name, posted: j.created?.slice(0, 10), text: strip(j.description).slice(0, 250), url: j.redirect_url })),
        cards: r.slice(0, 6).map((j): Card => ({ type: 'link', kind: 'job', title: strip(j.title), url: j.redirect_url, site: 'Adzuna', snippet: strip(j.description).slice(0, 180), meta: [j.company?.display_name, j.location?.display_name].filter(Boolean).join(', '), source: 'Adzuna' })) }
    } catch (e) {
      if (!(e instanceof NotConfigured)) throw e
      const h = await webSearch(`${a.role} ${a.internship ? 'internship' : 'job'} opening ${a.city ?? 'India'}`, ['naukri.com', 'linkedin.com', 'internshala.com', 'foundit.in', 'indeed.com', 'instahyre.com'], 8)
      return { data: h.map(({ images: _, ...x }) => x), cards: links(h.slice(0, 6), 'job') }
    }
  },
})
registerTool({
  name: 'mandi_prices', source: { name: 'Mandi prices', for: 'Crop prices, from data.gov.in', missing: () => config.dataGovKey ? [] : ['DATA_GOV_IN_API_KEY'] }, description: 'Latest government mandi prices per quintal. Use English names.', schema: z.object({ commodity: z.string().max(50), state: z.string().max(50), district: z.string().max(50).optional() }),
  run: async a => {
    const r = await mandi(a.state, a.commodity, a.district)
    const rows = r.map(x => ({ market: `${x.market}, ${x.district}`, commodity: x.commodity, variety: x.variety, min: +x.min_price, max: +x.max_price, modal: +x.modal_price, date: x.arrival_date }))
    return rows.length ? { data: { unit: '₹ per quintal', rows }, cards: [{ type: 'mandi', rows: rows.slice(0, 8), source: 'data.gov.in (Agmarknet)' }] } : { data: 'No prices reported today for that filter. Say so and suggest a nearby district.' }
  },
})
registerTool({
  name: 'helplines', description: 'Checked official helpline numbers.', schema: z.object({ topics: z.array(z.enum(HELPLINES.map(h => h.topic) as [string, ...string[]])).min(1).max(4) }),
  run: async a => ({ data: HELPLINES.filter(h => a.topics.includes(h.topic)), cards: helplineCards(a.topics) }),
})
registerTool({
  name: 'calculate_emi', description: 'Exact EMI, total interest and total cost of a loan.', schema: z.object({ principal: z.number().positive().max(1e11), annual_rate_percent: z.number().min(0).max(60), months: z.number().int().min(1).max(600) }),
  run: async a => { const c = emi(a.principal, a.annual_rate_percent, a.months); return { data: c, cards: [{ type: 'emi', ...c }] } },
})
export function emi(principal: number, rate: number, months: number) {
  const r = rate / 1200, e = r ? principal * r * (1 + r) ** months / ((1 + r) ** months - 1) : principal / months
  return { principal, rate, months, emi: Math.round(e), interest: Math.round(e * months - principal), total: Math.round(e * months) }
}
registerTool({
  name: 'plan_budget', description: 'Add up a monthly budget and show what is left.', schema: z.object({ income: z.number().positive(), rows: z.array(z.object({ label: z.string().max(40), amount: z.number().min(0) })).min(1).max(15) }),
  run: async a => { const left = a.income - a.rows.reduce((s, r) => s + r.amount, 0); return { data: { ...a, left, overspent: left < 0 }, cards: [{ type: 'budget', ...a, left }] } },
})
registerTool({
  name: 'make_quiz', description: 'Show an interactive multiple-choice quiz.',
  schema: z.object({ topic: z.string().max(80), questions: z.array(z.object({ q: z.string().max(300), options: z.array(z.string().max(160)).min(2).max(5), answer: z.number().int().min(0).describe('Zero-based index of the correct option'), why: z.string().max(300) })).min(1).max(10) }),
  run: async a => {
    if (a.questions.some(x => x.answer >= x.options.length)) return { data: { error: 'An answer index is out of range. Fix it and call again.' } }
    return { data: { shown: a.questions.length, note: 'The quiz is on screen. Do not repeat the questions or reveal answers.' }, cards: [{ type: 'quiz', ...a }] }
  },
})
registerTool({
  name: 'create_reminder', description: `Save a reminder. It appears in the ${BRAND} web app and can be added to a calendar.`,
  schema: z.object({ text: z.string().min(2).max(200), due: z.string().describe('ISO 8601 with offset, e.g. 2027-01-05T10:00:00+05:30') }),
  run: async (a, c) => {
    const due = new Date(a.due)
    if (isNaN(+due) || +due < Date.now()) return { data: { error: 'That time is invalid or in the past.' } }
    const rid = id()
    await q('insert into reminders(id,user_id,text,due) values($1,$2,$3,$4)', [rid, c.user.id, a.text, due.toISOString()])
    return { data: { saved: true, due: due.toISOString(), note: 'It shows in the web app while it is open, and can be added to a calendar. It does not ring the phone.' }, cards: [{ type: 'reminder', id: rid, text: a.text, due: due.toISOString() }] }
  },
})
registerTool({
  name: 'request_call',
  description: 'Prepare a phone call to a business. This only creates a confirmation request; nothing is dialled until the user approves. Modes: ai_task = an AI caller speaks to the business for the user; bridge = ring the user’s phone, then connect the business; transfer = move the current live phone call to the business.',
  schema: z.object({ mode: z.enum(['ai_task', 'bridge', 'transfer']), phone: z.string().max(25).describe('A number from this conversation’s results, or one the user gave'), name: z.string().max(100), purpose: z.string().min(5).max(400).describe('What to ask or tell them, one or two sentences'), share: z.array(z.string().max(120)).max(8).describe('Exact user details to share, e.g. "Budget: ₹20,000 a month". Only what is needed.') }),
  run: async (a, c) => {
    const short = a.phone.replace(/\D/g, '')
    if (isEmergencyNumber(short)) return { data: { error: 'Emergency numbers cannot be called through the platform. Tell the user to dial it now from their own phone.' }, cards: helplineCards(['emergency', 'ambulance']) }
    const to = normPhone(a.phone)
    if (!to) return { data: { error: 'That is not a valid phone number.' } }
    const known = await one<{ phone: string; name: string; source: string }>('select * from contacts where conversation_id=$1 and phone=$2', [c.conv.id, to])
    const said = await q<{ content: string }>(`select content from messages where conversation_id=$1 and role='user' order by seq desc limit 20`, [c.conv.id])
    const fromUser = [c.userText, ...said.map(m => m.content)].some(t => phonesIn(t).includes(phoneKey(to)))
    const inFile = !known && !fromUser && (await q<{ content: string }>('select content from files where conversation_id=$1 and message_id is not null', [c.conv.id])).some(f => phonesIn(f.content).includes(phoneKey(to)))
    if (!known && !fromUser && !inFile) return { data: { error: 'That number did not come from a verified result or from the user, so it cannot be called. Look the business up first or ask the user for the number.' } }
    if (a.mode === 'transfer' && !c.live?.canTransfer) return { data: { error: 'A transfer only works during a live phone call. Use ai_task or bridge.' } }
    const call: CallRequest = { mode: a.mode, to, name: known?.name ?? a.name, purpose: a.purpose, share: a.share, source: known?.source ?? (inFile ? 'Your file' : 'Number given by you'), language: c.language }
    const aid = id()
    await q(`update actions set status='replaced' where conversation_id=$1 and status='pending'`, [c.conv.id])
    await q(`insert into actions(id,user_id,conversation_id,payload,expires) values($1,$2,$3,$4,now() + interval '10 minutes')`, [aid, c.user.id, c.conv.id, JSON.stringify(call)])
    return { data: { status: 'waiting_for_user_approval', note: 'No call has been made. Ask the user to confirm in one short sentence.' }, cards: [{ type: 'action', id: aid, call }], spokenConfirm: { ...call, id: aid } }
  },
})
registerTool({
  name: 'handoff_to_agent', description: 'Hand the conversation to a better-suited specialist, who answers the user’s message next.',
  schema: z.object({ agent: z.string(), reason: z.string().max(200) }),
  run: async a => getAgent(a.agent) ? { data: { ok: true }, handoff: a.agent } : { data: { error: `Unknown agent. Use one of: ${allAgents().map(x => x.id).join(', ')}` } },
})
registerTool({
  name: 'remember', description: 'Save one lasting fact the user told you about themselves, so you know it in every later chat. Never save passwords, card or ID numbers, or anything they did not say.',
  schema: z.object({ fact: z.string().trim().min(3).max(200).describe('A short sentence about the user, e.g. "Is vegetarian" or "Exam is on 12 March 2027"') }),
  run: async (a, c) => {
    if (!isCustom(c.agentId)) return { data: { error: 'This agent has no memory.' } }
    const m = await addMemory(c.agentId, c.user.id, a.fact)
    return { data: { saved: m.text, note: 'The user can see this was saved. Carry on naturally.' }, cards: [{ type: 'memory', id: m.id, text: m.text }] }
  },
})
registerTool({
  name: 'forget', description: 'Delete a remembered fact by its id.', schema: z.object({ id: z.string().max(20) }),
  run: async (a, c) => ({ data: { deleted: !!await one('delete from memories where id=$1 and agent_id=$2 and user_id=$3 returning id', [a.id, c.agentId, c.user.id]) } }),
})
