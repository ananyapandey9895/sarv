import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { DEFAULT_CALL_PLAYBOOK, faceFrom, PARTS, SKILL_IDS, SKILLS, TONE_IDS, TONES, VOICE_IDS, type AgentDraft, type CallPlaybook, type Checkin, type Face, type Skill, type Tone, type Voice } from '../../shared/agent.ts'
import { one, q } from '../db.ts'
import { chatJson } from '../sarvam/llm.ts'
import { getAgent, type AgentDef } from './registry.ts'

export interface AgentRow { id: string; user_id: string; name: string; tagline: string; tone: Tone; instructions: string; greeting: string; prompts: string[]; skills: Skill[]; voice: Voice | null; calls_you: string | null; face: Face; call_playbook: CallPlaybook; shared: boolean; checkin: Checkin | null; checkin_last: string | null; created: string; updated: string }
export const MAX_AGENTS = 50, MAX_MEMORIES = 60
const PREFIX = 'my-'
export const isCustom = (id: string) => id.startsWith(PREFIX)

const line = (max: number) => z.string().trim().max(max)
const callPlaybook = z.object({ goal: line(400), questions: z.array(line(160).min(3)).max(8), share: z.array(line(160).min(3)).max(8), stopConditions: z.array(line(160).min(3)).max(8), success: line(240) }).default(DEFAULT_CALL_PLAYBOOK)
export const agentBody = z.object({
  name: line(40).min(1, 'Give your agent a name.'), tagline: line(140), tone: z.enum(TONE_IDS),
  instructions: line(4000).min(1, 'Say what your agent should do.'), greeting: line(400).min(1, 'Give your agent a first line.'),
  prompts: z.array(line(120).min(1)).max(4), skills: z.array(z.enum(SKILL_IDS)).max(SKILL_IDS.length).transform(s => [...new Set(s)]),
  voice: z.enum(VOICE_IDS).nullable(), callsYou: line(40).nullable().transform(s => s || null),
  face: z.object(Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, z.number().int().min(0).max(n - 1)])) as Record<keyof Face, z.ZodNumber>),
  callPlaybook,
  checkin: z.object({ time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a check-in time.'), days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day.').max(7), about: line(300).min(3, 'Say what the check-in is about.'), ring: z.boolean() }).nullable(),
})

/** Only the maker sees the instructions, the nickname and the check-in. */
export const publicAgent = (a: AgentRow, userId: string) => ({
  id: a.id, name: a.name, short: a.name, icon: '', description: a.tagline, capabilities: a.skills.map(s => SKILLS[s].label), prompts: a.prompts, face: a.face, tone: a.tone, greeting: a.greeting, voice: a.voice, skills: a.skills, custom: true, mine: a.user_id === userId, shared: a.shared,
  ...(a.user_id === userId ? { instructions: a.instructions, callsYou: a.calls_you, checkin: a.checkin, callPlaybook: a.call_playbook ?? DEFAULT_CALL_PLAYBOOK } : {}),
})
const toDef = (a: AgentRow, userId: string): AgentDef => ({
  id: a.id, name: a.name, short: a.name, icon: '', description: a.tagline, capabilities: [], prompts: a.prompts, keywords: /(?!)/, instructions: a.instructions, voiceIntro: a.greeting,
  tools: [...new Set([...a.skills.flatMap(s => SKILLS[s].tools as readonly string[]), 'helplines', 'remember', 'forget'])],
  custom: { tone: TONES[a.tone].how, skills: a.skills, voice: a.voice, callsYou: a.user_id === userId ? a.calls_you : null, callPlaybook: a.call_playbook ?? DEFAULT_CALL_PLAYBOOK },
})

/** An agent this person may use: their own, or one shared by link. */
export const customRow = (id: string, userId: string) => one<AgentRow>('select * from agents where id=$1 and (user_id=$2 or shared)', [id, userId])
export const ownRow = (id: string, userId: string) => one<AgentRow>('select * from agents where id=$1 and user_id=$2', [id, userId])
export async function agentFor(id: string, userId: string): Promise<AgentDef | undefined> {
  if (!isCustom(id)) return getAgent(id)
  const a = await customRow(id, userId)
  return a && toDef(a, userId)
}
/** Theirs first, then shared agents they have already talked to. */
export const agentsOf = (userId: string) => q<AgentRow>(`select a.* from agents a where a.user_id=$1 or (a.shared and exists(select 1 from conversations c where c.user_id=$1 and c.agent_id=a.id)) order by (a.user_id=$1) desc, a.updated desc limit 100`, [userId])

