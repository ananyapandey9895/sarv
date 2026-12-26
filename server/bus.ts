import { EventEmitter } from 'node:events'
const bus = new EventEmitter().setMaxListeners(0)
/** Pushes live updates (call status, reminders) to every open tab of one user. */
export const notify = (userId: string, event: object) => bus.emit(userId, event)
export const subscribe = (userId: string, f: (e: object) => void) => { bus.on(userId, f); return () => { bus.off(userId, f) } }
