/** What a person can choose when they make an agent. The server and the web app both read from here. */
export const SKILLS = {
  places: { label: 'Find places nearby', hint: 'Shops, clinics, restaurants and routes', tools: ['find_places', 'get_route'] },
  calls: { label: 'Phone people for you', hint: 'Always asks you before it dials', tools: ['request_call'] },
  reminders: { label: 'Set reminders', hint: 'Saved in the app and your calendar', tools: ['create_reminder'] },
  web: { label: 'Search the web', hint: 'News, prices and products', tools: ['web_search'] },
  weather: { label: 'Check the weather', hint: 'Five-day forecast', tools: ['get_weather'] },
  quiz: { label: 'Run quizzes', hint: 'Interactive questions', tools: ['make_quiz'] },
  money: { label: 'Do money maths', hint: 'EMIs and monthly budgets', tools: ['calculate_emi', 'plan_budget'] },
  jobs: { label: 'Find jobs', hint: 'Openings and internships', tools: ['search_jobs'] },
  homes: { label: 'Find homes', hint: 'Rent or buy', tools: ['search_properties'] },
  official: { label: 'Check government sites', hint: 'Schemes, forms and rules', tools: ['official_search'] },
  mandi: { label: 'Check mandi prices', hint: 'Government crop prices', tools: ['mandi_prices'] },
} as const
export type Skill = keyof typeof SKILLS
export const SKILL_IDS = Object.keys(SKILLS) as [Skill, ...Skill[]]

export const TONES = {
  warm: { label: 'Warm', how: 'Kind, patient and encouraging, like a close friend.' },
  playful: { label: 'Playful', how: 'Funny and teasing, with light jokes. Never cruel.' },
  direct: { label: 'Straight-talking', how: 'Short, honest and to the point. No padding.' },
  coach: { label: 'Tough coach', how: 'Demanding and energetic. Holds the person to what they said they would do, and never insults them.' },
  calm: { label: 'Calm', how: 'Quiet, gentle and unhurried.' },
  wise: { label: 'Wise elder', how: 'Affectionate and experienced. Shares short stories and everyday wisdom.' },
} as const
export type Tone = keyof typeof TONES
export const TONE_IDS = Object.keys(TONES) as [Tone, ...Tone[]]

/** Sarvam bulbul:v3 speakers. Each one covers every language the app offers. */
export const VOICES = { ishita: 'Ishita, clear', priya: 'Priya, bright', shubh: 'Shubh, friendly', ratan: 'Ratan, deep' } as const
export type Voice = keyof typeof VOICES
export const VOICE_IDS = Object.keys(VOICES) as [Voice, ...Voice[]]

/** Every face is a set of small numbers, so it can be saved, shared and drawn anywhere. */
export const PARTS = { head: 6, eyes: 6, mouth: 6, top: 8, extra: 5, color: 8 } as const
export type Part = keyof typeof PARTS
export type Face = Record<Part, number>
/** The same words always give the same face. */
export function faceFrom(text: string): Face {
  let h = 143935 // Chosen so the ideas on the home page look nothing alike.
  for (const c of text.trim().toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619)
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return h >>> 0 }
  return Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, next() % n])) as Face
}

export interface Checkin { time: string; days: number[]; about: string; ring: boolean }
export interface CallPlaybook { goal: string; questions: string[]; share: string[]; stopConditions: string[]; success: string }
export const DEFAULT_CALL_PLAYBOOK: CallPlaybook = { goal: '', questions: [], share: [], stopConditions: ['The person asks not to be called again.', 'The purpose is complete or the person is unavailable.'], success: '' }
/** Everything that makes up an agent, before it is saved. */
export interface AgentDraft { name: string; tagline: string; tone: Tone; instructions: string; greeting: string; prompts: string[]; skills: Skill[]; voice: Voice | null; callsYou: string | null; face: Face; checkin: Checkin | null; callPlaybook: CallPlaybook }
