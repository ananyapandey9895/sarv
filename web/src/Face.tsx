import { useEffect, useRef } from 'react'
import { faceFrom, type Face } from '../../shared/agent.ts'
import type { Agent } from './api'
import { frame, pose, SIZE as GRID, type Look } from './pixel-yapper.js'

/** Turns an agent's saved face numbers into one of the pixel creatures from the landing page. */
const LOOK = {
  shape: ['round', 'tall', 'boxy', 'squat', 'wide', 'egg'], color: ['green', 'milk', 'pine', 'sand', 'mint', 'leaf', 'gold', 'slate'],
  hat: ['band', 'bun', 'brim', 'nightcap', 'phones', 'grad', 'chef', 'tuft'], eyes: ['open', 'dots', 'glasses', 'happy', 'down', 'wink'],
  mouth: ['smile', 'grin', 'flat', 'oh', 'smirk', 'wide'], extra: ['', '', 'moustache', 'cheeks', 'bindi'],
}
const lookOf = (f: Face): Look => ({ shape: LOOK.shape[f.head], color: LOOK.color[f.color], hat: LOOK.hat[f.top], eyes: LOOK.eyes[f.eyes], mouth: LOOK.mouth[f.mouth], extra: LOOK.extra[f.extra] })
const f = (head: number, color: number, top: number, eyes: number, mouth: number, extra = 0): Face => ({ head, color, top, eyes, mouth, extra })
/** Ready-made agents get a look that suits the job. */
const CREW: Record<string, Face> = {
  health: f(0, 1, 4, 0, 0, 3), realestate: f(2, 5, 2, 0, 1), tutor: f(1, 3, 5, 2, 0), legal: f(4, 7, 5, 2, 0, 2), finance: f(3, 6, 4, 0, 0), career: f(5, 0, 0, 0, 1),
  travel: f(0, 4, 2, 3, 1), government: f(2, 2, 2, 2, 0), agriculture: f(4, 0, 7, 3, 0, 3), vehicle: f(3, 7, 2, 5, 4), daily: f(5, 6, 6, 3, 1),
}
export const faceOf = (a?: Pick<Agent, 'id' | 'face'>) => a?.face ?? CREW[a?.id ?? ''] ?? faceFrom(a?.id ?? 'someone')

/** An agent's creature. It blinks, turns towards the pointer when `look` is set, and moves its mouth while it talks. */
export function FaceArt({ face, talking, look, still, className = '', label }: { face: Face; talking?: boolean; look?: boolean; still?: boolean; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), key = JSON.stringify(face)
  useEffect(() => {
    const el = ref.current, x = el?.getContext('2d')
    if (!el || !x) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, l = lookOf(face), offset = Math.random() * 3000
    let turn = 0
    const draw = () => { const p = { ...pose(talking ? 'yap' : 'rest', calm || still && !talking ? 1000 : performance.now() + offset, calm || still && !talking), turn }; x.clearRect(0, 0, GRID, GRID); x.drawImage(frame(l, p), 0, 0) }
    draw()
    if (calm || still && !talking) return
    const timer = setInterval(draw, 120)
    const follow = (e: PointerEvent) => { const r = el.getBoundingClientRect(), dx = e.clientX - r.x - r.width / 2; turn = Math.abs(dx) < r.width / 3 ? 0 : Math.sign(dx) }
    if (look) addEventListener('pointermove', follow)
    return () => { clearInterval(timer); removeEventListener('pointermove', follow) }
  }, [key, talking, look, still])
  return <canvas ref={ref} width={GRID} height={GRID} className={`image-pixelated object-contain ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}
const SIZE = { sm: 'size-10', md: 'size-[60px]', lg: 'size-20', xl: 'size-40' }
export const AgentFace = ({ agent, size = 'sm', talking, look }: { agent?: Pick<Agent, 'id' | 'face'>; size?: keyof typeof SIZE; talking?: boolean; look?: boolean }) => <FaceArt face={faceOf(agent)} talking={talking} look={look} still={size === 'sm'} className={`shrink-0 ${SIZE[size]}`} />
