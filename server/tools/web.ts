import { config } from '../config.ts'
import { cached } from './geo.ts'

export class NotConfigured extends Error {}
export interface Hit { title: string; url: string; content: string; site: string; images?: string[] }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }

export async function webSearch(query: string, domains: string[] = [], max = 6): Promise<Hit[]> {
  if (!config.tavilyKey) throw new NotConfigured('Live web search is not set up on this server (TAVILY_API_KEY is missing).')
  return cached(`t:${query}|${domains}|${max}`, 9e5, async () => {
    const r = await fetch(`${config.tavilyUrl}/search`, {
      method: 'POST', headers: { authorization: `Bearer ${config.tavilyKey}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ query, max_results: max, country: 'india', ...(domains.length ? { include_domains: domains } : {}) }),
    })
    if (!r.ok) throw new Error(`Web search returned ${r.status}`)
    const j = await r.json() as { results: any[] }
    return j.results.filter(x => /^https?:/.test(x.url)).map(x => ({ title: x.title, url: x.url, content: String(x.content ?? '').slice(0, 900), site: host(x.url), images: (x.images ?? []).map((i: any) => i.url ?? i).filter((i: unknown) => typeof i === 'string') }))
  })
}
/** The readable text of one page. The search service fetches it, so this server never opens links itself. */
export const readPage = (url: string) => cached(`page:${url}`, 9e5, async () => {
  if (!config.tavilyKey) throw new NotConfigured('Reading web pages is not set up on this server (TAVILY_API_KEY is missing).')
  const r = await fetch(`${config.tavilyUrl}/extract`, { method: 'POST', headers: { authorization: `Bearer ${config.tavilyKey}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(30_000), body: JSON.stringify({ urls: [url] }) })
  if (!r.ok) throw new Error(`The page reader returned ${r.status}`)
  const text = String((await r.json() as any).results?.[0]?.raw_content ?? '')
  if (!text.trim()) throw new Error('That page could not be read.')
  return { text: text.slice(0, 30_000), site: host(url) }
})
export const GOV = ['gov.in', 'nic.in', 'india.gov.in', 'myscheme.gov.in', 'pib.gov.in']
export const PROPERTY = ['99acres.com', 'magicbricks.com', 'housing.com', 'nobroker.in', 'squareyards.com', 'makaan.com', 'commonfloor.com']

/** Reads a price out of a listing snippet. Returns nothing unless one is clearly written there. */
export function priceIn(text: string): { label: string; value: number } | undefined {
  const m = text.match(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|crores?|cr)?\b/i)
  if (!m) return
  const u = (m[2] ?? '').toLowerCase(), n = parseFloat(m[1].replace(/,/g, ''))
  const value = n * (/^(k|t)/.test(u) ? 1e3 : /^l/.test(u) ? 1e5 : /^c/.test(u) ? 1e7 : 1)
  return value >= 1000 ? { label: m[0].trim(), value } : undefined
}
export async function jobs(what: string, where: string, internship: boolean) {
  const { id, key } = config.adzuna
  if (!id || !key) throw new NotConfigured('Adzuna is not set up on this server.')
  const p = new URLSearchParams({ app_id: id, app_key: key, results_per_page: '8', what: internship ? `${what} intern` : what, where, 'content-type': 'application/json' })
  const r = await fetch(`https://api.adzuna.com/v1/api/jobs/in/search/1?${p}`, { signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(`Adzuna returned ${r.status}`)
  return (await r.json() as { results: any[] }).results
}
export async function mandi(state: string, commodity: string, district?: string) {
  if (!config.dataGovKey) throw new NotConfigured('Live mandi prices are not set up on this server (DATA_GOV_IN_API_KEY is missing).')
  const p = new URLSearchParams({ 'api-key': config.dataGovKey, format: 'json', limit: '15' })
  if (state) p.set('filters[state.keyword]', state)
  if (commodity) p.set('filters[commodity]', commodity)
  if (district) p.set('filters[district]', district)
  const r = await fetch(`https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?${p}`, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`data.gov.in returned ${r.status}`)
  return (await r.json() as { records?: any[] }).records ?? []
}
