import { useEffect, useRef } from 'react'
import { CAST, SIZE, frame, pose } from './pixel-yapper.js'
type Mood = 'yap' | 'listen' | 'hyped' | 'sulk' | 'sleep'

export function PixelYapper({ name, mood, className = '', scale = 3, label }: { name: keyof typeof CAST; mood: Mood; className?: string; scale?: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    canvas.width = canvas.height = SIZE * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    let raf = 0, last = 0
    const offset = Math.random() * 3000
    const tick = (now: number) => {
      if (now - last > 40) {
        last = now
        const f = frame(CAST[name], pose(mood, now + offset, matchMedia('(prefers-reduced-motion: reduce)').matches))
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(f, 0, 0, canvas.width, canvas.height)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [name, mood, scale])
  return <canvas ref={ref} className={`block image-pixelated ${className}`} role="img" aria-label={label} />
}
