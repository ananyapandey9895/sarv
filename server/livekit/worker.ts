import { fileURLToPath } from 'node:url'
import { type JobContext, WorkerOptions, cli, defineAgent } from '@livekit/agents'
import { RemoteAudioTrack, RoomEvent, TrackKind } from '@livekit/rtc-node'
import '../agents/definitions.ts' // Side-effect: registers the ready-made agents (same as the main server does).
import { config } from '../config.ts'
import { initDb } from '../db.ts'
import { log } from '../log.ts'
import { attach, claimStream, createWalkIn } from '../telephony/service.ts'
import { AUDIO_CFG, LivekitBridge } from './transport.ts'

// The worker runs in its own process, so it opens the database once, on its first job.
let dbReady: Promise<void> | undefined
const ensureDb = () => (dbReady ??= initDb())

/** Resolves with the caller's audio track once it is published and subscribed. */
function waitForCallerAudio(ctx: JobContext): Promise<RemoteAudioTrack> {
  return new Promise((resolve, reject) => {
    const find = () => {
      for (const p of ctx.room.remoteParticipants.values())
        for (const pub of p.trackPublications.values())
          if (pub.track && pub.kind === TrackKind.KIND_AUDIO) return pub.track as RemoteAudioTrack
      return undefined
    }
    const existing = find()
    if (existing) return resolve(existing)
    const onSub = (track: RemoteAudioTrack) => { if (track.kind === TrackKind.KIND_AUDIO) { cleanup(); resolve(track) } }
    const timer = setTimeout(() => { cleanup(); reject(new Error('No caller audio within 60s')) }, 60_000)
    const cleanup = () => { clearTimeout(timer); ctx.room.off(RoomEvent.TrackSubscribed, onSub as never) }
    ctx.room.on(RoomEvent.TrackSubscribed, onSub as never)
  })
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    await ensureDb()
    await ctx.connect()
    const meta = JSON.parse(ctx.job.metadata || '{}') as { callId?: string; token?: string }
    // With a token it's a real phone call; without one it's a free walk-in room (softphone/browser test).
    const call = meta.token ? await claimStream(meta.token) : await createWalkIn()
    if (!call) { log('warn', 'livekit.worker.rejected', { call: meta.callId }); await ctx.room.disconnect(); return }

    const bridge = new LivekitBridge(ctx.room)
    await bridge.publish()
    // Hold the greeting until the caller's audio track arrives (they answered); greeting into a
    // still-ringing room plays into the void and throws off the playout timing for the rest of the call.
    const live = await attach(call, bridge.transport, AUDIO_CFG, { deferGreet: true })
    bridge.played = id => live.session.played(id)

    const track = await waitForCallerAudio(ctx).catch(() => null)
    if (!track) return void live.session.close()
    bridge.listen(track, b64 => live.session.audio(b64))
    live.greet()

    ctx.room.on(RoomEvent.Disconnected, () => live.session.close())
    ctx.room.on(RoomEvent.ParticipantDisconnected, () => { if (ctx.room.remoteParticipants.size === 0) live.session.close() })
    log('info', 'livekit.worker.attached', { call: call.id })
  },
})

cli.runApp(new WorkerOptions({
  agent: fileURLToPath(import.meta.url),
  // A name means explicit dispatch (SIP calls); no name means the agent auto-joins every room (free playground test).
  ...(config.livekit.agentName ? { agentName: config.livekit.agentName } : {}),
  wsURL: config.livekit.url, apiKey: config.livekit.apiKey, apiSecret: config.livekit.apiSecret,
}))
