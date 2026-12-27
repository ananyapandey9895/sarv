import { Worker } from 'node:worker_threads'

/** How much of a file an agent reads, in characters. */
export const FILE_CHARS = 30_000
const TYPES = 'Add a PDF, a Word file (.docx) or a text file.'

/** Reads the words out of a file. Throws a message that can be shown to the user. */
export async function readFile(name: string, data: Buffer): Promise<{ text: string; cut: boolean }> {
  const ext = name.toLowerCase().match(/\.(\w+)$/)?.[1] ?? ''
  let raw: string
  if (data.subarray(0, 1024).includes('%PDF-')) raw = await inWorker('pdf', data)
  else if (ext === 'docx' && data.subarray(0, 2).toString() === 'PK') raw = await inWorker('docx', data)
  else if (['txt', 'md', 'csv'].includes(ext) && !data.includes(0)) {
    try { raw = new TextDecoder('utf-8', { fatal: true }).decode(data) } catch { throw new Error('This text file uses an old format. Save it as UTF-8 and try again.') }
  } else throw new Error(`Yapper can’t read this kind of file. ${TYPES}`)
  const text = raw.replace(/\0/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim()
  if (text.replace(/\s/g, '').length < 3) throw new Error('No words were found in this file. Photos and scanned pages can’t be read yet.')
  return { text: text.slice(0, FILE_CHARS), cut: text.length > FILE_CHARS }
}
const inWorker = (kind: 'pdf' | 'docx', data: Buffer) => new Promise<string>((done, fail) => {
  const bad = () => fail(new Error('This file couldn’t be opened. It may be damaged or locked with a password.'))
  const w = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { kind, data: new Uint8Array(data) }, resourceLimits: { maxOldGenerationSizeMb: 256 }, stdout: true, stderr: true })
  const timer = setTimeout(() => { void w.terminate(); fail(new Error('This file took too long to read. Try a shorter one.')) }, 15_000)
  w.once('message', (t: string) => { done(t); void w.terminate() })
  w.once('error', bad)
  w.once('exit', () => { clearTimeout(timer); bad() })
})
