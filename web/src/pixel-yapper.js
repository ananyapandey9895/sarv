// Draws every yapper from a short description, on a 40x40 grid. Feet stand on row 38.
const TONES = {
  green: ['#c4e88c', '#8cc63f', '#6faa3a', '#1f6c37'],
  leaf: ['#8cc63f', '#6faa3a', '#4c9440', '#0c5124'],
  pine: ['#6faa3a', '#2d8245', '#1f6c37', '#0c5124'],
  milk: ['#ffffff', '#e8eaed', '#c2c6ca', '#8b8b8b'],
  mint: ['#d6f2df', '#9fd8b4', '#6fb78b', '#2f7a52'],
  sand: ['#f7ecca', '#e3d09a', '#c2a96b', '#7d6a3a'],
  gold: ['#f8e39a', '#e6be4a', '#bd9228', '#6e5210'],
  slate: ['#c6d0cc', '#94a49e', '#6d7d76', '#37443e'],
}
const INK = '#0b1a10', W = '#ffffff', L = '#e8eaed', S = '#c2c6ca', G = '#8cc63f', F = '#1f6c37', P = '#0c5124'
const SHAPES = { round: [11, 10, 2.3], tall: [9.5, 12, 2.4], boxy: [11, 9.5, 4.2], squat: [13.5, 8.5, 2.6], wide: [12.5, 10.5, 3], egg: [10, 11, 2] }
export const SIZE = 40
export const OPTIONS = { shape: Object.keys(SHAPES), color: Object.keys(TONES), hat: ['band', 'bun', 'brim', 'nightcap', 'phones', 'grad', 'chef', 'tuft'] }
export const CAST = {
  pehelwan: { shape: 'boxy', color: 'green', hat: 'band' },
  dadi: { shape: 'tall', color: 'milk', hat: 'bun' },
  chalo: { shape: 'round', color: 'leaf', hat: 'brim' },
  thehrav: { shape: 'squat', color: 'pine', hat: 'nightcap' },
}