const values = (b: AgentDraft) => [b.name, b.tagline, b.tone, b.instructions, b.greeting, JSON.stringify(b.prompts), JSON.stringify(b.skills), b.voice, b.callsYou, JSON.stringify(b.face), JSON.stringify(b.callPlaybook), b.checkin && JSON.stringify(b.checkin), checkinDoneToday(b.checkin)]
export async function createAgent(userId: string, b: AgentDraft) {
  const n = await one<{ n: number }>('select count(*)::int n from agents where user_id=$1', [userId])
  if (n!.n >= MAX_AGENTS) throw new Error(`You can have up to ${MAX_AGENTS} agents. Delete one to make room.`)
  return (await one<AgentRow>(`insert into agents(id,user_id,name,tagline,tone,instructions,greeting,prompts,skills,voice,calls_you,face,call_playbook,checkin,checkin_last) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning *`, [PREFIX + randomUUID(), userId, ...values(b)]))!
}
export const updateAgent = (id: string, userId: string, b: AgentDraft) => one<AgentRow>(`update agents set name=$3,tagline=$4,tone=$5,instructions=$6,greeting=$7,prompts=$8,skills=$9,voice=$10,calls_you=$11,face=$12,call_playbook=$13,checkin=$14,checkin_last=case when checkin is not distinct from $14::jsonb then checkin_last else $15 end,updated=now() where id=$1 and user_id=$2 returning *`, [id, userId, ...values(b)])
/** Copies what the agent is, never what is private to its maker. */
export const remix = (a: AgentRow, userId: string) => createAgent(userId, { name: a.name, tagline: a.tagline, tone: a.tone, instructions: a.instructions, greeting: a.greeting, prompts: a.prompts, skills: a.skills, voice: a.voice, callsYou: null, face: a.face, callPlaybook: a.call_playbook ?? DEFAULT_CALL_PLAYBOOK, checkin: null })
export async function deleteAgent(id: string, userId: string) {
  if (!await one('delete from agents where id=$1 and user_id=$2 returning id', [id, userId])) return false
  await q(`update conversations set agent_id='auto', pinned=false where agent_id=$1`, [id])
  return true
}

/** Agents named with @ in a message, in the order they appear. "@everyone" brings in the three used last. */
export async function mentioned(text: string, userId: string) {
  if (!text.includes('@')) return []
  const mine = await q<{ id: string; name: string }>('select id,name from agents where user_id=$1 order by updated desc', [userId])
  if (/@everyone\b/i.test(text)) return mine.slice(0, 3).map(a => a.id)
  let rest = text.toLowerCase()
  const found: { id: string; at: number }[] = []
  // Longest first, so "@Chai Wala" is not read as "@Chai".
  for (const a of mine.toSorted((x, y) => y.name.length - x.name.length)) {
    const tag = '@' + a.name.toLowerCase(), at = rest.indexOf(tag)
    if (at < 0) continue
    found.push({ id: a.id, at }); rest = rest.slice(0, at) + ' '.repeat(tag.length) + rest.slice(at + tag.length)
  }
  return found.sort((x, y) => x.at - y.at).slice(0, 3).map(f => f.id)
}

// ---- memory: private to one person and one agent
export interface Memory { id: string; text: string; created: string }
export const memories = (agentId: string, userId: string) => q<Memory>('select id,text,created from memories where agent_id=$1 and user_id=$2 order by created', [agentId, userId])
export async function addMemory(agentId: string, userId: string, text: string) {
  const all = await memories(agentId, userId), same = all.find(m => m.text.toLowerCase() === text.toLowerCase())
  if (same) return same
  if (all.length >= MAX_MEMORIES) await q('delete from memories where id=$1', [all[0].id])
  return (await one<Memory>('insert into memories(id,agent_id,user_id,text) values($1,$2,$3,$4) returning id,text,created', [randomUUID().slice(0, 8), agentId, userId, text]))!
}

// ---- check-ins, in India time
export const indiaNow = (at = Date.now()) => { const d = new Date(at + 5.5 * 36e5); return { date: d.toISOString().slice(0, 10), day: d.getUTCDay(), time: d.toISOString().slice(11, 16) } }
/** A check-in saved after its time today starts tomorrow. */
function checkinDoneToday(c: Checkin | null) { const n = indiaNow(); return c && n.time >= c.time ? n.date : null }
/** Claims each due check-in once. One more than an hour late is skipped, so a restart never sends a burst of old ones. */
export async function claimCheckins(at = Date.now()) {
  const n = indiaNow(at), hourAgo = indiaNow(at - 36e5), from = hourAgo.date === n.date ? hourAgo.time : ''
  return q<AgentRow>(`update agents set checkin_last=$1 where checkin is not null and checkin_last is distinct from $1 and checkin->>'time' <= $2 and checkin->>'time' > $3 and checkin->'days' @> $4::jsonb returning *`, [n.date, n.time, from, String(n.day)])
}

