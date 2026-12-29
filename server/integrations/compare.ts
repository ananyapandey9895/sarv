import { z } from 'zod'
import { BRAND } from '../../shared/brand.ts'
import { id, q } from '../db.ts'
import { callable, numbersIn } from '../tools/phones.ts'
import { registerTool } from '../tools/registry.ts'

/** Opens Find and call from a chat. It only prepares a search: the user still reviews it and presses call. */
registerTool({
  name: 'compare_by_phone', label: 'Setting up the calls', common: true, skill: 'calls', webOnly: true,
  description: 'Set up a Find and call search: an AI caller phones several places with the same questions and ranks the answers. Use it when the user wants quotes, availability or a choice between places. Nothing is dialled until the user reviews it.',
  schema: z.object({ goal: z.string().min(8).max(600).describe('What they need in one or two sentences, with area, city, budget and what to ask. No phone numbers.'), phones: z.array(z.string().max(25)).max(8).default([]).describe('Numbers of places already found in this chat to call. Leave empty to search for new ones.') }),
  run: async (a, c) => {
    if (numbersIn(a.goal).length) return { data: { error: 'Leave phone numbers out of goal. Put numbers from this chat in phones.' } }
    const known = await q<{ phone: string; name: string }>('select phone,name from contacts where conversation_id=$1', [c.conv.id])
    const picked = [...new Set(a.phones.map(callable))].map(p => known.find(k => k.phone === p))
    if (picked.some(p => !p)) return { data: { error: 'Some of those numbers did not come from results in this chat, so they cannot be used. Leave them out.' } }
    const lines = picked.map(p => `${p!.name.replace(/[\n,;|/\d]/g, ' ').trim() || 'Contact'}, ${p!.phone}`), iid = id()
    await q('insert into investigations(id,user_id,conversation_id,goal,agent_name,find,location) values($1,$2,$3,$4,$5,$6,$7)', [iid, c.user.id, c.conv.id, [a.goal, ...lines].join('\n'), BRAND, !lines.length, c.conv.location && JSON.stringify(c.conv.location)])
    return { data: { status: 'ready_to_review', note: 'No calls have been made. Tell the user to open it, check the list and press call.' }, cards: [{ type: 'compare', id: iid, goal: a.goal }] }
  },
})