function paint(look, pose) {
  const px = new Map(), key = (x, y) => y * 64 + x
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) px.set(key(x, y), c) }
  const box = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c) }
  const art = (x, y, colors, rows) => rows.forEach((r, j) => [...r].forEach((c, i) => colors[c] && set(x + i, y + j, colors[c])))
  const blob = (cx, cy, rx, ry, n, t) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry, d = Math.abs(dx) ** n + Math.abs(dy) ** n
      if (d > 1) continue
      const light = -dx * .6 - dy * .75
      set(x, y, t[light > .6 ? 0 : light > -.28 ? 1 : light > -.78 ? 2 : 3])
    }
  }
  const t = TONES[look.color], [rx, ry, n] = SHAPES[look.shape]
  const { mouth: said = 0, eyes: posed = 'open', step = 0, bob = 0, turn = 0, arms = 0, back = false } = pose
  // An agent's own features show while it is at rest. Blinking and talking win over them.
  const mouth = said === 0 && look.mouth === 'grin' ? 2 : said === 0 && look.mouth === 'wide' ? 3 : said, eyes = posed === 'open' && ['happy', 'down'].includes(look.eyes) ? look.eyes : posed
  const cx = 19.5, cy = 36 - ry + bob, top = Math.round(cy - ry), side = Math.round(rx), dx = turn * 2

  // Feet
  for (const s of [-1, 1]) { const up = step === s ? 2 : 0; blob(cx + s * 5 + turn, 36.5 - up, 3.4, 2, 2, t) }
  // Arms: down, out, or up in the air
  if (look.hat !== 'band') for (const s of [-1, 1]) for (let i = 0; i < (arms ? 5 : 3); i++) box(Math.round(cx + s * (side + i * (arms ? .7 : .5)) - 1), Math.round(cy + 2 + (arms === 2 ? -i * 1.5 : arms === 1 ? -i * .5 : i * .9)), 3, 3, t[s < 0 ? 1 : 2])
  blob(cx, cy, rx, ry, n, t)

  if (!back) {
    // Eyes
    const ey = Math.round(cy - ry * .3), milk = look.color === 'milk'
    for (const s of [-1, 1]) {
      const x = Math.round(cx + s * 4.2 + dx - 2)
      if (look.eyes === 'wink' && s > 0 && eyes === 'open') art(x, ey, { k: INK }, ['.kkk.', 'k...k', '.....'])
      else if (eyes === 'closed') art(x, ey, { k: INK }, ['.....', 'k...k', '.kkk.'])
      else if (eyes === 'happy') art(x, ey, { k: INK }, ['.kkk.', 'k...k', '.....'])
      else if (look.eyes === 'dots') { box(x + 1, ey - 1, 3, 4, INK); set(x + 1, ey - 1, W) }
      else {
        art(x, ey - 2, { w: milk ? L : W, k: milk ? '#8b8b8b' : W }, ['.kkk.', 'kwwwk', 'kwwwk', 'kwwwk', '.kkk.'])
        const lx = x + 1 + (turn > 0 ? 1 : 0) + (turn < 0 ? 0 : s < 0 && !turn ? 1 : 0), ly = ey - 1 + (eyes === 'down' ? 1 : 0)
        box(lx, ly, 2, 3, INK); set(lx, ly, W)
        if (eyes === 'cross') for (let i = 0; i < 6; i++) box(x + i - (s > 0 ? 1 : 0), ey - 4 + Math.round((s < 0 ? i : 5 - i) * .5), 1, 2, INK)
        if (eyes === 'down') box(x, ey - 2, 5, 1, t[3])
      }
    }
    if (look.eyes === 'glasses') { for (const s of [-1, 1]) art(Math.round(cx + s * 4.2 + dx - 3), ey - 3, { k: INK }, ['.kkkkk.', 'k.....k', 'k.....k', 'k.....k', 'k.....k', 'k.....k', '.kkkkk.']) }
    // Mouth: a yapper is mostly mouth, so it gets wide fast.
    const my = Math.round(cy + ry * .18), mx = Math.round(cx + dx)
    if (mouth < 0) art(mx - 4, my + 2, { k: INK }, ['..kkkk..', '.k....k.', 'k......k'])
    else if (mouth === 0 && look.mouth === 'flat') box(mx - 3, my + 2, 6, 1, INK)
    else if (mouth === 0 && look.mouth === 'oh') box(mx - 1, my + 1, 3, 3, INK)
    else if (mouth === 0 && look.mouth === 'smirk') art(mx - 3, my + 1, { k: INK }, ['......k', '.....k.', 'kkkkk..'])
    else if (mouth === 0) art(mx - 4, my + 1, { k: INK }, ['k......k', '.k....k.', '..kkkk..'])
    else {
      const h = 2 + mouth * 2, w = look.shape === 'tall' ? 5 : 6
      for (let j = 0; j < h; j++) { const inset = j === h - 1 ? 2 : j === h - 2 && h > 4 ? 1 : 0
        for (let i = -w + inset; i < w - inset; i++) set(mx + i, my + j, j === 0 ? W : j >= h - 2 && Math.abs(i + .5) < w - 2.5 && h > 4 ? (j === h - 2 ? G : F) : j === 1 && h > 4 ? S : '#0a130c') }
      box(mx - w - 1, my - 1, 1, 2, INK); box(mx + w, my - 1, 1, 2, INK)
    }
  }

  if (!back && look.extra) {
    const ey = Math.round(cy - ry * .3), my = Math.round(cy + ry * .18), mx = Math.round(cx + dx)
    if (look.extra === 'moustache') art(mx - 5, my - 1, { k: INK }, ['..kk.kk...', '.kkkkkkkk.', 'k........k'])
    if (look.extra === 'cheeks') for (const s of [-1, 1]) box(Math.round(cx + s * 8 + dx - 1), my, 3, 2, '#f0a58f')
    if (look.extra === 'bindi') box(mx - 1, ey - 5, 2, 2, '#c2272d')
  }

  // Hats sit on whatever head they get
  const c = Math.round(cx), hats = {
    band() { for (let x = c - side - 1; x <= c + side + 1; x++) if (px.has(key(x, top + 3)) ) { set(x, top + 2, W); set(x, top + 3, S) } art(c + side - 1, top + 1, { w: W, s: S }, ['.ww', 'wws', '.ww', '..s'])
      box(c - 13, top - 5, 27, 1, L); box(c - 13, top - 4, 27, 1, '#8b8b8b'); for (const x of [c - 16, c + 13]) { box(x, top - 8, 4, 8, F); box(x, top - 8, 1, 8, G); box(x + 3, top - 8, 1, 8, P) }
      for (const s of [-1, 1]) { box(c + s * (side - 2) - 1, top - 5, 3, 3, t[1]); for (let y = top - 3; y < top + 9; y++) box(Math.round(c + s * (side - 1 + Math.sin((y - top + 3) / 12 * Math.PI) * 2.6)) - 1, y, 3, 1, t[s < 0 ? 1 : 2]) } },
    bun() { blob(c - .5, top - 3, 4, 3.6, 2, TONES.milk); box(c - 4, top, 8, 1, S); set(c - 2, top - 4, S); set(c - 1, top - 5, S)
      if (!back) { const ey = Math.round(cy - ry * .3); for (const s of [-1, 1]) art(Math.round(cx + s * 4.2 + dx - 3), ey - 3, { k: F }, ['.kkkkk.', 'k.....k', 'k.....k', 'k.....k', 'k.....k', 'k.....k', '.kkkkk.']) } },
    brim() { box(c - 6, top - 5, 13, 5, W); box(c - 5, top - 6, 11, 1, W); box(c + 4, top - 5, 3, 5, S); box(c - 6, top - 1, 13, 2, F); box(c - 10, top + 1, 21, 1, L); box(c - 10, top + 2, 21, 1, S) },
    nightcap() { for (let i = 0; i < 8; i++) box(c - 9 + i + (i >> 1), top + 1 - i, 19 - i * 2, 1, i % 4 < 2 ? W : G); box(c - 11, top + 1, 22, 2, L); box(c + 4, top - 6, 6, 2, G); box(c + 9, top - 5, 2, 3, W); blob(c + 10.5, top - 1, 2.4, 2.4, 2, TONES.milk) },
    phones() { for (let a = 0; a <= 40; a++) { const q = Math.PI * a / 40; box(Math.round(c - .5 + Math.cos(q) * (side + 1)), Math.round(cy - 1 - Math.sin(q) * (ry + 1)), 2, 2, a > 22 ? W : S) } for (const s of [-1, 1]) { box(c + (s < 0 ? -side - 3 : side), Math.round(cy - 4), 4, 7, F); box(c + (s < 0 ? -side - 3 : side), Math.round(cy - 4), 4, 1, G) } },
    grad() { box(c - 6, top - 1, 13, 3, P); [[3, 7], [7, 15], [11, 23], [7, 15]].forEach(([a, w], i) => box(c - a, top - 5 + i, w, 1, i === 3 ? P : F)); box(c + 9, top - 3, 1, 5, G); box(c + 8, top + 2, 3, 2, G) },
    chef() { blob(c - 5, top - 4, 4, 3.6, 2, TONES.milk); blob(c + 5, top - 4, 4, 3.6, 2, TONES.milk); blob(c, top - 6, 5, 4, 2, TONES.milk); box(c - 6, top - 2, 13, 3, L); box(c - 6, top + 1, 13, 1, S) },
    tuft() { art(c - 5, top - 6, { a: t[0], b: t[1], c: t[2] }, ['.a...bb...', '.aa..bb.c.', '.aab.bb.cc', '..aabbbcc.', '..aabbbcc.', '...abbbc..', '...abbbc..']) },
  }
  hats[look.hat]?.()

  for (const k of [...px.keys()]) for (const d of [1, -1, 64, -64]) if (!px.has(k + d) && (k + d) % 64 < SIZE && k + d >= 0) px.set(k + d, INK)
  return px
}

