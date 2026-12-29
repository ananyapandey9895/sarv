export interface AgentDef {
  id: string; name: string; short: string; icon: string; description: string; capabilities: string[]; prompts: string[]
  /** Shown under the composer for regulated topics. */
  notice?: string
  tools: string[]; keywords: RegExp; instructions: string; voiceIntro: string
  /** Set on agents people make themselves. */
  custom?: { tone: string; voice: string | null; callsYou: string | null; skills: readonly string[]; callPlaybook?: { goal: string; questions: string[]; share: string[]; stopConditions: string[]; success: string } }
}
const agents = new Map<string, AgentDef>()
/** Adding an agent takes one registerAgent call. The router, API and interface read from here. */
export function registerAgent(a: AgentDef) {
  if (a.id === 'auto') throw new Error('"auto" means no agent has been chosen yet, so an agent cannot use it as an id.')
  if (agents.has(a.id)) throw new Error(`Duplicate agent ${a.id}`)
  agents.set(a.id, a)
}
export const getAgent = (id: string) => agents.get(id)
export const allAgents = () => [...agents.values()]
