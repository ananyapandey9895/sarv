import { z } from 'zod'
import { config, USER_AGENT } from '../config.ts'
import { cached } from '../tools/geo.ts'
import { registerTool } from '../tools/registry.ts'

export const wikipedia = (query: string) => cached(`wiki:${query.toLowerCase()}`, 864e5, async () => {
  const p = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: query, gsrlimit: '3', prop: 'extracts|info', exintro: '1', explaintext: '1', exlimit: 'max', inprop: 'url' })
  const r = await fetch(`${config.wikipediaUrl}/w/api.php?${p}`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`Wikipedia returned ${r.status}`)
  const pages: any[] = (await r.json() as any).query?.pages ?? []
  return pages.sort((a, b) => a.index - b.index).map(x => ({ title: String(x.title), url: String(x.fullurl), text: String(x.extract ?? '').slice(0, 1500) })).filter(x => x.text && /^https:/.test(x.url))
})
registerTool({
  name: 'look_up', label: 'Looking it up', common: true, skill: 'web', source: { name: 'Wikipedia', for: 'Background facts', missing: () => [] },
  description: 'Background facts from Wikipedia about people, places, history, science and organisations. Not for news, prices, opening hours or local businesses.',
  schema: z.object({ topic: z.string().min(2).max(120).describe('The subject in English') }),
  run: async a => { const r = await wikipedia(a.topic); return r.length ? { data: r, cards: [{ type: 'link', kind: 'web', title: r[0].title, url: r[0].url, site: 'wikipedia.org', snippet: r[0].text.slice(0, 220), source: 'Wikipedia' }] } : { data: 'Nothing found. Say so, or try web_search.' } },
})
