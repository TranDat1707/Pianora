/** The practice room: one score, several modes, one scoring engine. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Play, Square, Volume2, Maximize2, RotateCcw } from 'lucide-react'
import { engine } from '../audio/engine.ts'
import { down, kbd, micStatus, onNote } from '../audio/input.ts'
import { beatLength, parseScore, stepsOf, type Hand, type ScoreDef } from '../core/score.ts'
import { analyzeTimed, analyzeWait, MIC_CERTAIN, timingTolerance, timingWindow, type PerfEvent, type Report } from '../core/scoring.ts'
import { saveSettings } from '../db/learn.ts'
import { Falling } from './Falling.tsx'
import { InputBar } from './InputBar.tsx'
import { Piano, type KeyMark } from './Piano.tsx'
import { ReportView } from './Report.tsx'
import { Sheet, type Mark, type SheetHandle } from './Sheet.tsx'
import { markActive, useApp, useEngine } from './app.tsx'
import { Segmented } from './kit.tsx'

export type Mode = 'guided' | 'wait' | 'rhythm' | 'perform' | 'tempo' | 'memory'
export const MODES: Record<Mode, { vi: string; en: string; hintVi: string; hintEn: string; assist: number }> = {
  guided: { vi: 'Hướng dẫn', en: 'Guided', hintVi: 'Phím cần nhấn sáng lên. Bài đứng yên chờ bạn.', hintEn: 'The next keys light up. The music waits for you.', assist: 1 },
  wait: { vi: 'Chờ nốt', en: 'Wait', hintVi: 'Bài chờ đến khi bạn nhấn đúng nốt, không gợi ý phím.', hintEn: 'The music waits for the right notes, without key hints.', assist: 0.5 },
  rhythm: { vi: 'Giữ nhịp', en: 'In time', hintVi: 'Nhạc chạy liên tục theo máy đếm nhịp. Sai thì cứ chơi tiếp.', hintEn: 'The beat keeps going. If you slip, keep playing.', assist: 0.25 },
  tempo: { vi: 'Tăng tốc dần', en: 'Tempo builder', hintVi: 'Lặp lại; đạt 85 điểm thì nhanh thêm 5 BPM, dưới 65 thì chậm lại.', hintEn: 'Repeats; 85 points adds 5 BPM, under 65 slows down.', assist: 0.25 },
  memory: { vi: 'Nhớ bài', en: 'Memory', hintVi: 'Nốt nhạc bị che dần. Chơi theo trí nhớ, đúng nhịp.', hintEn: 'Notes disappear step by step. Play from memory, in time.', assist: 0 },
  perform: { vi: 'Biểu diễn', en: 'Performance', hintVi: 'Chỉ đếm trước một ô. Không gợi ý, chơi trọn bài một lần.', hintEn: 'Count-in only. No help, one full take.', assist: 0 },
}
export interface PracticeResult { report: Report; mode: Mode; assist: number; tempo: number; hands: Hand | 'B'; range: [number, number]; full: boolean }
interface Props { def: ScoreDef; initial?: Mode; modes?: Mode[]; sections?: { name: string; from: number; to: number }[]; onResult?: (r: PracticeResult) => void; once?: boolean; initialTempo?: number; compact?: boolean }
interface Run { demo: boolean; t0: number; spq: number; start: number; end: number; tempo: number; events: PerfEvent[]; hit: Set<string>; beat: number; note: number; clicks: boolean }

export function Practice({ def, initial = 'guided', modes = ['guided', 'wait', 'rhythm', 'tempo', 'memory', 'perform'], sections, onResult, once, initialTempo, compact }: Props) {
  useEngine()
  const { t, settings, en } = useApp()
  const score = useMemo(() => parseScore(def), [def])
  const [mode, setMode] = useState<Mode>(initial), [tempo, setTempo] = useState(initialTempo ?? score.tempo), [hands, setHands] = useState<Hand | 'B'>('B'), [range, setRange] = useState<[number, number]>([0, score.measures - 1])
  const [picking, setPicking] = useState<number | null>(null), [loop, setLoop] = useState(false), [other, setOther] = useState(true), [cover, setCover] = useState(40)
  const [state, setState] = useState<'idle' | 'run' | 'demo' | 'wait'>('idle'), [count, setCount] = useState(0), [marks, setMarks] = useState<Map<string, Mark>>(new Map()), [bad, setBad] = useState<number | null>(null)
  const [step, setStep] = useState(0), [result, setResult] = useState<PracticeResult | null>(null), [passes, setPasses] = useState<{ tempo: number; score: number }[]>([])
  const sheet = useRef<SheetHandle>(null), root = useRef<HTMLDivElement>(null), run = useRef<Run | null>(null), timers = useRef<{ i: ReturnType<typeof setInterval> | 0; raf: number }>({ i: 0, raf: 0 }), posQ = useRef(0), badTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const errors = useRef(new Map<number, number[]>()), pressed = useRef(new Set<number>()), stepRef = useRef(0)
  useEffect(() => { if (def) { setRange([0, score.measures - 1]); setTempo(initialTempo ?? score.tempo); setResult(null); setMarks(new Map()); setPasses([]) } }, [def, score, initialTempo])
  const inRange = useCallback((n: { measure: number }) => n.measure >= range[0] && n.measure <= range[1], [range])
  const expected = useMemo(() => score.notes.filter((n) => inRange(n) && (hands === 'B' || n.hand === hands)), [score, inRange, hands])
  const others = useMemo(() => (hands === 'B' ? [] : score.notes.filter((n) => inRange(n) && n.hand !== hands)), [score, inRange, hands])
  const steps = useMemo(() => stepsOf(expected), [expected])
  const isWait = mode === 'guided' || mode === 'wait', repeats = loop || mode === 'tempo'
  const lo = Math.min(...score.notes.map((n) => n.midi)), hi = Math.max(...score.notes.map((n) => n.midi))
  const [kLo, kHi] = useMemo(() => { let a = Math.floor(lo / 12) * 12, b = Math.floor(hi / 12) * 12 + 12; while (b - a < 24) { if (a > 48) a -= 12; else b += 12 } return [Math.max(21, a), Math.min(108, b)] }, [lo, hi])
  useEffect(() => { kbd.base = Math.max(24, Math.min(84, Math.floor((steps[0]?.notes[0]?.midi ?? lo) / 12) * 12)) }, [steps, lo])

  const halt = useCallback(() => { if (timers.current.i) clearInterval(timers.current.i); timers.current.i = 0; cancelAnimationFrame(timers.current.raf); run.current = null; engine.stopAll() }, [])
  useEffect(() => halt, [halt])
  const stop = useCallback(() => { halt(); setState('idle'); sheet.current?.seek(null) }, [halt])
  useEffect(() => { const f = () => { if (document.hidden && run.current) stop() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [stop])

  const cfg = useRef({ mode, hands, range, other, cover, expected, others, repeats, steps })
  cfg.current = { mode, hands, range, other, cover, expected, others, repeats, steps }
  const deliver = useCallback((report: Report, usedTempo: number) => {
    const c = cfg.current, res: PracticeResult = { report, mode: c.mode, assist: Math.min(1, MODES[c.mode].assist + (settings.view === 'falling' && c.mode !== 'perform' && c.mode !== 'memory' ? 0.25 : 0)), tempo: usedTempo, hands: c.hands, range: c.range, full: c.hands === 'B' && c.range[0] === 0 && c.range[1] === score.measures - 1 }
    setResult(res); setState('idle'); onResult?.(res)
  }, [onResult, score.measures, settings.view])

  const last = useRef<{ report: Report; tempo: number } | null>(null)
  const begin = useCallback(async (demo: boolean, bpm: number) => {
    halt(); await engine.start(); markActive()
    const c = cfg.current, beat = beatLength(score.time), spq = 60 / bpm, per = score.measureLen / beat, cnt = demo ? 0 : per <= 2 ? per * 2 : per
    const r: Run = { demo, t0: engine.now + 0.25 + cnt * beat * spq, spq, start: c.range[0] * score.measureLen, end: (c.range[1] + 1) * score.measureLen, tempo: bpm, events: [], hit: new Set(), beat: -cnt, note: 0, clicks: !demo && c.mode !== 'perform' && settings.metronome }
    run.current = r; setState(demo ? 'demo' : 'run'); setResult(null)
    if (demo) setMarks(new Map())
    else if (c.mode === 'memory') { const m = new Map<string, Mark>(); c.expected.forEach((n, i) => { if ((i * 37) % 100 < c.cover) m.set(n.id, 'hide') }); setMarks(m) } else setMarks(new Map())
    const micOn = micStatus.state === 'on'
    const sound = (demo ? [...c.expected, ...c.others] : c.other && !micOn ? c.others : []).sort((a, b) => a.start - b.start)
    const beats = Math.round((r.end - r.start) / beat)
    timers.current.i = setInterval(() => {
      const now = engine.now, until = now + 0.15
      if (!demo) markActive()
      while (r.beat < beats && r.t0 + r.beat * beat * spq < until) { if (r.beat < 0 || r.clicks) engine.tick(r.t0 + r.beat * beat * spq, ((r.beat % per) + per) % per === 0 ? 2 : 1); r.beat++ }
      while (r.note < sound.length && r.t0 + (sound[r.note]!.start - r.start) * spq < until) { const n = sound[r.note++]!; engine.play(n.midi, r.t0 + (n.start - r.start) * spq, n.dur * spq * (n.staccato ? 0.45 : 0.96), demo ? 76 : 54) }
      if (now > r.t0 + (r.end - r.start) * spq + (demo ? 0.3 : 0.45)) {
        if (timers.current.i) clearInterval(timers.current.i); timers.current.i = 0; cancelAnimationFrame(timers.current.raf); run.current = null; sheet.current?.seek(null); posQ.current = r.start
        if (demo) { setState('idle'); return }
        const report = analyzeTimed(score, cfg.current.expected, r.events, bpm, r.start)
        if (cfg.current.repeats) {
          last.current = { report, tempo: bpm }; setPasses((p) => [...p, { tempo: bpm, score: report.overall }].slice(-12))
          const nx = cfg.current.mode === 'tempo' ? (report.overall >= 85 ? bpm + 5 : report.overall < 65 ? Math.max(40, bpm - 5) : bpm) : bpm
          setTempo(nx); void begin(false, nx)
        } else deliver(report, bpm)
      }
    }, 25)
    const frame = () => {
      const q = (engine.now - engine.outputLatency - r.t0) / spq; posQ.current = r.start + q; sheet.current?.seek(Math.max(r.start, Math.min(r.end - 0.001, r.start + q)))
      const left = q < 0 ? Math.ceil(-q / beat - 1e-3) : 0; setCount((x) => (x === left ? x : left))
      timers.current.raf = requestAnimationFrame(frame)
    }
    frame()
  }, [deliver, halt, score, settings.metronome])

  const toStep = useCallback((i: number) => { stepRef.current = i; setStep(i); pressed.current.clear(); const s = cfg.current.steps[i]; if (s) { posQ.current = s.start; sheet.current?.seek(s.start) } }, [])
  const startWait = useCallback(async () => { halt(); await engine.start(); setResult(null); setMarks(new Map()); errors.current = new Map(); setState('wait'); toStep(0) }, [halt, toStep])
  const finishWait = useCallback((done: number) => { sheet.current?.seek(null); deliver(analyzeWait(score, cfg.current.expected, errors.current, done), 0) }, [deliver, score])
  const flash = (m: number) => { setBad(m); clearTimeout(badTimer.current); badTimer.current = setTimeout(() => setBad(null), 450) }

  useEffect(() => onNote((e) => {
    const r = run.current, c = cfg.current
    if (r && !r.demo) {
      const at = e.at - r.t0
      if (e.type === 'off') { const x = r.events.findLast((v) => v.midi === e.midi && v.dur === undefined); if (x) x.dur = at - x.t; return }
      if (at < -0.45) return
      r.events.push({ midi: e.midi, t: at, vel: e.vel, source: e.source, confidence: e.confidence })
      const win = timingWindow(r.spq), n = c.expected.filter((x) => x.midi === e.midi && !r.hit.has(x.id)).map((x) => ({ x, d: Math.abs(at - (x.start - r.start) * r.spq) })).sort((a, b) => a.d - b.d)[0]
      if (n && n.d <= win) { r.hit.add(n.x.id); setMarks((m) => new Map(m).set(n.x.id, n.d <= timingTolerance(r.spq) ? 'good' : 'off')) } else if (e.source !== 'mic' || e.confidence >= MIC_CERTAIN) flash(e.midi)
      return
    }
    if (state !== 'wait' || e.type === 'off') return
    const i = stepRef.current, s = c.steps[i]; if (!s) return
    const need = s.notes.map((n) => n.midi), mic = e.source === 'mic'
    if (!need.includes(e.midi)) {
      // the microphone may report an overtone or the previous string still ringing
      if (mic && (e.confidence < MIC_CERTAIN || need.some((m) => (m - e.midi) % 12 === 0) || c.steps[i - 1]?.notes.some((n) => n.midi === e.midi))) return
      errors.current.set(i, [...(errors.current.get(i) ?? []), e.midi]); flash(e.midi); return
    }
    pressed.current.add(e.midi)
    const ok = mic || need.every((m) => (e.source === 'midi' ? down.has(m) : pressed.current.has(m)))
    setMarks((m) => { const k = new Map(m); s.notes.forEach((n) => { if (ok || pressed.current.has(n.midi)) k.set(n.id, errors.current.get(i)?.length ? 'off' : 'good') }); return k })
    if (!ok) return
    if (i + 1 >= c.steps.length) finishWait(c.steps.length); else toStep(i + 1)
  }), [state, toStep, finishWait])

  const go = () => { last.current = null; setPasses([]); void (isWait ? startWait() : begin(false, tempo)) }
  const end = () => { if (state === 'wait') { if (stepRef.current > 0) finishWait(stepRef.current); else stop() } else if (repeats && last.current) { const l = last.current; stop(); deliver(l.report, l.tempo) } else stop() }
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code !== 'Space' && e.code !== 'Escape') return; if ((e.target as HTMLElement).closest('button,a,input,textarea,select,dialog,summary')) return; if (e.code === 'Space') { e.preventDefault(); if (state === 'idle') go(); else end() } else if (state !== 'idle') stop() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) })
  const pick = (m: number) => { if (state !== 'idle') return; if (picking === null) { setPicking(m); setRange([m, m]) } else { setRange([Math.min(picking, m), Math.max(picking, m)]); setPicking(null); setLoop(true) } setResult(null) }

  const keyMarks = useMemo(() => {
    const m = new Map<number, KeyMark>()
    if (state === 'wait' && mode === 'guided') for (const n of steps[step]?.notes ?? []) m.set(n.midi, { tone: n.hand === 'R' ? 'rh' : 'lh', ...(settings.fingers && n.finger ? { finger: n.finger } : {}) })
    if (bad !== null) m.set(bad, { tone: 'bad' })
    return m
  }, [state, mode, steps, step, bad, settings.fingers])
  const pos = useCallback(() => posQ.current, [])
  const busy = state !== 'idle', fallOk = mode !== 'perform' && mode !== 'memory', view = fallOk ? settings.view : 'sheet'
  const allNotes = useMemo(() => [...expected, ...others], [expected, others]), full = range[0] === 0 && range[1] === score.measures - 1
  const M = MODES[mode]
  return (
    <div ref={root} className="bg-bg">
      {modes.length > 1 && !busy && <div className="mb-3"><Segmented label={t('Chế độ luyện', 'Practice mode')} value={mode} onChange={(m) => { setMode(m); setResult(null); setMarks(new Map()) }} options={modes.map((m) => [m, en ? MODES[m].en : MODES[m].vi])} /><p className="mt-1.5 text-sm text-mute">{en ? M.hintEn : M.hintVi}</p></div>}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-y border-line bg-bg/95 py-2">
        {busy ? <button className="btn-main" onClick={end}><Square size={16} fill="currentColor" />{t('Dừng', 'Stop')}</button> : <button className="btn-main" onClick={go}><Play size={16} fill="currentColor" />{t('Bắt đầu chơi', 'Start playing')}</button>}
        <button className="btn-line" disabled={state === 'run' || state === 'wait'} onClick={() => (state === 'demo' ? stop() : void begin(true, tempo))}><Volume2 size={17} />{state === 'demo' ? t('Dừng nghe', 'Stop') : t('Nghe mẫu', 'Listen')}</button>
        <label className="flex min-h-11 items-center gap-2 text-sm"><span className="tabular-nums">{tempo} BPM</span><input type="range" min={30} max={Math.max(140, score.tempo + 30)} step={1} value={tempo} disabled={busy} onChange={(e) => setTempo(+e.target.value)} className="w-24 sm:w-32" aria-label={t('Tốc độ', 'Tempo')} /></label>
        <button className="btn-icon ml-auto" aria-label={t('Toàn màn hình', 'Full screen')} onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.().catch(() => {}) }}><Maximize2 size={17} /></button>
      </div>
      <div className="my-2 flex min-h-7 flex-wrap items-center gap-x-4 gap-y-1" aria-live="polite">
        {state === 'run' && count > 0 ? <p className="text-lg font-semibold">{t('Chuẩn bị', 'Get ready')}: {count}</p> : state === 'wait' ? <p className="text-sm text-mute">{t('Bước', 'Step')} {step + 1}/{steps.length}</p> : passes.length > 0 ? <p className="text-sm text-mute">{t('Các lượt', 'Passes')}: {passes.map((p) => `${p.tempo} BPM → ${p.score}`).join(' · ')}</p> : <InputBar />}
      </div>
      {!compact && !busy && <details className="mb-3 text-sm"><summary className="min-h-9 cursor-pointer text-accent">{t('Tùy chọn: tay, đoạn lặp, hiển thị', 'Options: hands, loop, view')}{!full ? ` · ${t('ô', 'm.')} ${range[0] + 1}–${range[1] + 1}` : ''}</summary>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {score.hands.length === 2 && <Segmented label={t('Tay', 'Hands')} value={hands} onChange={(h) => { setHands(h); setResult(null) }} options={[['R', t('Tay phải', 'Right')], ['L', t('Tay trái', 'Left')], ['B', t('Hai tay', 'Both')]]} />}
          {hands !== 'B' && <label className="flex items-center gap-2"><input type="checkbox" checked={other} onChange={(e) => setOther(e.target.checked)} />{t('Máy chơi tay còn lại', 'App plays the other hand')}</label>}
          {fallOk && <Segmented label={t('Hiển thị', 'View')} value={settings.view} onChange={(view) => void saveSettings({ view })} options={[['sheet', t('Bản nhạc', 'Sheet')], ['falling', t('Nốt rơi', 'Falling')], ['both', t('Cả hai', 'Both')]]} />}
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.fingers} onChange={(e) => void saveSettings({ fingers: e.target.checked })} />{t('Số ngón', 'Fingers')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.metronome} onChange={(e) => void saveSettings({ metronome: e.target.checked })} />{t('Đếm nhịp', 'Metronome')}</label>
          {!isWait && mode !== 'tempo' && <label className="flex items-center gap-2"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />{t('Lặp liên tục', 'Loop')}</label>}
          {mode === 'memory' && <label className="flex items-center gap-2">{t('Che', 'Hide')} {cover}%<input type="range" min={20} max={100} step={20} value={cover} onChange={(e) => setCover(+e.target.value)} /></label>}
        </div>
        {score.measures > 1 && <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-mute">{t('Đoạn:', 'Section:')}</span><button className={`btn-line min-h-9 px-3 text-sm ${full ? 'border-accent text-accent' : ''}`} onClick={() => { setRange([0, score.measures - 1]); setPicking(null); setLoop(false); setResult(null) }}>{t('Cả bài', 'Whole piece')}</button>{sections?.map((s) => <button key={s.name} className={`btn-line min-h-9 px-3 text-sm ${range[0] === s.from - 1 && range[1] === s.to - 1 ? 'border-accent text-accent' : ''}`} onClick={() => { setRange([s.from - 1, s.to - 1]); setResult(null) }}>{s.name}</button>)}<span className="text-mute">{picking === null ? t('hoặc chạm ô đầu rồi ô cuối trên bản nhạc', 'or tap the first and last measure') : t('Chạm ô cuối', 'Tap the last measure')}</span></div>}
      </details>}
      {micStatus.state === 'on' && !isWait && <p className="mb-2 text-sm text-mute">{t('Micro đang bật: hãy đeo tai nghe để tiếng đếm nhịp không lọt vào micro.', 'Microphone is on: use headphones so the click is not picked up.')}</p>}
      {view !== 'falling' && <div data-scroll className={`rounded-lg bg-panel px-2 ${busy ? 'max-h-[42dvh] overflow-y-auto' : ''}`} style={{ position: 'relative' }}><Sheet ref={sheet} score={score} marks={marks} fingers={settings.fingers && mode !== 'perform'} label={`${t('Bản nhạc', 'Score')}: ${def.title}`} {...(!compact && !busy && score.measures > 1 ? { onMeasure: pick } : {})} {...(full ? {} : { selected: range })} /></div>}
      <div className="mt-3"><Piano lo={kLo} hi={kHi} marks={keyMarks} center={(lo + hi) / 2} height={130} controls={!busy} {...(view !== 'sheet' ? { above: (g) => <Falling score={score} notes={allNotes} geo={g} pos={pos} height={view === 'falling' ? 260 : 150} fingers={settings.fingers} /> } : {})} /></div>
      {result && <div className="enter mt-5 border-t border-line pt-5"><ReportView report={result.report} def={def} />
        {!once && <div className="mt-4 flex flex-wrap gap-2"><button className="btn-line" onClick={go}><RotateCcw size={16} />{t('Chơi lại', 'Play again')}</button>{(() => { const i = modes.indexOf(result.mode), nx = modes.slice(i + 1).find((m) => m !== 'tempo'); return result.report.overall >= 85 && nx ? <button className="btn-line" onClick={() => { setMode(nx); setResult(null); setMarks(new Map()) }}>{t('Bớt trợ giúp: sang chế độ', 'Less help: switch to')} {en ? MODES[nx].en : MODES[nx].vi}</button> : null })()}</div>}</div>}
    </div>
  )
}