const cache = new Map()
/** A finished 40x40 frame, kept so each pose is only drawn once. */
export function frame(look, pose = {}) {
  const id = JSON.stringify([look, pose])
  if (!cache.has(id)) {
    if (cache.size > 600) cache.clear()
    const c = document.createElement('canvas'); c.width = c.height = SIZE
    const x = c.getContext('2d')
    for (const [k, color] of paint(look, pose)) { x.fillStyle = color; x.fillRect(k % 64, k >> 6, 1, 1) }
    cache.set(id, c)
  }
  return cache.get(id)
}

const YAP = [1, 3, 2, 0, 2, 3, 1, 2]
/** What each mood looks like at a given moment, in milliseconds. */
export function pose(mood, ms, still = false) {
  const beat = still ? 0 : Math.floor(ms / 130), slow = still ? 0 : Math.floor(ms / 620) % 2, blink = !still && ms % 3400 < 130
  switch (mood) {
    case 'yap': return { mouth: still ? 3 : YAP[beat % 8], arms: beat % 4 < 2 ? 1 : 0, eyes: blink ? 'closed' : 'open' }
    case 'hyped': return { mouth: 3, arms: 2, eyes: 'happy', bob: beat % 4 < 2 ? 0 : -2, step: beat % 4 < 2 ? 0 : beat % 8 < 4 ? -1 : 1 }
    case 'sulk': return { mouth: -1, eyes: 'cross', bob: slow }
    case 'sleep': return { mouth: slow, eyes: 'closed', bob: slow }
    case 'listen': return { mouth: 0, eyes: blink ? 'closed' : 'open', turn: still ? 1 : Math.floor(ms / 1300) % 2 ? 1 : -1, bob: slow }
    case 'walk-left': case 'walk-right': case 'walk-down': return { mouth: 1, eyes: 'open', turn: mood === 'walk-left' ? -1 : mood === 'walk-right' ? 1 : 0, step: beat % 2 ? -1 : 1, bob: beat % 2 ? 0 : -1 }
    case 'walk-up': return { back: true, step: beat % 2 ? -1 : 1, bob: beat % 2 ? 0 : -1 }
    default: return { mouth: 0, eyes: blink ? 'closed' : 'open', bob: slow }
  }
}
