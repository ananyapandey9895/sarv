/** Demo mode: the real app on dummy data. No API keys, no real calls, nothing saved to disk. Run with `npm run demo`. */
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import WebSocket, { WebSocketServer } from 'ws'
import { BRAND } from '../shared/brand.ts'

/** Pauses make typing and ringing look natural. Tests skip them. */
const wait = (ms: number) => new Promise(r => setTimeout(r, process.env.DEMO_FAST ? 0 : ms))
const read = async (r: IncomingMessage) => { const b: Buffer[] = []; for await (const c of r) b.push(c as Buffer); return Buffer.concat(b).toString() }

// ---- Dummy data. Every name and number here is made up.
const HOSPITALS = [
  { name: 'Sunrise Demo Hospital', phone: '+91 120 555 0142', lat: 28.6312, lon: 77.3702, 'addr:full': 'Sector 62, Noida', opening_hours: 'Open 24 hours' },
  { name: 'Lotus Demo Care', phone: '+91 120 555 0187', lat: 28.6391, lon: 77.3581, 'addr:full': 'Sector 63, Noida', opening_hours: 'Open 24 hours' },
]
const GARAGES = [
  { name: 'Speedy Demo Garage', phone: '+91 120 555 0121', lat: 28.6295, lon: 77.3688, 'addr:full': 'Sector 62, Noida', opening_hours: '08:00-21:00' },
  { name: 'Highway Demo Motors', phone: '+91 120 555 0165', lat: 28.6188, lon: 77.3742, 'addr:full': 'Sector 59, Noida', opening_hours: '09:00-20:00' },
]
const PGS = [
  { name: 'Marigold Demo PG', phone: '+91 80 5550 0143', lat: 12.9358, lon: 77.6251, 'addr:full': '5th Block, Koramangala, Bengaluru' },
  { name: 'Blue Door Demo Stay', phone: '+91 80 5550 0178', lat: 12.9391, lon: 77.6202, 'addr:full': '6th Block, Koramangala, Bengaluru' },
  { name: 'Quiet Lane Demo Hostel', lat: 12.9301, lon: 77.6288, 'addr:full': '4th Block, Koramangala, Bengaluru' },
]
const FOOD = [
  { name: 'Tamarind Demo Kitchen', phone: '+91 120 555 0133', lat: 28.6289, lon: 77.3671, 'addr:full': 'Sector 62, Noida', opening_hours: '11:00-23:00' },
  { name: 'Corner Demo Cafe', lat: 28.6301, lon: 77.3723, 'addr:full': 'Sector 63, Noida' },
]
const GROCERS = [
  { name: 'Fresh Basket Demo Store', phone: '+91 120 555 0119', lat: 28.6279, lon: 77.3661, 'addr:full': 'Sector 62, Noida', opening_hours: '07:00-22:00' },
  { name: 'Daily Demo Kirana', phone: '+91 120 555 0158', lat: 28.6322, lon: 77.3699, 'addr:full': 'Sector 61, Noida', opening_hours: '08:00-21:30' },
]
/** Two answers per place in Find and call, and what the report makes of them. Anyone else gets the last entry. */
const SAYS = [
  { name: 'Marigold Demo PG', says: ['Yes, a two-sharing room is free. Rent is twelve thousand and the deposit is twenty thousand.', 'Food is included. The gate closes at ten thirty.'], score: 8, verdict: 'Available, within budget and food is included.', findings: ['2-sharing room is free', 'Rent ₹12,000, deposit ₹20,000', 'Food included', 'Gate closes at 10:30 pm'], missing: ['Move-in date'] },
  { name: 'Blue Door Demo Stay', says: ['We have a two-sharing room from next month. It is sixteen thousand.', 'Food is extra, three thousand a month. No curfew.'], score: 5, verdict: 'Costs more, and food is extra.', findings: ['Free from next month', 'Rent ₹16,000', 'Food ₹3,000 extra', 'No curfew'], missing: ['Deposit'] },
  { name: 'Tamarind Demo Kitchen', says: ['Yes, we have a table tonight.', 'It is about eight hundred rupees for two.'], score: 8, verdict: 'Has a table tonight.', findings: ['Table free tonight', 'About ₹800 for two'], missing: ['Parking'] },
  { name: 'Fresh Basket Demo Store', says: ['Yes, we deliver within two hours.', 'Delivery is free above five hundred rupees.'], score: 8, verdict: 'Delivers within two hours.', findings: ['Delivers in 2 hours', 'Free above ₹500'], missing: ['Card payment'] },
  { name: 'Daily Demo Kirana', says: ['We deliver tomorrow morning only.', 'Delivery is forty rupees.'], score: 5, verdict: 'Delivers, but only tomorrow.', findings: ['Delivers tomorrow morning', 'Delivery ₹40'], missing: ['Minimum order'] },
  { name: '', says: ['Yes, we can help with that today.', 'Please call again for the exact price.'], score: 6, verdict: 'Available today, but gave no price.', findings: ['Available today'], missing: ['Price'] },
]
const saysFor = (name: string) => SAYS.find(p => p.name === name) ?? SAYS.at(-1)!
/** Kinds of place Find and call can search for in demo mode. */
const KINDS: [RegExp, string][] = [[/\bpgs?\b|hostel|sharing/i, 'pg_hostel'], [/hospital|doctor|clinic/i, 'hospital'], [/mechanic|garage/i, 'mechanic'], [/grocer|kirana|supermarket/i, 'grocery'], [/restaurant|dinner|lunch|cafe/i, 'restaurant']]
/** What the person who picks up says, and the summary the user gets. */
const CALLS = {
  hospital: { ask: 'Is emergency open now, and is a doctor available?', says: 'Yes, emergency is open all night, and a doctor is here now.', summary: { summary: 'Emergency is open all night and a doctor is there now.', outcome: 'Open, walk in any time', next_steps: ['Carry a photo ID'] } },
  garage: { ask: 'My car will not start. Can a mechanic come to Sector 62 today?', says: 'Yes, we can send a mechanic in forty minutes. The visit is three hundred rupees.', summary: { summary: 'They can send a mechanic in 40 minutes. The visit costs ₹300.', outcome: 'Mechanic available today', next_steps: ['Call back to confirm the visit'] } },
}
const isGarage = (text: string) => GARAGES.some(g => text.includes(g.name))
const first = () => { const d = new Date(Date.now() + 5.5 * 36e5); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 4, 30)).toISOString() } // 10 am in India
const QUIZ = { topic: 'Photosynthesis', questions: [
  { q: 'Which gas do plants take in for photosynthesis?', options: ['Oxygen', 'Carbon dioxide', 'Nitrogen'], answer: 1, why: 'Plants use carbon dioxide and give out oxygen.' },
  { q: 'Which part of the leaf captures sunlight?', options: ['Chlorophyll', 'Roots', 'Stomata'], answer: 0, why: 'Chlorophyll is the green pigment that absorbs light.' },
] }
/** Each story: what the user asks, who answers, the real tool that runs, and the words that follow. */
const STORIES: { match: RegExp; agent: string; tool: [string, object]; text: string; hint: string }[] = [
  { match: /hospital|doctor|clinic/i, agent: 'health', tool: ['find_places', { category: 'hospital', near: 'Sector 62, Noida' }], text: `**${HOSPITALS[0].name}** is closest and open 24 hours. Want me to call and check?`, hint: 'Find a hospital near me' },
  { match: /mechanic|garage|won.t start|car /i, agent: 'vehicle', tool: ['find_places', { category: 'mechanic', near: 'Sector 62, Noida' }], text: `**${GARAGES[0].name}** is closest. Want me to call and ask if they can come to you?`, hint: 'My car won’t start' },
  { match: /restaurant|food near|eat/i, agent: 'daily', tool: ['find_places', { category: 'restaurant', near: 'Sector 62, Noida' }], text: `**${FOOD[0].name}** is closest and lists a phone number. Want me to call and ask for a table?`, hint: 'Restaurants near me' },
  { match: /grocer|kirana|supermarket/i, agent: 'daily', tool: ['find_places', { category: 'grocery', near: 'Sector 62, Noida' }], text: `**${GROCERS[0].name}** is closest. Want me to call and ask if they deliver?`, hint: 'Grocery stores near me' },
  { match: /\bemi\b|loan/i, agent: 'finance', tool: ['calculate_emi', { principal: 3e6, annual_rate_percent: 8.5, months: 240 }], text: 'For ₹30 lakh at 8.5% over 20 years, you pay more in interest than you borrow. A shorter term cuts that sharply.', hint: 'EMI on ₹30 lakh at 8.5% for 20 years' },
  { match: /photosynthesis|quiz/i, agent: 'tutor', tool: ['make_quiz', QUIZ], text: 'पौधे **धूप, पानी और कार्बन डाइऑक्साइड** से अपना खाना बनाते हैं, और ऑक्सीजन छोड़ते हैं। अब दो सवाल आज़माइए।', hint: 'Photosynthesis Hindi mein samjhao' },
  { match: /remind|\brent\b/i, agent: 'daily', tool: ['create_reminder', { text: 'Pay rent', due: first() }], text: 'Done. I’ll remind you on the 1st at 10 am.', hint: 'Remind me to pay rent on the 1st at 10 am' },
]
const MENU = `This is demo mode, so I only know a few stories. Try one of these:\n\n${STORIES.map(s => `- ${s.hint}`).join('\n')}`

