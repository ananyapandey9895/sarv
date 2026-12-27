import { CAST, SIZE, frame, pose } from './yapper.js'
const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)')

// Night sky and grass, drawn a pixel at a time
function pixels(canvas, w, h, color, inside) { canvas.width = w; canvas.height = h; const c = canvas.getContext('2d'); c.fillStyle = color
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x + .5, y + .5)) c.fillRect(x, y, 1, 1) }
const disc = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 < r * r
pixels(document.querySelector('.moon'), 13, 13, '#338457', (x, y) => disc(x, y, 6, 7, 5.6) && !disc(x, y, 8.6, 4.8, 5))
pixels(document.querySelector('.cloud-a'), 24, 7, '#c7daba', (x, y) => y > 1 && (disc(x, y, 6, 6, 4) || disc(x, y, 12, 5, 5) || disc(x, y, 19, 6, 4)))
pixels(document.querySelector('.cloud-b'), 14, 5, '#c7daba', (x, y) => disc(x, y, 4, 5, 3.4) || disc(x, y, 9, 4.5, 4))
{ const noise = s => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x) }, small = document.createElement('canvas'), big = document.createElement('canvas')
  pixels(small, 96, 6, '#338457', (x, y) => 6 - y < 2 + Math.floor(noise(Math.floor(x) + 5) ** 2 * 5))
  big.width = 384; big.height = 24; const c = big.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, 384, 24)
  document.documentElement.style.setProperty('--grass', `url(${big.toDataURL()})`) }

// One clock draws every yapper that is on screen
const actors = [], seen = new IntersectionObserver(es => es.forEach(e => { e.target.actor.visible = e.isIntersecting }))
function actor(canvas, who, mood, scale = 3) {
  const a = { canvas, look: CAST[who], mood, visible: true, offset: Math.random() * 3000 }
  canvas.width = canvas.height = SIZE * scale; canvas.actor = a; actors.push(a); seen.observe(canvas); return a
}
for (const c of document.querySelectorAll('[data-yapper]')) actor(c, c.dataset.yapper, c.dataset.mood)
let drawn = 0
function draw(now) { if (now - drawn < 40) return; drawn = now
  for (const a of actors) { if (!a.visible) continue
    const f = frame(a.look, pose(a.mood, now + a.offset, still.matches)); if (f === a.last) continue
    a.last = f; const c = a.canvas.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, a.canvas.width, a.canvas.height); c.drawImage(f, 0, 0, a.canvas.width, a.canvas.height) } }

const YAPS = ['Gym at 7. I’ve heard every excuse. Try me.', 'Beta, that is not a dinner. That is a biscuit.', 'You said “someday”. I heard “Saturday”.', 'No rush. What’s the loudest thought right now?', 'One chapter today. You can do one.', 'Third coffee this week. I’m counting.', 'Your dumbbells called. They feel ignored.']
let yap = 0
$('yap-next').addEventListener('click', () => { yap = (yap + 1) % YAPS.length; $('yap-line').textContent = YAPS[yap] })

// The one in the corner: wander, walk, drag, poke, sulk, nap
const box = $('pet'), button = $('pet-btn'), zoom = innerWidth < 700 ? 2 : 3, size = SIZE * zoom, pet = actor(button.firstElementChild, 'chalo', 'idle', zoom)
const LINES = ['Make your own and I’ll move out.', 'You scroll. I’ll yap.', 'Poke me again. See what happens.']
const KEYS = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] }
let x = 1e5, y = 1e5, busy = 0, touched = performance.now(), line = 0, pokes = [], hover = false, wasd = true, drag = null, dragged = false, stroll = 0, strollEnds = 0
const held = new Set(), keyOf = e => e.key.length === 1 ? e.key.toLowerCase() : e.key
function place() { x = Math.max(0, Math.min(document.documentElement.clientWidth - size, x)); y = Math.max(0, Math.min(innerHeight - size, y))
  box.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; box.classList.toggle('left', x < innerWidth / 2); box.classList.toggle('low', y < 110) }
const act = (mood, ms) => { pet.mood = mood; busy = performance.now() + ms; touched = performance.now() }
let hide = setTimeout(() => { $('pet-say').hidden = true }, 9000)
if (!matchMedia('(hover: hover)').matches) $('pet-say').hidden = true
function say(text, mood, ms = 3200) { $('pet-say').textContent = text; $('pet-say').hidden = false; clearTimeout(hide); hide = setTimeout(() => { $('pet-say').hidden = true }, ms); act(mood, ms) }
button.addEventListener('click', () => { if (dragged) { dragged = false; return }
  const now = performance.now(); wasd = true; pokes = [...pokes.filter(t => now - t < 4000), now]
  if (pokes.length > 4) { pokes = []; say('That’s enough poking. I’m sulking.', 'sulk', 4200) }
  else if (pet.mood === 'sleep') say('I wasn’t asleep. I was thinking.', 'yap')
  else say(LINES[line++ % LINES.length], 'yap') })
button.addEventListener('pointerenter', e => { hover = e.pointerType === 'mouse' }); button.addEventListener('pointerleave', () => { hover = false })
button.addEventListener('pointerdown', e => { if (e.button) return; dragged = false; drag = { dx: e.clientX - x, dy: e.clientY - y, sx: e.clientX, sy: e.clientY }; button.setPointerCapture(e.pointerId) })
button.addEventListener('pointermove', e => { if (!drag) return; if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) dragged = true
  if (dragged) { x = e.clientX - drag.dx; y = e.clientY - drag.dy; act('hyped', 400); place() } })
for (const type of ['pointerup', 'pointercancel']) button.addEventListener(type, () => { drag = null })
addEventListener('keydown', e => { const k = keyOf(e)
  if (k === 'Escape') { wasd = false; held.clear(); $('pet-say').hidden = true; return }
  if (!KEYS[k] || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,select,textarea')) return
  if (document.activeElement !== button && (k.startsWith('Arrow') || !wasd)) return // Arrow keys still scroll the page
  e.preventDefault(); held.add(k) })
addEventListener('keyup', e => held.delete(keyOf(e))); addEventListener('blur', () => held.clear())
addEventListener('resize', place); addEventListener('scroll', () => { touched = performance.now() }, { passive: true })

let then = performance.now()
function live(now) { const dt = Math.min(50, now - then); then = now
  let vx = 0, vy = 0; for (const k of held) { vx += KEYS[k][0]; vy += KEYS[k][1] }
  const m = Math.hypot(vx, vy)
  if (m) { x += vx / m * dt * .2; y += vy / m * dt * .2; place(); act(vx ? vx < 0 ? 'walk-left' : 'walk-right' : vy < 0 ? 'walk-up' : 'walk-down', 60) }
  else if (now > busy && !drag) { const quiet = now - touched
    if (hover) { pet.mood = 'listen'; touched = now }
    else if (quiet > 25000) pet.mood = 'sleep'
    else if (quiet > 4000 && !still.matches && y > innerHeight - size - 20) { // Potter about along the bottom
      if (now > strollEnds) { const edge = document.documentElement.clientWidth - size; stroll = stroll ? 0 : x > edge - 40 ? -1 : x < 40 ? 1 : Math.random() < .5 ? -1 : 1; strollEnds = now + 1300 + Math.random() * 2200 }
      x += stroll * dt * .07; if (stroll) place(); pet.mood = stroll ? stroll < 0 ? 'walk-left' : 'walk-right' : 'idle' }
    else pet.mood = 'idle' }
  draw(now); requestAnimationFrame(live) }
place(); requestAnimationFrame(live)
