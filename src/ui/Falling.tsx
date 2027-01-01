import { useEffect, useRef } from 'react'
import type { Score, ScoreNote } from '../core/score.ts'
import type { Geometry } from './Piano.tsx'
/** Falling notes, drawn on a canvas that shares its geometry with the keyboard below it. */
export function Falling({ score, notes, geo, pos, height, fingers }: { score: Score; notes: ScoreNote[]; geo: Geometry; pos: () => number; height: number; fingers: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, dpr = Math.min(2, devicePixelRatio || 1); c.width = geo.width * dpr; c.height = height * dpr
    const g = c.getContext('2d')!; let id = 0, last = NaN, theme = ''
    const col: Record<string, string> = {}
    const draw = () => {
      id = requestAnimationFrame(draw)
      const q = pos(), th = document.documentElement.className
      if (q === last && th === theme) return
      if (th !== theme) { const cs = getComputedStyle(document.documentElement); for (const k of ['rh', 'lh', 'line', 'sunk']) col[k] = cs.getPropertyValue(`--${k}`); theme = th }
      last = q
      const px = height / Math.max(4, score.measureLen * 1.5)
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = col.sunk!; g.fillRect(0, 0, geo.width, height)
      g.strokeStyle = col.line!; g.lineWidth = 1
      for (let m = 0; m <= score.measures; m++) { const y = height - (m * score.measureLen - q) * px; if (y > 0 && y < height) { g.beginPath(); g.moveTo(0, y); g.lineTo(geo.width, y); g.stroke() } }
      g.font = '600 12px "Be Vietnam Pro"'; g.textAlign = 'center'
      for (const n of notes) {
        const y1 = height - (n.start - q) * px, h = Math.max(6, n.dur * px - 3), y0 = y1 - h
        if (y1 < 0 || y0 > height) continue
        const x = geo.x(n.midi), w = geo.w(n.midi)
        g.fillStyle = n.hand === 'R' ? col.rh! : col.lh!; g.beginPath(); g.roundRect(x + 1.5, y0, w - 3, h, 4); g.fill()
        if (fingers && n.finger && h > 15) { g.fillStyle = '#fff'; g.fillText(String(n.finger), x + w / 2, y1 - 5) }
      }
    }
    draw(); return () => cancelAnimationFrame(id)
  }, [score, notes, geo, pos, height, fingers])
  return <canvas ref={ref} aria-hidden style={{ width: geo.width, height, display: 'block' }} />
}
