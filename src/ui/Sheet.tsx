import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Accidental, Articulation, Beam, Dot, Formatter, Fraction, FretHandFinger, Renderer, Stave, StaveConnector, StaveNote, StaveTie, Tuplet, Voice } from 'vexflow/bravura'
import { accidentals, beatLength, type Score, type VoiceItem } from '../core/score.ts'
import { keySignature, parsePitch } from '../core/theory.ts'

export type Mark = 'rh' | 'lh' | 'good' | 'bad' | 'off' | 'hide'
export interface SheetHandle { /** Move the playhead to a position in quarter notes; null hides it. */ seek(q: number | null): void }
interface Props { score: Score; marks?: Map<string, Mark>; fingers?: boolean; label: string; from?: number; to?: number; onMeasure?: (m: number) => void; selected?: [number, number]; maxScale?: number }
const VF_KEY = (n: string) => { const p = parsePitch(n); return `${p.letter.toLowerCase()}/${p.octave}` }
const REST = { R: 'b/4', L: 'd/3' } as const
interface Anchor { q: number; x: number; y: number; h: number }

export const Sheet = forwardRef<SheetHandle, Props>(function Sheet({ score, marks, fingers = true, label, from = 0, to, onMeasure, selected, maxScale = 1 }, ref) {
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), els = useRef(new Map<string, Element[]>()), anchors = useRef<Anchor[]>([])
  const [w, setW] = useState(0), [ready, setReady] = useState(false), [rects, setRects] = useState<{ m: number; x: number; y: number; w: number; h: number }[]>([])
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width))); ro.observe(box.current!.parentElement!); return () => ro.disconnect() }, [])
  useEffect(() => { let ok = true; void Promise.all([document.fonts.load('30px Bravura'), document.fonts.load('12px Academico')]).finally(() => { if (ok) setReady(true) }); return () => { ok = false } }, [])
  const last = to ?? score.measures - 1
  useEffect(() => {
    const el = box.current!
    if (!w || !ready) return
    el.replaceChildren(); els.current.clear(); anchors.current = []
    const scale = Math.min(maxScale, w < 480 ? 0.82 : 1), W = w / scale, grand = score.hands.length === 2
    const nmin = (m: number) => Math.max(...score.hands.map((h) => (score.voices[h][m] ?? []).reduce((a, it) => a + (it.dur < 0.5 ? 24 : it.dur < 1 ? 28 : 38) + (it.names.length > 1 ? 4 : 0), 0)), 62) + 22
    const headW = 46 + Math.abs(keySignature(score.key)) * 11
    // break into systems
    const lines: number[][] = []
    let cur: number[] = [], used = 0
    for (let m = from; m <= last; m++) { const need = nmin(m) + (cur.length ? 0 : headW + (lines.length ? 0 : 26)); if (cur.length && used + need > W - 24) { lines.push(cur); cur = []; used = 0 } used += cur.length ? need : nmin(m) + headW + (lines.length ? 0 : 26); cur.push(m) }
    if (cur.length) lines.push(cur)
    const ys = score.notes.map((n) => n.midi), lowL = Math.min(...ys), top = score.chords.length ? 34 : 14
    const sysH = (grand ? 232 : 118) + top + (Math.max(...ys) > 84 ? 24 : 0) + (lowL < 40 || (!grand && lowL < 60 && score.hands[0] === 'R') ? 18 : 0), H = lines.length * sysH + 10
    const r = new Renderer(el, Renderer.Backends.SVG); r.resize(w, H * scale)
    const ctx = r.getContext(); ctx.scale(scale, scale); ctx.setFillStyle('var(--ink)'); ctx.setStrokeStyle('var(--ink)')
    const svg = el.querySelector('svg')!; svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); svg.style.color = 'var(--ink)'
    const made: { id: string; note: StaveNote; i: number }[] = [], rs: typeof rects = []
    const tieFrom = new Map<string, { note: StaveNote; i: number; line: number }>()
    lines.forEach((ms, li) => {
      const y = li * sysH + top + (Math.max(...ys) > 84 ? 16 : 0), extra = headW + (li ? 0 : 26), sum = ms.reduce((a, m) => a + nmin(m), 0), room = W - 24 - extra
      const stretch = li === lines.length - 1 && sum < room * 0.6 ? Math.min(room / sum, 1.5) : room / sum
      let x = grand ? 18 : 6
      ms.forEach((m, mi) => {
        const mw = nmin(m) * stretch + (mi ? 0 : extra)
        const staves = score.hands.map((h, hi) => {
          const s = new Stave(x, y + hi * 104, mw)
          if (!mi) { s.addClef(h === 'R' ? 'treble' : 'bass'); if (score.key !== 'C' && score.key !== 'Am') s.addKeySignature(score.key); if (!li) s.addTimeSignature(score.time.join('/')) }
          return s
        })
        const startX = Math.max(...staves.map((s) => s.getNoteStartX())); staves.forEach((s) => s.setNoteStartX(startX).setContext(ctx).draw())
        if (grand) { const [a, b] = staves as [Stave, Stave]; if (!mi) { new StaveConnector(a, b).setType('brace').setContext(ctx).draw(); new StaveConnector(a, b).setType('singleLeft').setContext(ctx).draw() } new StaveConnector(a, b).setType(m === score.measures - 1 ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw() }
        const all: { voice: Voice; stave: Stave; notes: StaveNote[]; items: VoiceItem[]; beams: Beam[]; tuplets: Tuplet[] }[] = score.hands.map((h, hi) => {
          const items = score.voices[h][m] ?? [], acc = accidentals(items, score.key), clef = h === 'R' ? 'treble' : 'bass'
          const notes = items.map((it, k) => {
            const base = it.code.replace(/[.3]/g, ''), d = { w: 'w', h: 'h', q: 'q', e: '8', s: '16', t: '32' }[base]!
            const n = new StaveNote({ keys: it.rest ? [REST[h]] : it.names.map(VF_KEY), duration: d + (it.rest ? 'r' : ''), clef, autoStem: !it.rest, dots: it.code.includes('.') ? 1 : 0, ...(it.rest && it.dur === score.measureLen ? { alignCenter: true } : {}) })
            if (it.code.includes('.')) Dot.buildAndAttach([n], { all: true })
            it.names.forEach((_, i) => {
              if (acc[k]![i]) n.addModifier(new Accidental(acc[k]![i]!), i)
              if (fingers && it.fingers[i]) n.addModifier(new FretHandFinger(String(it.fingers[i])).setPosition(it.names.length > 1 ? 1 : h === 'R' ? 3 : 4), i)
              made.push({ id: it.ids[i]!, note: n, i })
            })
            if (it.staccato) n.addModifier(new Articulation('a.').setPosition(3), 0)
            return n
          })
          const voice = new Voice({ numBeats: score.time[0], beatValue: score.time[1] }).setMode(2); voice.addTickables(notes)
          // a triplet group ends when its notes fill a beat, so long-short swing pairs are bracketed in twos
          const tuplets: Tuplet[] = []; let run: StaveNote[] = [], sum3 = 0
          items.forEach((it, k) => {
            if (!it.code.endsWith('3')) { run = []; sum3 = 0; return }
            run.push(notes[k]!); sum3 += it.dur
            if (Math.abs(sum3 - Math.round(sum3)) > 1e-3 && Math.abs(sum3 - 0.5) > 1e-3) return
            tuplets.push(new Tuplet(run, { numNotes: 3, notesOccupied: 2 })); run = []; sum3 = 0
          })
          const beams = Beam.generateBeams(notes.filter((_, k) => items[k]!.dur < 1 || true), { groups: [beatLength(score.time) === 1.5 ? new Fraction(3, 8) : new Fraction(1, 4)] })
          return { voice, stave: staves[hi]!, notes, items, beams, tuplets }
        })
        const f = new Formatter(); all.forEach((a) => f.joinVoices([a.voice]))
        f.format(all.map((a) => a.voice), Math.max(30, x + mw - startX - 14))
        all.forEach((a) => {
          a.voice.draw(ctx, a.stave); a.beams.forEach((b) => b.setContext(ctx).draw()); a.tuplets.forEach((tp) => {
            // chord symbols sit above the staff, so a bracket goes below; beamed triplets only carry a number
            if (score.chords.length && tp.getNotes().some((n) => !n.hasBeam())) tp.setTupletLocation(-1)
            tp.setContext(ctx).draw()
          })
          a.items.forEach((it, k) => {
            const n = a.notes[k]!
            if (!(it.rest && it.dur === score.measureLen)) anchors.current.push({ q: it.start, x: (n.getAbsoluteX() + 6) * scale, y: y * scale, h: (grand ? 200 : 100) * scale })
            it.names.forEach((nm, i) => {
              const key = it.ids[i]! + nm, t = tieFrom.get(key)
              if (t) { new StaveTie(t.line === li ? { firstNote: t.note, lastNote: n, firstIndexes: [t.i], lastIndexes: [i] } : { firstNote: t.note, lastNote: null as never, firstIndexes: [t.i], lastIndexes: [t.i] }).setContext(ctx).draw(); tieFrom.delete(key) }
              if (it.tied) tieFrom.set(key, { note: n, i, line: li })
            })
          })
        })
        if (score.chords[m]) { ctx.save(); ctx.setFont('Be Vietnam Pro', 12, '600'); const cs = score.chords[m]!.split(/\s+/), q0 = m * score.measureLen, here = anchors.current.filter((a) => a.q >= q0 - 1e-6 && a.q < q0 + score.measureLen - 1e-6)
          cs.forEach((c, k) => { const q = q0 + (k * score.measureLen) / cs.length, at = k ? here.filter((a) => a.q >= q - 1e-6).sort((a, b) => a.q - b.q)[0] : undefined
            ctx.fillText(c.replace(/#/g, '♯').replace(/([A-G])b/g, '$1♭').replace(/b5/, '♭5'), at ? at.x / scale - 6 : startX + 8 + (k ? (k * (x + mw - startX)) / cs.length : 0), y + (Math.max(...ys) > 79 ? 2 : 14)) }); ctx.restore() }
        anchors.current.push({ q: m * score.measureLen + score.measureLen - 0.001, x: (x + mw - 4) * scale, y: y * scale, h: (grand ? 200 : 100) * scale })
        rs.push({ m, x: x * scale, y: y * scale, w: mw * scale, h: (grand ? 210 : 105) * scale })
        x += mw
      })
    })
    for (const { id, note, i } of made) { const g = note.getSVGElement()?.querySelectorAll('.vf-notehead')[i]; if (g) els.current.set(id, [...(els.current.get(id) ?? []), g]) }
    anchors.current.sort((a, b) => a.q - b.q); setRects(rs)
  }, [score, w, ready, fingers, label, from, last, maxScale])
  // colours are applied to existing elements so that live feedback does not redraw the score
  useEffect(() => { for (const [id, gs] of els.current) for (const g of gs) { g.classList.remove('nh-rh', 'nh-lh', 'nh-good', 'nh-bad', 'nh-off', 'nh-hide'); const m = marks?.get(id); if (m) g.classList.add(`nh-${m}`) } }, [marks, rects])
  useImperativeHandle(ref, () => ({
    seek(q) {
      const h = head.current!, a = anchors.current
      if (q === null || !a.length) { h.style.opacity = '0'; return }
      let i = a.findLastIndex((p) => p.q <= q + 1e-6); if (i < 0) i = 0
      const p = a[i]!, n = a.slice(i + 1).find((z) => z.q > p.q), k = n && n.y === p.y ? Math.min(1, (q - p.q) / (n.q - p.q)) : 0, x = p.x + (n && n.y === p.y ? (n.x - p.x) * k : 0)
      h.style.opacity = '0.9'; h.style.transform = `translate(${x}px, ${p.y}px)`; h.style.height = `${p.h}px`
      const sc = h.closest('[data-scroll]') as HTMLElement | null
      if (sc) { const top = p.y; if (top < sc.scrollTop - 4 || top + p.h > sc.scrollTop + sc.clientHeight) sc.scrollTo({ top: Math.max(0, top - 10), behavior: 'smooth' }) }
    },
  }), [])
  const sel = useMemo(() => rects.filter((r) => selected && r.m >= selected[0] && r.m <= selected[1]), [rects, selected])
  return (
    <div className="relative w-full">
      {sel.map((r) => <div key={r.m} className="absolute rounded bg-accent-soft" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />)}
      <div ref={box} className="sheet relative" />
      {onMeasure && rects.map((r) => <button key={r.m} onClick={() => onMeasure(r.m)} aria-label={`${r.m + 1}`} className="absolute rounded hover:bg-accent/10" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />)}
      <div ref={head} aria-hidden className="pointer-events-none absolute left-0 top-0 w-[3px] rounded bg-gold opacity-0" />
    </div>
  )
})