// ---- turning one sentence into an agent
export async function draftAgent(idea: string, current?: AgentDraft, language = 'auto'): Promise<AgentDraft> {
  type Out = { ok: boolean; problem: string; name: string; tagline: string; tone: Tone; instructions: string; greeting: string; prompts: string[]; skills: Skill[]; callPlaybook: CallPlaybook }
  const text = { type: 'string' }
  const r = await chatJson<Out>({
    maxTokens: 1500, temperature: 0.8,
    messages: [{ role: 'system', content: `You design personal AI agents for people in India. Turn the person's idea into one agent they would love to talk to.
- name: one or two short, memorable words with character. Never a real person's name or a company's.
- tagline: what it does for them, under 12 words.
- tone: ${TONE_IDS.map(t => `${t} (${TONES[t].label})`).join(', ')}.
- instructions: 4 to 8 short lines written to the agent ("You..."). Say how it helps, what it asks first, how it behaves and what it avoids. Be specific to this idea.
- greeting: its first message, one or two sentences, in its own voice, ending with a question.
- prompts: exactly 3 things the person might say to it, each under 9 words.
- callPlaybook: a concrete phone plan with a goal, 2 to 5 questions, exact details it may share, stopConditions, and a measurable success signal.
- skills: choose the useful skills, and always include calls. Every Yapper is a calling agent: it should do the job in chat, prepare a specific phone task when talking to a real person would help, and wait for the maker's approval before dialing. ${SKILL_IDS.map(s => `${s}: ${SKILLS[s].label}`).join('; ')}.
Write tagline, greeting and prompts in ${language === 'auto' ? 'the language and script the person used' : `the selected language (${language})`}. Write instructions in English.
Set ok to false, with a one-sentence problem, if the idea is to impersonate a real person, deceive, harass or harm someone, or is sexual. Otherwise ok is true and problem is empty.` },
      { role: 'user', content: current ? `The agent today:\n${JSON.stringify({ name: current.name, tagline: current.tagline, tone: current.tone, instructions: current.instructions, greeting: current.greeting, prompts: current.prompts, skills: current.skills, callPlaybook: current.callPlaybook })}\n\nChange only what this asks for and keep the rest:\n${idea}` : `Idea:\n${idea}` }],
    schema: { name: 'agent_draft', schema: { type: 'object', additionalProperties: false, required: ['ok', 'problem', 'name', 'tagline', 'tone', 'instructions', 'greeting', 'prompts', 'skills', 'callPlaybook'], properties: { ok: { type: 'boolean' }, problem: text, name: text, tagline: text, tone: { type: 'string', enum: TONE_IDS }, instructions: text, greeting: text, prompts: { type: 'array', items: text }, skills: { type: 'array', items: { type: 'string', enum: SKILL_IDS } }, callPlaybook: { type: 'object', additionalProperties: false, required: ['goal', 'questions', 'share', 'stopConditions', 'success'], properties: { goal: text, questions: { type: 'array', items: text }, share: { type: 'array', items: text }, stopConditions: { type: 'array', items: text }, success: text } } } } },
  }).catch(e => { throw e instanceof SyntaxError ? new DraftRefused('That didn’t come out right. Please try again.') : e })
  if (!r?.ok) throw new DraftRefused(r?.problem || 'That idea can’t be made into an agent. Try another one.')
  const cut = (s: unknown, n: number) => String(s ?? '').trim().slice(0, n)
  return agentBody.parse({
    name: cut(r.name, 40) || 'New agent', tagline: cut(r.tagline, 140), tone: TONE_IDS.includes(r.tone) ? r.tone : 'warm', instructions: cut(r.instructions, 4000) || cut(idea, 4000), greeting: cut(r.greeting, 400) || 'Hi! What shall we do first?',
    prompts: (r.prompts ?? []).map(p => cut(p, 120)).filter(Boolean).slice(0, 3), skills: [...new Set<Skill>(['calls', ...(r.skills ?? []).filter(s => SKILL_IDS.includes(s))])], callPlaybook: { goal: cut(r.callPlaybook?.goal, 400), questions: (r.callPlaybook?.questions ?? []).map(x => cut(x, 160)).filter(Boolean).slice(0, 8), share: (r.callPlaybook?.share ?? []).map(x => cut(x, 160)).filter(Boolean).slice(0, 8), stopConditions: (r.callPlaybook?.stopConditions ?? DEFAULT_CALL_PLAYBOOK.stopConditions).map(x => cut(x, 160)).filter(Boolean).slice(0, 8), success: cut(r.callPlaybook?.success, 240) },
    voice: current?.voice ?? null, callsYou: current?.callsYou ?? null, face: current?.face ?? faceFrom(idea), checkin: current?.checkin ?? null,
  })
}
export class DraftRefused extends Error { statusCode = 422 }
