import { z } from 'zod'
import { config } from '../config.ts'
import { numbersIn } from '../tools/phones.ts'
import { registerTool } from '../tools/registry.ts'
import { readPage } from '../tools/web.ts'

registerTool({
  name: 'read_page', label: 'Reading the page', common: true, skill: 'web', source: { name: 'Web search', for: 'Current facts, prices, news and listing pages', missing: () => config.tavilyKey ? [] : ['TAVILY_API_KEY'] },
  description: 'Read one web page in full. Use it after a search for details a snippet leaves out, such as a business’s phone number, menu, fees or timings.',
  schema: z.object({ url: z.url({ protocol: /^https?$/ }).max(600).describe('A link from a search result, or one the user gave'), title: z.string().max(100).describe('The business or page name') }),
  run: async a => {
    const p = await readPage(a.url), phones = numbersIn(p.text).slice(0, 5), phone = phones.length === 1 ? phones[0] : undefined
    return { data: { site: p.site, text: p.text.slice(0, 9000), phones_on_page: phones, note: phones.length > 1 ? 'Several numbers are listed. Say what the page says each one is for.' : undefined }, contacts: phones.map(x => ({ phone: x, name: a.title, source: p.site })),
      cards: [{ type: 'link', kind: 'web', title: a.title, url: a.url, site: p.site, phone, source: p.site }] }
  },
})
