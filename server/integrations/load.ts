import { readdirSync } from 'node:fs'
/** Every other file in this folder adds itself with registerTool, so a new integration is one new file. */
for (const f of readdirSync(import.meta.dirname).filter(f => f.endsWith('.ts') && f !== 'load.ts').sort()) await import(new URL(f, import.meta.url).href)
