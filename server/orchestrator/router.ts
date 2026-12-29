import { allAgents, getAgent } from '../agents/registry.ts'
import { errText, log } from '../log.ts'
import { chatJson } from '../sarvam/llm.ts'

export interface Route { agent: string; also: { agent: string; task: string }[]; reason: string; by: 'model' | 'keywords' }

export function keywordScores(text: string) {
  return allAgents().map(a => ({ id: a.id, n: (text.match(new RegExp(a.keywords.source, 'giu')) ?? []).length })).filter(x => x.n).sort((a, b) => b.n - a.n)
}
export function keywordRoute(text: string): Route { return { agent: keywordScores(text)[0]?.id ?? 'daily', also: [], reason: 'Matched by keywords', by: 'keywords' } }

export async function routeMessage(text: string, recent: string, signal?: AbortSignal): Promise<Route> {
  const ids = allAgents().map(a => a.id)
  try {
    const r = await chatJson<{ agent: string; also: { agent: string; task: string }[]; reason: string }>({
      signal, maxTokens: 300,
      messages: [
        { role: 'system', content: `Choose the specialist who should answer the user's latest message. Messages may be in any Indian language or Hinglish.\n${allAgents().map(a => `- ${a.id}: ${a.description} (${a.capabilities.join(', ')})`).join('\n')}\nUse "also" only when the message contains a second, separate need that another specialist must look up; give that specialist a self-contained task in English including any location. Usually it is empty. For a shop, repair or local service outside every specialist's subject, choose daily; vehicle is only for vehicles. "reason" is under 10 words.` },
        { role: 'user', content: `${recent ? `Recent conversation:\n${recent}\n\n` : ''}Latest message:\n${text}` },
      ],
      schema: { name: 'route', schema: { type: 'object', additionalProperties: false, required: ['agent', 'also', 'reason'], properties: { agent: { type: 'string', enum: ids }, also: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['agent', 'task'], properties: { agent: { type: 'string', enum: ids }, task: { type: 'string' } } } }, reason: { type: 'string' } } } },
    })
    if (!getAgent(r.agent)) throw new Error('unknown agent ' + r.agent)
    return { agent: r.agent, also: (r.also ?? []).filter(x => getAgent(x.agent) && x.agent !== r.agent && x.task).slice(0, 2), reason: String(r.reason ?? '').slice(0, 120), by: 'model' }
  } catch (e) {
    if (signal?.aborted) throw e
    log('warn', 'router.fallback', { e: errText(e) })
    return keywordRoute(text)
  }
}