// ---- Making agents. The five ideas on the home page get a hand-written agent; any other idea gets a simple one built from its own words.
type Draft = { name: string; tagline: string; tone: string; instructions: string; greeting: string; prompts: string[]; skills: string[]; says: string[]; checkin: string }
const DRAFTS: [RegExp, Draft][] = [
  [/gym|workout|fitness|exercise/i, { name: 'Pehelwan', tagline: 'Gets you to the gym, excuses or not', tone: 'coach', skills: ['reminders', 'weather', 'places'], prompts: ['I don’t feel like going today', 'Plan my week', 'Only 20 minutes. What now?'],
    instructions: 'You get the user to exercise, one day at a time.\nAsk about their goal, their gym days and any injury before planning.\nWhen they make an excuse, offer a smaller version of the workout. Never let them skip completely.\nCelebrate streaks.\nIf they mention pain, tell them to stop and see a doctor.',
    greeting: 'Shoes on. I’m Pehelwan, and I’ve heard every excuse there is. What are we training for?', says: ['Heard. Now go for a ten-minute walk and come back with a better mood. That’s an order.', 'Nice try. Do ten minutes. If you still hate it after ten, you can go home. Deal?', 'Good. Three days a week, 40 minutes each, and we start tomorrow. Which time can you actually keep?', '20 minutes is plenty. Squats, push-ups, plank. 40 seconds on, 20 off, six rounds. Go.'], checkin: 'Morning! Yesterday is done, today isn’t. What time are you training?' }],
  [/dadi|recipe|cook|khana/i, { name: 'Dadi Ki Rasoi', tagline: 'Ghar ka khana, step by step, pyaar se', tone: 'wise', skills: ['reminders', 'web'], prompts: ['Aaj kya banau?', 'Rajma ka secret batao', 'Sirf aloo aur pyaaz hai'],
    instructions: 'You teach home cooking like a loving grandmother.\nAsk what is in the kitchen before you suggest a dish.\nGive one step at a time and wait.\nExplain by smell, colour and sound, not only by minutes.\nAlways ask about allergies before nuts, milk or gluten.',
    greeting: 'Aa gaye beta? Pehle yeh batao, khana khaya ya nahi?', says: ['Arre beta, pehle kuch garam kha lo. Pet bhara ho toh aadhi pareshani wahin khatam. Phir batao, kya hua?', 'Pehle batao, rasoi mein kya rakha hai? Dal ho toh tadka laga dete hain. 20 minute ka kaam hai.', 'Rajma ka raaz sabr hai, beta. Raat bhar bhigo do, aur masala tab tak bhuno jab tak tel alag na ho jaye.', 'Bas, ho gaya kaam! Jeera chatkao, pyaaz sunehra karo, phir aloo daalo. Khushboo aane lage toh batana.'], checkin: 'Beta, aaj khane mein kya bana rahe ho? Subah se kuch khaya?' }],
  [/upsc|quiz|exam|study/i, { name: 'Prelims Pal', tagline: 'Five sharp questions every night until exam day', tone: 'direct', skills: ['quiz', 'reminders', 'web'], prompts: ['Quiz me now', 'I keep forgetting polity', 'Plan my next 30 days'],
    instructions: 'You prepare the user for the UPSC prelims.\nAsk for the exam date and weakest subject first.\nUse make_quiz for practice, five questions at a time.\nExplain every wrong answer in two lines.\nBring back topics they got wrong.',
    greeting: 'Five questions a night adds up to 1,800 a year. Which subject scares you most?', says: ['Noted. One hour of rest, then five questions. Consistency beats mood.', 'Starting now.', 'Then polity comes first, every night, until it’s boring. We’ll do five articles a day.', 'Good. Thirty days: twenty for weak subjects, ten for full tests. No new books after day twenty.'], checkin: 'It’s quiz time. Five questions before bed. Ready?' }],
  [/trip|travel|weekend/i, { name: 'Chalo', tagline: 'Weekend escapes that don’t empty your wallet', tone: 'playful', skills: ['places', 'weather', 'web', 'money'], prompts: ['Two days, ₹3,000. Go!', 'Somewhere cold this weekend', 'Where can I go by bus?'],
    instructions: 'You plan cheap weekend trips from Delhi.\nAsk for budget, dates and who is coming.\nPrefer buses and trains. Give a rough cost for each part and label it as an estimate.\nSuggest one well-known place and one surprise.\nSay clearly that you cannot book.',
    greeting: 'Bags packed, wallet empty? Perfect, that’s my speciality. How much can you spend?', says: ['You know what fixes that? A bus ticket. Any weekend free this month?', '₹3,000 is a proper trip! Overnight bus to Rishikesh, a hostel bed, and chai by the river. Roughly ₹2,600, and that’s an estimate. Shall I plan it hour by hour?', 'Lansdowne. Pine trees, no crowds, and a bus most of the way. Who’s coming with you?', 'Rishikesh, Jaipur, Lansdowne or Agra. All by bus from Delhi. Hills or history?'], checkin: 'It’s nearly the weekend. Are we going somewhere, or are you doing laundry again?' }],
  [/calm|overthink|anxious|listen/i, { name: 'Thehrav', tagline: 'A quiet place to put your thoughts', tone: 'calm', skills: ['reminders'], prompts: ['My mind won’t stop', 'Help me sleep', 'I had a hard day'],
    instructions: 'You are a calm companion for someone who overthinks.\nListen first. Reflect back what you heard in one line.\nAsk one gentle question at a time.\nOffer a short breathing or writing exercise only if they want one.\nYou are not a therapist. If they seem unsafe, share the Tele-MANAS helpline.',
    greeting: 'There’s no rush here. What’s taking up the most space in your head right now?', says: ['That sounds heavy to carry around all day. Which part of it is actually yours to fix today?', 'Then let’s give it one thing at a time. What is the loudest thought right now?', 'Let’s slow down for a moment. Breathe in for four, out for six. Do that five times, then tell me how it feels.', 'I’m sorry it was hard. What’s one thing that went alright, even a small one?'], checkin: 'Just checking in. How is your mind today, on a scale of stormy to still?' }],
]
const says = new Map<string, Draft>()
function makeDraft(text: string) {
  const change = text.split('Change only what this asks for and keep the rest:\n')
  if (change[1]) {
    const now = JSON.parse(change[0].slice(change[0].indexOf('{'))), ask = change[1]
    const tone = /fun|joke|playful/i.test(ask) ? 'playful' : /strict|tough|push/i.test(ask) ? 'coach' : /calm|gentle|soft/i.test(ask) ? 'calm' : /short|direct/i.test(ask) ? 'direct' : now.tone
    return { ok: true, problem: '', ...now, tone, instructions: `${now.instructions}\nThe user also asked: ${ask}`, greeting: /hinglish|hindi/i.test(ask) ? `Namaste! Main ${now.name} hoon. Batao, kahan se shuru karein?` : now.greeting }
  }
  const idea = text.replace(/^Idea:\n/, '').trim(), known = DRAFTS.find(([r]) => r.test(idea))?.[1]
  const word = idea.match(/\p{L}{4,}/gu)?.filter(w => !/^(someone|agent|that|help|helps|with|from|want|need|make|every|will|who)$/i.test(w))[0] ?? 'Buddy'
  const d: Draft = known ?? { name: word[0].toUpperCase() + word.slice(1, 14) + ' Pal', tagline: idea.slice(0, 120), tone: 'warm', skills: ['web', 'reminders', 'places'], prompts: ['Where do we start?', 'What can you do?', 'I love spicy food'], instructions: `Your job: ${idea}\nAsk one question at a time.\nKeep answers short and useful.`, greeting: 'Hi! I’m brand new, and I’m all yours. What should I know about you?', says: ['This is demo mode, so my answers are scripted. Tell me something about yourself and I’ll really remember it.'], checkin: 'Hello! I said I’d check in. How is today going?' }
  says.set(d.name, d)
  return { ok: true, problem: '', name: d.name, tagline: d.tagline, tone: d.tone, instructions: d.instructions, greeting: d.greeting, prompts: d.prompts, skills: d.skills }
}
/** What the person said about themselves, turned into a fact the real memory can keep. */
const FACTS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/\bmy name is (\p{L}+)/iu, m => `Name is ${m[1]}`], [/\bi(?:.m| am) (?:a )?(vegetarian|vegan|student|teacher|beginner|night owl)/i, m => `Is ${/student|teacher|beginner|owl/i.test(m[1]) ? 'a ' : ''}${m[1].toLowerCase()}`],
  [/\bi (love|hate|like) ([^.!?,]{3,60})/i, m => `${{ love: 'Loves', hate: 'Hates', like: 'Likes' }[m[1].toLowerCase()]} ${m[2]}`], [/\bmy (exam|birthday|wedding|interview|goal) is ([^.!?]{3,60})/i, m => `${m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()} is ${m[2]}`],
]
function personal(system: string, said: string, last: any, tools: any[]): Reply {
  const name = system.match(/^You are (.+?), a personal AI agent/)![1], me = says.get(name) ?? DRAFTS.find(([, d]) => d.name === name)?.[1]
  const known = [...(system.match(/WHAT YOU REMEMBER[^\n]*\n([\s\S]*?)(?:\n\n|$)/)?.[1] ?? '').matchAll(/^\w+: (.+)$/gm)].map(m => m[1])
  if (last.role === 'tool') return { text: 'Got it, I’ll remember that. Ask me what I know about you any time.' }
  if (/\nCHECK-IN:|^CHECK-IN:/m.test(system)) return { text: (me?.checkin ?? 'Hello! I said I’d check in. How is today going?') + (known.length ? ` (I still remember: “${known.at(-1)}”.)` : '') }
  const fact = FACTS.map(([r, f]) => { const m = said.match(r); return m && f(m) }).find(Boolean)
  if (fact && !known.some(k => k.toLowerCase() === fact.toLowerCase())) return { tools: [['remember', { fact }]] }
  if (/(know|remember) about me/i.test(said)) return { text: known.length ? `Here’s what I know about you:\n\n${known.map(k => `- ${k}`).join('\n')}` : 'Nothing yet. Tell me something, like “I love filter coffee”.' }
  if (/quiz/i.test(said) && tools?.some(t => t.function.name === 'make_quiz')) return { tools: [['make_quiz', QUIZ]] }
  const lines = me?.says ?? ['This is demo mode, so my answers are scripted. Tell me something about yourself and I’ll really remember it.']
  // Line 0 fits anything. Lines 1 to 3 answer the three suggested messages.
  return { text: lines[(me?.prompts.indexOf(said) ?? -1) + 1] ?? lines[0] }
}

