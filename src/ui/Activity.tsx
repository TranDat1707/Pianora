/** Runs any exercise kind and reports one honest score. Recording is done by the caller. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Play, RotateCcw, X, ArrowRight } from 'lucide-react'
import type { ChoiceExercise, Exercise, GenSpec, KeysExercise, RhythmExercise } from '../core/exercise.ts'
import { fitsRange } from '../core/exercise.ts'
import { generate } from '../core/generators.ts'
import { analyzeRhythm, MIC_CERTAIN, type Report } from '../core/scoring.ts'
import { beatLength, parseScore, type ScoreDef } from '../core/score.ts'
import { displayPc, fromMidi, mod } from '../core/theory.ts'
import { recordAttempt, type AttemptResult } from '../db/learn.ts'
import type { Attempt } from '../db/db.ts'
import { engine } from '../audio/engine.ts'
import { down, onNote } from '../audio/input.ts'
import { Piano, type KeyMark } from './Piano.tsx'
import { Practice, type Mode } from './Practice.tsx'
import { ReportView, reportMarks } from './Report.tsx'
import { Sheet, type SheetHandle } from './Sheet.tsx'
import { markActive, useApp } from './app.tsx'
import { competency } from '../core/competency.ts'
import { InputBar } from './InputBar.tsx'
import { ListenBtn } from './kit.tsx'
import { ACHIEVEMENTS } from '../db/learn.ts'

export interface Outcome { score: number; assist: number; report?: Report; mode?: string; tempo?: number; confusion?: [string, string]; def?: ScoreDef }
interface P<T> { ex: T; onDone: (o: Outcome) => void; test?: boolean | undefined }

function Choice({ ex, onDone }: P<ChoiceExercise>) {
  const { tl, t } = useApp(), [picked, setPicked] = useState<string | null>(null), score = useMemo(() => (ex.staff ? parseScore(ex.staff) : null), [ex])
  const heard = useRef(false)
  const listen = useCallback(() => { heard.current = true; void engine.cue(ex.cue!) }, [ex])
  useEffect(() => { if (ex.cue && engine.ctx?.state === 'running' && !heard.current) listen() }, [ex, listen])
  const choose = (id: string) => { if (picked) return; markActive(); setPicked(id); onDone({ score: id === ex.answer ? 100 : 0, assist: 0, ...(id === ex.answer ? {} : { confusion: [ex.answer, id] as [string, string] }) }) }
  useEffect(() => { const f = (e: KeyboardEvent) => { const o = ex.options[+e.key - 1]; if (o && !(e.target as HTMLElement).closest('input,textarea')) choose(o.id) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) })
  const marks = useMemo(() => new Map<number, KeyMark>((ex.keys ?? []).map((m) => [m, { tone: 'hint' }])), [ex])
  return (
    <div>
      <p className="mb-4 text-lg font-medium">{tl(ex.prompt)}</p>
      {ex.cue && <div className="mb-4"><ListenBtn onClick={listen}>{t('Nghe', 'Listen')}</ListenBtn></div>}
      {score && <div className="mb-4 max-w-md rounded-lg bg-panel px-2"><Sheet score={score} fingers={false} maxScale={1.25} label={t('Nốt trên khuông nhạc', 'Notes on the staff')} /></div>}
      {ex.keys && <div className="mb-4"><Piano lo={Math.max(21, Math.floor(Math.min(...ex.keys) / 12) * 12)} hi={Math.min(108, Math.floor(Math.max(...ex.keys) / 12) * 12 + 12)} marks={marks} labels="none" controls={false} height={110} /></div>}
      <div className="grid gap-2 sm:grid-cols-2">{ex.options.map((o, i) => {
        const right = picked && o.id === ex.answer, wrong = picked === o.id && o.id !== ex.answer
        return <button key={o.id} onClick={() => choose(o.id)} aria-disabled={!!picked} className={`btn-line justify-between text-left ${right ? 'border-accent bg-accent-soft' : wrong ? 'border-bad' : ''}`}><span><span className="mr-2 hidden text-mute md:inline">{i + 1}</span>{tl(o.label)}</span>{right ? <Check size={18} className="text-accent" /> : wrong ? <X size={18} className="text-bad" /> : null}</button>
      })}</div>
      {picked && <div className="enter mt-4 border-l-4 border-gold pl-3" role="status"><p className="font-medium">{picked === ex.answer ? t('Đúng', 'Correct') : t('Chưa đúng', 'Not quite')}</p><p>{tl(ex.explain)}</p></div>}
    </div>
  )
}

function Keys({ ex, onDone }: P<KeysExercise>) {
  const { t, tl, settings } = useApp(), [i, setI] = useState(0), [bad, setBad] = useState<number | null>(null), [done, setDone] = useState(false), [hint, setHint] = useState(false)
  const miss = useRef(new Set<number>()), hinted = useRef(0), got = useRef(new Set<number>()), at = useRef(0), fin = useRef(false)
  const score = useMemo(() => (ex.staff ? parseScore(ex.staff) : null), [ex])
  const listen = useCallback(() => void engine.cue(ex.cue!), [ex])
  useEffect(() => { if (ex.cue && engine.ctx?.state === 'running') listen() }, [ex, listen])
  const same = (a: number, b: number) => (ex.anyOctave ? mod(a - b, 12) === 0 : a === b)
  useEffect(() => onNote((e) => {
    if (e.type === 'off' || fin.current) return
    const need = ex.steps[at.current]!, hit = need.find((m) => same(m, e.midi)); markActive()
    if (hit === undefined) {
      if (e.source === 'mic' && (e.confidence < MIC_CERTAIN || ex.steps[at.current - 1]?.some((m) => mod(m - e.midi, 12) === 0) || need.some((m) => mod(m - e.midi, 12) === 0))) return
      miss.current.add(at.current); setBad(e.midi); setTimeout(() => setBad(null), 450); return
    }
    got.current.add(hit)
    const ok = e.source === 'mic' || need.every((m) => (e.source === 'midi' ? [...down].some((d) => same(d, m)) : got.current.has(m)))
    if (!ok) return
    got.current.clear(); at.current++; setHint(false)
    if (at.current < ex.steps.length) { setI(at.current); return }
    fin.current = true; setI(at.current); setDone(true)
    onDone({ score: Math.round((1 - miss.current.size / ex.steps.length) * 100), assist: Math.min(1, hinted.current / ex.steps.length) })
  }), [ex])
  const all = ex.steps.flat(), lo = ex.anyOctave ? 48 : Math.max(21, Math.floor(Math.min(...all) / 12) * 12), hi0 = ex.anyOctave ? 84 : Math.floor(Math.max(...all) / 12) * 12 + 12, hi = Math.min(108, Math.max(hi0, lo + 24))
  const marks = useMemo(() => { const m = new Map<number, KeyMark>(); if (hint && !done) for (const x of ex.steps[i] ?? []) for (let k = lo; k <= hi; k++) if (same(k, x)) m.set(k, { tone: 'hint' }); if (bad !== null) m.set(bad, { tone: 'bad' }); return m }, [hint, done, i, bad, ex, lo, hi])
  return (
    <div>
      <p className="mb-3 text-lg font-medium">{tl(ex.prompt)}</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">{ex.cue && <ListenBtn onClick={listen}>{t('Nghe', 'Listen')}</ListenBtn>}{!done && <button className="btn-text" onClick={() => { setHint(true); hinted.current++ }}>{t('Cho tôi xem phím', 'Show me the key')}</button>}{ex.steps.length > 1 && <span className="text-sm text-mute">{Math.min(i + 1, ex.steps.length)}/{ex.steps.length}</span>}</div>
      {score && <div className="mb-3 max-w-md rounded-lg bg-panel px-2"><Sheet score={score} fingers={false} maxScale={1.25} label={t('Nốt cần tìm', 'Notes to find')} /></div>}
      <Piano lo={lo} hi={hi} marks={marks} labels={settings.labels === 'all' && ex.gen !== 'lesson' ? 'c' : settings.labels} height={140} />
      <div className="mt-2"><InputBar /></div>
      <p className="mt-2 min-h-6" role="status">{done ? <span className="text-accent">{tl(ex.explain)}</span> : bad !== null ? <span className="text-bad">{t(`Đó là ${displayPc(fromMidi(bad), settings.naming)}. Thử lại nhé.`, `That is ${displayPc(fromMidi(bad), settings.naming)}. Try again.`)}</span> : null}</p>
    </div>
  )
}

function Tap({ ex, onDone, test }: P<RhythmExercise>) {
  const { t, tl } = useApp(), score = useMemo(() => parseScore(ex.def), [ex]), [st, setSt] = useState<'idle' | 'listen' | 'run' | 'done'>('idle'), [count, setCount] = useState(0), [rep, setRep] = useState<Report | null>(null), [pulse, setPulse] = useState(false)
  const sheet = useRef<SheetHandle>(null), t0 = useRef(0), taps = useRef<number[]>([]), iv = useRef<ReturnType<typeof setInterval>>(undefined), live = useRef(false)
  const spq = 60 / score.tempo, beat = beatLength(score.time), per = score.measureLen / beat
  useEffect(() => () => { clearInterval(iv.current); engine.stopAll() }, [])
  const run = async (demo: boolean) => {
    clearInterval(iv.current); await engine.start(); setRep(null); taps.current = []; live.current = !demo
    const cnt = per <= 2 ? per * 2 : per, start = engine.now + 0.2; t0.current = start + cnt * beat * spq
    let b = -cnt, n = 0; setSt(demo ? 'listen' : 'run')
    iv.current = setInterval(() => {
      const now = engine.now; markActive()
      while (b < score.length / beat && t0.current + b * beat * spq < now + 0.15) { engine.tick(t0.current + b * beat * spq, ((b % per) + per) % per === 0 ? 2 : 1); b++ }
      if (demo) while (n < score.notes.length && t0.current + score.notes[n]!.start * spq < now + 0.15) { const x = score.notes[n++]!; engine.play(67, t0.current + x.start * spq, x.dur * spq * 0.9, 85) }
      const q = (now - t0.current) / spq; setCount(q < 0 ? Math.ceil(-q / beat) : 0); if (!ex.hideNotation) sheet.current?.seek(q >= 0 && q < score.length ? q : null)
      if (q * spq > score.length * spq + 0.45) {
        clearInterval(iv.current); sheet.current?.seek(null)
        if (demo) { setSt('idle'); return }
        live.current = false; const r = analyzeRhythm(score, taps.current, score.tempo); setRep(r); setSt('done'); onDone({ score: r.overall, assist: 0.15, report: r, tempo: score.tempo, def: ex.def })
      }
    }, 25)
  }
  const tap = (at: number) => { if (!live.current) return; taps.current.push(at - t0.current); setPulse(true); setTimeout(() => setPulse(false), 90) }
  const now = () => engine.now - engine.outputLatency
  useEffect(() => onNote((e) => { if (e.type === 'on') tap(e.at) }), [])
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code === 'Space' && !e.repeat && live.current) { e.preventDefault(); tap(now()) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  return (
    <div>
      <p className="mb-1 text-lg font-medium">{tl(ex.title)}</p><p className="mb-3 text-mute">{ex.hideNotation && st !== 'done' ? t('Nghe trước, rồi gõ lại đúng tiết tấu đó.', 'Listen first, then tap the same rhythm.') : t('Sau tiếng đếm, gõ mỗi nốt một lần. Dấu lặng thì nghỉ.', 'After the count-in, tap once per note. Stay silent on rests.')}</p>
      <div className={`rounded-lg bg-panel px-2 ${ex.hideNotation && st !== 'done' ? 'hidden' : ''}`}><Sheet ref={sheet} score={score} {...(rep ? { marks: reportMarks(rep) } : {})} fingers={false} label={t('Tiết tấu', 'Rhythm')} /></div>
      <div className="my-3 flex flex-wrap gap-2"><button className="btn-main" disabled={st === 'run' || st === 'listen'} onClick={() => void run(false)}>{st === 'done' ? <RotateCcw size={17} /> : <Play size={17} />}{st === 'done' ? t('Gõ lại', 'Again') : t('Bắt đầu gõ', 'Start tapping')}</button>{(!test || ex.hideNotation) && <ListenBtn onClick={() => void run(true)}>{t('Nghe mẫu', 'Listen')}</ListenBtn>}<span className="self-center text-mute">{score.tempo} BPM</span></div>
      <button onPointerDown={(e) => { e.preventDefault(); tap(now()) }} className={`grid h-36 w-full touch-none select-none place-items-center rounded-2xl border-2 text-xl font-semibold ${pulse ? 'border-accent bg-accent-soft' : 'border-line bg-panel'}`}>{st === 'run' ? (count > 0 ? count : t('Gõ ở đây, hoặc phím cách', 'Tap here, or Space')) : st === 'listen' ? t('Đang phát mẫu', 'Playing') : t('Vùng gõ', 'Tap area')}</button>
      {rep && <div className="mt-4"><ReportView report={rep} def={null} /></div>}
    </div>
  )
}
export function ExerciseView({ ex, onDone, test, mode }: P<Exercise> & { mode?: Mode | undefined }) {
  const { settings } = useApp()
  if (ex.kind === 'choice') return <Choice ex={ex} onDone={onDone} />
  if (ex.kind === 'keys') return <Keys ex={ex} onDone={onDone} />
  if (ex.kind === 'rhythm') return <Tap ex={ex} onDone={onDone} test={test} />
  const level = ex.params.level ?? 1, sight = ex.gen === 'sightReading', init: Mode = mode ?? (test || sight ? 'perform' : level <= 1 ? 'guided' : 'rhythm')
  return <Practice def={ex.def} initial={init} modes={test || sight ? [init] : ['guided', 'wait', 'rhythm', 'tempo', 'perform']} initialTempo={Math.max(40, ex.def.tempo ?? 70)} onResult={(r) => onDone({ score: r.report.overall, assist: r.assist, report: r.report, mode: r.mode, ...(r.tempo ? { tempo: r.tempo } : {}), def: ex.def })} key={ex.id + settings.lang} />
}
export function Deltas({ r }: { r: AttemptResult }) {
  const { t, en, tl } = useApp()
  const ch = r.deltas.filter((d) => Math.abs(d.after - d.before) >= 0.1)
  return <div className="text-sm text-mute">{ch.length > 0 && <p>{ch.map((d) => `${en ? competency(d.id).en : competency(d.id).vi} ${d.after > d.before ? '+' : ''}${(d.after - d.before).toFixed(1)}`).join(', ')}</p>}{r.achievements.map((a) => { const x = ACHIEVEMENTS.find((z) => z.id === a); return x && <p key={a} className="mt-1 font-medium text-gold">{t('Dấu mốc mới', 'New milestone')}: {tl(x.title)}</p> })}</div>
}

/** A run of generated exercises. */
export function Drill({ spec, seed, count, source, onFinish, test, label }: { spec: GenSpec; seed: number; count: number; source: Attempt['source']; onFinish: (avg: number) => void; test?: boolean; label?: string }) {
  const { t, settings, tl } = useApp(), [i, setI] = useState(0), [done, setDone] = useState<AttemptResult | null>(null), [answered, setAnswered] = useState(false), scores = useRef<number[]>([])
  const { lo, hi } = settings
  const ex = useMemo(() => { for (let k = 0; k < 20; k++) { const e = generate(spec, seed + i * 101 + k * 7919); if (fitsRange(e, lo, hi)) return e } return generate(spec, seed + i * 101) }, [spec, seed, i, lo, hi])
  const finish = async (o: Outcome) => {
    scores.current[i] = scores.current[i] === undefined || ex.kind === 'play' || ex.kind === 'rhythm' ? (test && scores.current[i] !== undefined ? scores.current[i]! : Math.max(o.score, scores.current[i] ?? 0)) : scores.current[i]!
    setAnswered(true); setDone(await recordAttempt({ source, refId: ex.gen, title: tl(ex.title), exercise: ex, score: o.score, assist: o.assist, ...(o.report ? { report: o.report } : {}), ...(o.mode ? { mode: o.mode } : {}), ...(o.tempo ? { tempo: o.tempo } : {}), ...(o.confusion ? { confusion: o.confusion } : {}), ...(o.def ? { def: o.def } : {}) }))
  }
  const next = () => { setAnswered(false); setDone(null); if (i + 1 >= count) onFinish(Math.round(scores.current.reduce((a, b) => a + b, 0) / count)); else setI(i + 1) }
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.code === 'Enter' && answered && !(e.target as HTMLElement).closest('button,a,input,textarea')) next() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) })
  return (
    <div>
      {(count > 1 || label) && <p className="mb-3 text-sm text-mute">{label ? `${label} · ` : ''}{t('Câu', 'Item')} {i + 1}/{count}</p>}
      <ExerciseView key={ex.id + i} ex={ex} onDone={(o) => void finish(o)} test={test} />
      <div className="mt-4 flex flex-wrap items-center gap-4">{answered && <button className="btn-main" onClick={next}>{i + 1 >= count ? t('Xong', 'Finish') : t('Câu tiếp', 'Next')}<ArrowRight size={17} /></button>}{done && <Deltas r={done} />}</div>
    </div>
  )
}
