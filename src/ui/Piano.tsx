import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react'
import { displayPc, fromMidi, isBlack, mod } from '../core/theory.ts'
import { down, kbd, keyHint, lift, press, shiftOctave } from '../audio/input.ts'
import { engine } from '../audio/engine.ts'
import { useApp, useKeys } from './app.tsx'

export interface KeyMark { tone: 'rh' | 'lh' | 'good' | 'bad' | 'hint'; finger?: number }
export interface Geometry { x: (m: number) => number; w: (m: number) => number; width: number }
const whiteIndex = (m: number) => Math.floor(m / 12) * 7 + [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][mod(m, 12)]!
export function geometry(lo: number, hi: number, ww: number): Geometry {
  const a = whiteIndex(lo), bw = Math.round(ww * 0.6)
  return { w: (m) => (isBlack(m) ? bw : ww), x: (m) => (whiteIndex(m) - a) * ww + (isBlack(m) ? ww - bw / 2 : 0), width: (whiteIndex(hi) - a + 1) * ww }
}
const TONE: Record<KeyMark['tone'], string> = { rh: 'var(--rh)', lh: 'var(--lh)', good: 'var(--accent)', bad: 'var(--bad)', hint: 'var(--gold)' }
interface Props { lo?: number; hi?: number; marks?: Map<number, KeyMark>; labels?: 'all' | 'c' | 'none'; height?: number; controls?: boolean; center?: number; above?: (g: Geometry) => React.ReactNode; onKey?: (m: number) => void; silent?: boolean }
export function Piano({ lo, hi, marks, labels, height = 150, controls = true, center, above, onKey, silent }: Props) {
  useKeys()
  const { settings, t } = useApp()
  const a = lo ?? settings.lo, b = hi ?? settings.hi, L = isBlack(a) ? a - 1 : a, H = isBlack(b) ? b + 1 : b
  const lab = labels ?? settings.labels, scroller = useRef<HTMLDivElement>(null), [vw, setVw] = useState(800), [zoom, setZoom] = useState(1)
  useEffect(() => { const ro = new ResizeObserver(([e]) => setVw(e!.contentRect.width)); ro.observe(scroller.current!); return () => ro.disconnect() }, [])
  const whites = whiteIndex(H) - whiteIndex(L) + 1, fit = vw / whites, ww = Math.max(fit, (vw < 600 ? 38 : 30) * zoom), g = useMemo(() => geometry(L, H, ww), [L, H, ww])
  const mid = center ?? 60
  useEffect(() => { const s = scroller.current!; if (g.width > s.clientWidth) s.scrollTo({ left: g.x(Math.max(L, Math.min(H, mid))) - s.clientWidth / 2 + ww / 2 }) }, [g, mid, L, H, ww])
  // each pointer owns one key, which gives multi-touch and glissando
  const held = useRef(new Map<number, number>())
  const at = (e: React.PointerEvent) => { const k = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-midi]'); return k ? { m: Number(k.dataset.midi), r: k.getBoundingClientRect() } : null }
  const go = (e: React.PointerEvent, hit: { m: number; r: DOMRect }) => { held.current.set(e.pointerId, hit.m); const v = e.pointerType === 'mouse' ? 78 : 50 + Math.min(50, ((e.clientY - hit.r.top) / hit.r.height) * 55); press(hit.m, v, 'touch', { sound: !silent }); onKey?.(hit.m) }
  const up = (e: React.PointerEvent) => { const m = held.current.get(e.pointerId); if (m !== undefined) { held.current.delete(e.pointerId); lift(m, 'touch') } }
  const keys = Array.from({ length: H - L + 1 }, (_, i) => L + i)
  const scroll = (d: number) => scroller.current!.scrollBy({ left: d * ww * 7, behavior: 'smooth' })
  return (
    <div className="w-full select-none">
      {controls && (
        <div className="mb-2 flex items-center justify-between gap-2 text-sm text-mute">
          <div className="flex gap-1.5">
            <button className="btn-icon size-9" onClick={() => scroll(-1)} disabled={g.width <= vw + 1} aria-label={t('Cuộn sang trái', 'Scroll left')}><ChevronLeft size={18} /></button>
            <button className="btn-icon size-9" onClick={() => scroll(1)} disabled={g.width <= vw + 1} aria-label={t('Cuộn sang phải', 'Scroll right')}><ChevronRight size={18} /></button>
            <button className="btn-icon size-9" onClick={() => setZoom((z) => Math.max(0.7, z - 0.25))} aria-label={t('Thu nhỏ', 'Zoom out')}><ZoomOut size={18} /></button>
            <button className="btn-icon size-9" onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))} aria-label={t('Phóng to', 'Zoom in')}><ZoomIn size={18} /></button>
          </div>
          <div className="hidden items-center gap-2 md:flex">{t('Bàn phím máy tính: A–; từ', 'Computer keys: A–; from')} {displayPc(fromMidi(kbd.base))}{Math.floor(kbd.base / 12) - 1}<button className="btn-icon size-9" onClick={() => shiftOctave(-1)} aria-label={t('Hạ một quãng tám', 'Octave down')}>Z</button><button className="btn-icon size-9" onClick={() => shiftOctave(1)} aria-label={t('Lên một quãng tám', 'Octave up')}>X</button></div>
          <button className={`btn-line min-h-9 px-3 text-sm ${engine.pedal ? 'border-accent text-accent' : ''}`} aria-pressed={engine.pedal} onClick={() => engine.setPedal(!engine.pedal)}>Pedal</button>
        </div>
      )}
      <div ref={scroller} className="overflow-x-auto overflow-y-hidden rounded-b-lg" style={{ scrollbarWidth: 'thin' }}>
        <div style={{ width: g.width }}>
          {above?.(g)}
          <div className="relative border-t-4 border-accent" style={{ height }} role="group" aria-label={t('Đàn piano ảo', 'Virtual piano')}
            onPointerDown={(e) => { const h = at(e); if (h) { e.preventDefault(); void engine.start(); (e.target as Element).releasePointerCapture?.(e.pointerId); go(e, h) } }}
            onPointerMove={(e) => { if (!held.current.has(e.pointerId)) return; const h = at(e); if (h?.m === held.current.get(e.pointerId)) return; up(e); if (h) go(e, h) }}
            onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()}>
            {keys.map((m) => {
              const bl = isBlack(m), p = fromMidi(m), mk = marks?.get(m), name = displayPc(p, settings.naming), c = mod(m, 12) === 0, show = lab === 'all' ? !bl : lab === 'c' ? c : false, hint = keyHint(m)
              return (
                <div key={m} data-midi={m} role="button" tabIndex={-1} aria-label={`${displayPc(p, settings.naming)} ${p.octave}`} aria-pressed={down.has(m)} className={`key ${bl ? 'key-b' : 'key-w'} ${down.has(m) ? 'down' : ''}`}
                  style={{ left: g.x(m), width: g.w(m), height: bl ? height * 0.62 : height, ...(mk ? { background: bl ? TONE[mk.tone] : `linear-gradient(to bottom, var(--key-white) 35%, ${TONE[mk.tone]} 36%)`, color: '#fff' } : {}) }}>
                  {mk?.finger && <span className="mb-1 grid size-5 place-items-center rounded-full bg-black/55 text-xs font-semibold text-white">{mk.finger}</span>}
                  {mk?.tone === 'bad' && <span className="text-sm font-bold" aria-hidden>×</span>}
                  {hint && ww >= 26 && <span className="hidden text-[10px] opacity-55 [@media(hover:hover)]:block">{hint}</span>}
                  {show && <span className={`pb-1.5 ${ww < 30 ? 'text-[9px]' : 'text-[11px]'} font-medium`}>{name}{c ? p.octave : ''}</span>}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