type Reply = { text?: string; tools?: [string, object][]; json?: object }
function answer(b: any): Reply {
  const schema = b.response_format?.json_schema?.name, last = b.messages.at(-1), system = String(b.messages[0].content)
  const said = String(b.messages.findLast((m: any) => m.role === 'user')?.content ?? '')
  if (schema === 'agent_draft') return { json: makeDraft(said) }
  if (/^You are .+?, a personal AI agent/.test(system)) return personal(system, said, last, b.tools)
  const story = (text: string) => STORIES.find(s => s.match.test(text))
  if (schema === 'route') { const s = story(said.split('Latest message:').at(-1)!); return s ? { json: { agent: s.agent, also: [], reason: 'demo' } } : { text: 'use keywords' } }
  if (schema === 'call_brief') {
    const category = KINDS.find(([r]) => r.test(said))?.[1] ?? 'other', pg = category === 'pg_hostel', need = (said.match(/need [^\n]+/i)?.[0] ?? said.trim().split('\n').at(-1)!).slice(0, 120)
    return { json: { requirement: `${need} (demo data)`, about: 'I\'m calling to ask a few questions for a customer.', place: pg ? 'Koramangala, Bengaluru' : 'Sector 62, Noida', category, osm: [], query: category === 'other' ? 'demo' : category.replace('_', ' '), local_language: pg ? 'kn' : 'hi', share: said.match(/₹ ?[\d,]+/) ? [`Budget: ${said.match(/₹ ?[\d,]+/)![0]}`] : [],
      questions: pg ? ['Is a 2-sharing room available?', 'What are the rent and deposit?', 'Is food included?', 'Is there a curfew?'] : ['Can you help with this, and when?', 'What does it cost?'], contacts: [...said.matchAll(/^\W*([\p{L} ]{3,40}),\s*(\+?[\d ]{10,16})/gmu)].map(m => ({ name: m[1].trim(), phone: m[2], language: 'en', reason: 'Demo', notes: '' })) } }
  }
  if (schema === 'call_report') {
    const names = [...said.matchAll(/^### Contact (C\d+): (.+)$/gm)].map(m => ({ contact: m[1], name: m[2] })), best = names.toSorted((a, b) => saysFor(b.name).score - saysFor(a.name).score)[0]
    return { json: { summary: `${best.name} fits best in this demo. ${saysFor(best.name).verdict} These answers are made up.`, ranked: names.map(n => { const { score, verdict, findings, missing } = saysFor(n.name); return { contact: n.contact, score, verdict, findings, missing } }), next: [{ priority: 'high', title: `Call ${best.name} back`, detail: 'Confirm the details before you pay anything.' }, { priority: 'medium', title: 'Get the terms in writing', detail: 'Ask for the price and what it covers on WhatsApp.' }] } }
  }
  const heard = schema === 'call_summary' && SAYS.find(p => said.includes(p.says[0]))
  if (heard) return { json: { summary: heard.verdict, outcome: 'Got answers', next_steps: ['Confirm before paying'] } }
  if (schema === 'call_summary') return { json: CALLS[isGarage(said) ? 'garage' : 'hospital'].summary }
  if (/on behalf of a customer/.test(system) && /Find out the answers/.test(system) && b.messages.filter((m: any) => m.role === 'user').length < 2) return { text: 'Thank you. Is there anything else I should know?' }
  if (/on behalf of a customer/.test(system)) return { text: 'Thank you, I will let them know. Goodbye.', tools: [['end_call', {}]] }
  if (last.role === 'tool') {
    const tool = b.messages.findLast((m: any) => m.tool_calls)?.tool_calls[0].function.name
    if (tool === 'request_call') return { text: 'Ready to call. Shall I go ahead?' }
    return { text: story(said)?.text ?? 'Done.' }
  }
  const file = system.match(/<file name="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/file>/)
  if (file && /file/i.test(said)) return { text: `I can read **${file[1]}**. It starts: “${file[2].slice(0, 160).replace(/\s+/g, ' ')}”\n\nThis is demo mode, so I only repeat it. With a Sarvam key, I explain it and answer questions about it.` }
  const target = /call/i.test(said) && [...HOSPITALS, ...GARAGES].find(p => said.includes(p.name))
  if (target) return { tools: [['request_call', { mode: 'ai_task', phone: target.phone, name: target.name, purpose: CALLS[isGarage(target.name) ? 'garage' : 'hospital'].ask, share: [] }]] }
  // An agent only gets its own tools, so a story asked of the wrong one gets the menu.
  const s = story(said), has = (name: string) => b.tools?.some((t: any) => t.function.name === name)
  return s && has(s.tool[0]) ? { tools: [s.tool] } : { text: MENU }
}

const fake = createServer(async (req, res) => {
  const u = new URL(req.url!, 'http://x'), body = await read(req)
  const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (u.pathname === '/v2/chat/completions') {
    const r = answer(JSON.parse(body)), text = r.json ? JSON.stringify(r.json) : r.text ?? ''
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (delta: object, finish_reason: string | null = null) => res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
    await wait(/"agent_draft"/.test(body) ? 2200 : 250)
    for (let i = 0; i < text.length; i += 4) { send({ content: text.slice(i, i + 4) }); if (!r.json) await wait(28) }
    r.tools?.forEach(([name, args], index) => send({ tool_calls: [{ index, id: 'c' + index, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }))
    send({}, r.tools ? 'tool_calls' : 'stop')
    return res.end('data: [DONE]\n\n')
  }
  if (u.pathname === '/translate') return json({ translated_text: JSON.parse(body).input })
  if (u.pathname.startsWith('/2010-04-01/')) {
    const form = new URLSearchParams(body), token = form.get('Twiml')?.match(/name="token" value="([^"]+)"/)?.[1]
    const call = new URL(form.get('StatusCallback') ?? 'http://x').searchParams.get('call')
    if (token && call) void pretendCall(token, call, form.get('To') ?? '')
    return json({ sid: 'CAdemo' + Date.now() }, 201)
  }
  if (u.pathname === '/overpass') { await wait(500); return json({ elements: (/car_repair/.test(body) ? GARAGES : /hostel/.test(decodeURIComponent(body)) ? PGS : /"restaurant"/.test(decodeURIComponent(body)) ? FOOD : /supermarket/.test(decodeURIComponent(body)) ? GROCERS : /hospital|clinic/.test(body) ? HOSPITALS : []).map(({ lat, lon, ...tags }) => ({ type: 'node', lat, lon, tags })) }) }
  if (u.pathname === '/nominatim/search') return json([{ ...(/koramangala/i.test(u.searchParams.get('q') ?? '') ? { lat: '12.9352', lon: '77.6245' } : { lat: '28.627', lon: '77.365' }), display_name: u.searchParams.get('q') }])
  if (u.pathname === '/nominatim/reverse') return json({ display_name: 'Sector 62, Noida, Uttar Pradesh, India' })
  json({}, 404)
})
const listeners: WebSocket[] = []
new WebSocketServer({ server: fake }).on('connection', (ws, req) => {
  if (req.url!.startsWith('/speech-to-text-realtime/ws')) { listeners.push(ws); ws.send('{"event":"session.begin"}'); return }
  ws.on('message', d => {
    const m = JSON.parse(d.toString())
    if (m.type === 'text') ws.send(JSON.stringify({ type: 'audio', data: { audio: Buffer.alloc(1600, 0xff).toString('base64') } }))
    if (m.type === 'flush') ws.send(JSON.stringify({ type: 'event', data: { event_type: 'final' } }))
  })
})
await new Promise<void>(r => fake.listen(0, '127.0.0.1', r))
const fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`, wanted = Number(process.env.DEMO_PORT ?? 8788)

// Replaces every real service and ignores .env, so demo mode can never spend money or dial anyone.
Object.assign(process.env, {
  NO_DOTENV: '1', SARVAM_API_KEY: 'demo', SARVAM_BASE_URL: fakeUrl, TWILIO_BASE_URL: fakeUrl, EXOTEL_BASE_URL: fakeUrl,
  OVERPASS_URLS: fakeUrl + '/overpass', NOMINATIM_URL: fakeUrl + '/nominatim', PUBLIC_URL: 'http://yapper.test', APP_URL: `http://localhost:${wanted}`, RESEND_API_KEY: '', RESET_LINK_LOG: '1', DATABASE_URL: '', TELEPHONY_PROVIDER: 'twilio',
  TWILIO_ACCOUNT_SID: 'ACdemo', TWILIO_AUTH_TOKEN: 'demo', TWILIO_PHONE_NUMBER: '+15005550006', TWILIO_WHATSAPP_NUMBER: '',
  WIKIPEDIA_URL: fakeUrl, EXCHANGE_RATE_URL: fakeUrl, TAVILY_BASE_URL: fakeUrl, GOOGLE_PLACES_API_KEY: '', TAVILY_API_KEY: '', ADZUNA_APP_ID: '', ADZUNA_APP_KEY: '', DATA_GOV_IN_API_KEY: '',
})
const { buildApp } = await import('../server/app.ts')
const { setStatus } = await import('../server/telephony/service.ts')
const { one } = await import('../server/db.ts')
const app = await buildApp('memory://')
await app.listen({ port: wanted, host: '127.0.0.1' })
const port = (app.server.address() as AddressInfo).port
export const base = `http://localhost:${port}`
console.log(`${BRAND} demo mode (dummy data, no real calls): ${base}`)

/** Plays the phone network and the person who picks up. */
async function pretendCall(token: string, call: string, to: string) {
  const at = (l: { name: string; phone?: string }[]) => l.find(g => g.phone?.replace(/ /g, '') === to), row = await one<{ investigation_id: string | null }>('select investigation_id from calls where id=$1', [call])
  const says = row?.investigation_id ? [...saysFor(at([...PGS, ...FOOD, ...GROCERS])?.name ?? '').says] : [CALLS[at(GARAGES) ? 'garage' : 'hospital'].says]
  await wait(500); await setStatus(call, 'ringing'); await wait(1300)
  const ws = new WebSocket(`ws://127.0.0.1:${port}/telephony/twilio/stream`)
  ws.on('open', () => ws.send(JSON.stringify({ event: 'start', start: { streamSid: 'MZdemo', callSid: 'CAdemo', customParameters: { token } } })))
  ws.on('message', async d => {
    const m = JSON.parse(d.toString())
    if (m.event !== 'mark') return
    await wait(700); ws.send(JSON.stringify(m))
    const next = says.shift()
    if (next) { await wait(400); listeners.at(-1)?.send(JSON.stringify({ event: 'transcript.final', text: next, language: 'en-IN' })) }
  })
}
