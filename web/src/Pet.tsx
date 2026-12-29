import { useEffect, useRef } from 'react'
import { CAST, SIZE, frame, pose } from './pixel-yapper.js'
import { useApp } from './ui'

/** Little prompts the pet offers. Click the bubble and it starts that chat. */
const PROMPTS: [string, string][] = [
  ['Need a place? Let’s make a PG hunter.', '/make'],
  ['Give me a job. One sentence is enough.', '/make'],
  ['I can phone someone for you. Try me.', '/home'],
  ['Want three agents on one question?', '/home'],
  ['Remind you to pay rent on the 1st?', '/home'],
]
const KEYS: Record<string, [number, number]> = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] }

/** A small yapper that roams the whole screen: drag it, walk it with WASD, poke it for a chat prompt. */
export function Pet() {
  const app = useApp()
  const go = useRef(app.go); go.current = app.go
  const box = useRef<HTMLDivElement>(null)
  const say = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const boxEl = box.current!, sayEl = say.current!, canvasEl = canvas.current!
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    // On-screen size == canvas size == movement-bounds size, so the pet looks right and clamps right.
    const size = innerWidth < 700 ? 96 : 132
    canvasEl.width = canvasEl.height = size
    canvasEl.style.width = canvasEl.style.height = `${size}px`
    const cx = canvasEl.getContext('2d')!; cx.imageSmoothingEnabled = false
    const look = CAST.chalo, offset = Math.random() * 3000
    let mood = 'idle', lastFrame: HTMLCanvasElement | null = null
    let x = innerWidth - size - 24, y = innerHeight - size - 24
    let busy = 0, touched = performance.now(), hover = false, wasd = true
    let drag: { dx: number; dy: number; sx: number; sy: number } | null = null, dragged = false
    let stroll = 0, strollEnds = 0, pokes: number[] = [], next = 1, target = ''
    const held = new Set<string>()
    const keyOf = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key)
    let hideTimer = 0

    const place = () => {
      x = Math.max(0, Math.min(document.documentElement.clientWidth - size, x))
      y = Math.max(0, Math.min(innerHeight - size, y))
      boxEl.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`
      boxEl.classList.toggle('pet-left', x < innerWidth / 2)
      boxEl.classList.toggle('pet-low', y < 120)
    }
    const act = (m: string, ms: number) => { mood = m; busy = performance.now() + ms; touched = performance.now() }
    const speak = (text: string, m: string, ms: number, go = '') => {
      sayEl.textContent = text; sayEl.hidden = false; target = go
      clearTimeout(hideTimer); hideTimer = window.setTimeout(() => { sayEl.hidden = true; target = '' }, ms); act(m, ms)
    }

    const greet = setTimeout(() => speak(PROMPTS[0][0], 'yap', 6000, PROMPTS[0][1]), 1200)

    const onPoke = () => {
      if (dragged) { dragged = false; return }
      const now = performance.now(); wasd = true; pokes = [...pokes.filter(t => now - t < 4000), now]
      if (pokes.length > 4) { pokes = []; return speak('That’s enough poking. I’m sulking.', 'sulk', 4200) }
      if (mood === 'sleep') return speak('I wasn’t asleep. I was thinking.', 'yap', 3200)
      const [t, g] = PROMPTS[next++ % PROMPTS.length]; speak(t, 'yap', 6000, g)
    }
    const onSay = () => { if (target) { sayEl.hidden = true; const g = target; target = ''; go.current(g) } }
    const onEnter = (e: PointerEvent) => { hover = e.pointerType === 'mouse' }
    const onLeave = () => { hover = false }
    const onDown = (e: PointerEvent) => { if (e.button) return; dragged = false; drag = { dx: e.clientX - x, dy: e.clientY - y, sx: e.clientX, sy: e.clientY }; canvasEl.setPointerCapture(e.pointerId) }
    const onMove = (e: PointerEvent) => {
      if (!drag) return
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) dragged = true
      if (dragged) { x = e.clientX - drag.dx; y = e.clientY - drag.dy; act('hyped', 400); place() }
    }
    const onUp = () => { drag = null }
    const onKeyDown = (e: KeyboardEvent) => {
      const k = keyOf(e)
      if (k === 'Escape') { wasd = false; held.clear(); sayEl.hidden = true; return }
      if (!KEYS[k] || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.closest?.('input,select,textarea')) return
      if (document.activeElement !== canvasEl && (k.startsWith('Arrow') || !wasd)) return
      e.preventDefault(); held.add(k)
    }
    const onKeyUp = (e: KeyboardEvent) => held.delete(keyOf(e))
    const onBlur = () => held.clear()
    const onScroll = () => { touched = performance.now() }

    canvasEl.addEventListener('click', onPoke)
    sayEl.addEventListener('click', onSay)
    canvasEl.addEventListener('pointerenter', onEnter)
    canvasEl.addEventListener('pointerleave', onLeave)
    canvasEl.addEventListener('pointerdown', onDown)
    canvasEl.addEventListener('pointermove', onMove)
    canvasEl.addEventListener('pointerup', onUp)
    canvasEl.addEventListener('pointercancel', onUp)
    addEventListener('keydown', onKeyDown)
    addEventListener('keyup', onKeyUp)
    addEventListener('blur', onBlur)
    addEventListener('resize', place)
    addEventListener('scroll', onScroll, { passive: true })

    let then = performance.now(), drawn = 0, raf = 0
    const live = (now: number) => {
      const dt = Math.min(50, now - then); then = now
      let vx = 0, vy = 0
      for (const k of held) { vx += KEYS[k][0]; vy += KEYS[k][1] }
      const m = Math.hypot(vx, vy)
      if (m) { x += (vx / m) * dt * 0.2; y += (vy / m) * dt * 0.2; place(); act(vx ? (vx < 0 ? 'walk-left' : 'walk-right') : vy < 0 ? 'walk-up' : 'walk-down', 60) }
      else if (now > busy && !drag) {
        const quiet = now - touched
        if (hover) { mood = 'listen'; touched = now }
        else if (quiet > 25000) mood = 'sleep'
        else if (quiet > 4000 && !still.matches && y > innerHeight - size - 20) {
          if (now > strollEnds) { const edge = document.documentElement.clientWidth - size; stroll = stroll ? 0 : x > edge - 40 ? -1 : x < 40 ? 1 : Math.random() < 0.5 ? -1 : 1; strollEnds = now + 1300 + Math.random() * 2200 }
          x += stroll * dt * 0.07; if (stroll) place(); mood = stroll ? (stroll < 0 ? 'walk-left' : 'walk-right') : 'idle'
        } else mood = 'idle'
      }
      if (now - drawn > 40) {
        drawn = now
        const f = frame(look, pose(mood, now + offset, still.matches))
        if (f !== lastFrame) { lastFrame = f; cx.clearRect(0, 0, size, size); cx.drawImage(f, 0, 0, size, size) }
      }
      raf = requestAnimationFrame(live)
    }
    place(); raf = requestAnimationFrame(live)

    return () => {
      clearTimeout(greet); clearTimeout(hideTimer); cancelAnimationFrame(raf)
      canvasEl.removeEventListener('click', onPoke); sayEl.removeEventListener('click', onSay)
      canvasEl.removeEventListener('pointerenter', onEnter); canvasEl.removeEventListener('pointerleave', onLeave)
      canvasEl.removeEventListener('pointerdown', onDown); canvasEl.removeEventListener('pointermove', onMove)
      canvasEl.removeEventListener('pointerup', onUp); canvasEl.removeEventListener('pointercancel', onUp)
      removeEventListener('keydown', onKeyDown); removeEventListener('keyup', onKeyUp)
      removeEventListener('blur', onBlur); removeEventListener('resize', place); removeEventListener('scroll', onScroll)
    }
  }, [])

  return (
    <div ref={box} className="pet" aria-live="polite">
      <button ref={say} hidden className="pet-say" />
      <canvas ref={canvas} className="pet-art image-pixelated" aria-label="Chalo, a yapper. Poke it for a prompt, drag it anywhere, or walk it with WASD." />
    </div>
  )
}
