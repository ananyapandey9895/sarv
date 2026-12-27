import { useEffect, useId, type ReactNode } from 'react'
import { faceFrom, type Face } from '../../shared/agent.ts'
import type { Agent } from './api'

/** Background, head, features. All from the design system's greens, black, white and light grey. */
const COLORS = [['#8cc63f', '#1b1b1b', '#ffffff'], ['#ffffff', '#8cc63f', '#1b1b1b'], ['#1f6c37', '#ffffff', '#1b1b1b'], ['#e8eaed', '#1b1b1b', '#8cc63f'], ['#0c5124', '#8cc63f', '#1b1b1b'], ['#8cc63f', '#ffffff', '#1b1b1b'], ['#6faa3a', '#0c5124', '#ffffff'], ['#8cc63f', '#0c5124', '#ffffff']]
const HEADS = [
  <rect x="22" y="30" width="56" height="54" rx="16" />, <circle cx="50" cy="57" r="30" />, <rect x="16" y="34" width="68" height="46" rx="23" />,
  <rect x="27" y="26" width="46" height="60" rx="23" />, <path d="M20 84V58a30 30 0 0 1 60 0v26a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z" />, <path d="M34 29h32q5 0 7.500 4.300L86 53q2.500 4.500 0 9L73.500 82q-2.500 4-7.500 4H34q-5 0-7.500-4L14 62q-2.500-4.500 0-9l12.500-19.700Q29 29 34 29z" />,
]
const EYES = [
  <><circle cx="39" cy="54" r="5" /><circle cx="61" cy="54" r="5" /></>, <><rect x="35.500" y="46" width="7" height="15" rx="3.500" /><rect x="57.500" y="46" width="7" height="15" rx="3.500" /></>,
  <><circle cx="39" cy="54" r="7.500" fill="none" strokeWidth="4" className="ln" /><circle cx="61" cy="54" r="7.500" fill="none" strokeWidth="4" className="ln" /></>, <path d="M33 56q6-8 12 0M55 56q6-8 12 0" fill="none" strokeWidth="4.500" className="ln" />,
  <><path d="M32 52h14a7 7 0 0 1-14 0z" /><path d="M54 52h14a7 7 0 0 1-14 0z" /></>, <><circle cx="38" cy="54" r="7" /><circle cx="62" cy="54" r="3.500" /></>,
]
const MOUTHS = [
  <path d="M40 69q10 9 20 0" fill="none" strokeWidth="4.500" className="ln" />, <path d="M39 67h22a11 9 0 0 1-22 0z" />, <path d="M42 71h16" fill="none" strokeWidth="4.500" className="ln" />,
  <circle cx="50" cy="71" r="4.500" />, <path d="M43 72q9 2 15-5" fill="none" strokeWidth="4.500" className="ln" />, <rect x="40" y="66" width="20" height="8" rx="4" />,
]
/** Drawn in the head colour, above the head. */
const TOPS = [
  <><path d="M50 32V16" fill="none" strokeWidth="4" className="ln" /><circle cx="50" cy="14" r="5.500" /></>, <><path d="M38 32 31 17M62 32l7-15" fill="none" strokeWidth="4" className="ln" /><circle cx="30" cy="15" r="4.500" /><circle cx="70" cy="15" r="4.500" /></>,
  <path d="M34 34q-3-16 9-18-2 6 3 8 1-10 12-12-3 7 3 10 5-3 6-6 6 9-1 18z" />, <circle cx="50" cy="21" r="10" />, <path d="M50 34q-2-14-16-15 1 14 16 15 1-17 17-19 0 17-17 19z" />,
  <path d="M26 38q2-20 24-20t24 20z" />, <><circle cx="29" cy="31" r="10" /><circle cx="71" cy="31" r="10" /></>, null,
]
const EXTRAS: ReactNode[] = [null, null, <path d="M50 63q-6-4-13 3 8 3 13-1 5 4 13 1-7-7-13-3z" />, <><circle cx="31" cy="66" r="3.500" opacity=".45" /><circle cx="69" cy="66" r="3.500" opacity=".45" /></>, <circle cx="50" cy="42" r="2.500" />]
export const faceOf = (a?: Pick<Agent, 'id' | 'face'>) => a?.face ?? faceFrom(a?.id ?? 'someone')

/** An agent's face. It blinks, looks around when big, and moves its mouth while it talks. */
export function FaceArt({ face, talking, look, className = '', label }: { face: Face; talking?: boolean; look?: boolean; className?: string; label?: string }) {
  const id = useId(), [bg, head, ink] = COLORS[face.color]
  useEffect(() => {
    if (!look || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const f = (e: PointerEvent) => { const el = document.getElementById(id), r = el?.getBoundingClientRect(); if (!el || !r) return; const x = (e.clientX - r.x - r.width / 2) / innerWidth, y = (e.clientY - r.y - r.height / 2) / innerHeight; el.style.setProperty('--lx', `${Math.max(-1, Math.min(1, x * 2)) * 5}px`); el.style.setProperty('--ly', `${Math.max(-1, Math.min(1, y * 2)) * 4}px`) }
    addEventListener('pointermove', f); return () => removeEventListener('pointermove', f)
  }, [look, id])
  return (
    <svg id={id} viewBox="0 0 100 100" style={{ background: bg }} className={`face ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <g fill={head} stroke={head} strokeWidth="0">{TOPS[face.top]}{HEADS[face.head]}</g>
      <g className="look" fill={ink} stroke={ink} strokeWidth="0"><g className="blink">{EYES[face.eyes]}</g>{EXTRAS[face.extra]}<g className={talking ? 'talk' : ''}>{MOUTHS[face.mouth]}</g></g>
    </svg>
  )
}
const SIZE = { sm: 'size-8 rounded-lg', md: 'size-12 rounded-xl', lg: 'size-20 rounded-box', xl: 'size-32 rounded-box' }
export const AgentFace = ({ agent, size = 'sm', talking, look }: { agent?: Pick<Agent, 'id' | 'face'>; size?: keyof typeof SIZE; talking?: boolean; look?: boolean }) => <FaceArt face={faceOf(agent)} talking={talking} look={look} className={`shrink-0 ${SIZE[size]}`} />
