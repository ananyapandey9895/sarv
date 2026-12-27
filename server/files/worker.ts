import { parentPort, workerData } from 'node:worker_threads'

/** Runs apart from the server, so a broken or hostile file can't slow down or crash it. */
const { kind, data } = workerData as { kind: 'pdf' | 'docx'; data: Uint8Array }
if (kind === 'pdf') {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const { text } = await extractText(await getDocumentProxy(data), { mergePages: false })
  parentPort!.postMessage(text.join('\n\n'))
} else {
  const mammoth = (await import('mammoth')).default
  parentPort!.postMessage((await mammoth.extractRawText({ buffer: Buffer.from(data) })).value)
}
