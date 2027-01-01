/**
 * Performance analysis. Every number shown to the learner comes from here and is described in docs/SCORING.md.
 * A metric is null when the input device cannot support it; it is then left out of the overall score.
 */
import type { CompetencyId } from './competency.ts'
import type { Exercise, L10n } from './exercise.ts'
import { l } from './exercise.ts'
import { beatLength, stepsOf, type Hand, type Score, type ScoreNote } from './score.ts'

export type InputSource = 'midi' | 'touch' | 'keyboard' | 'mic'
export interface PerfEvent { midi: number; t: number; dur?: number; vel?: number; source: InputSource; confidence?: number }
export type NoteStatus = 'correct' | 'early' | 'late' | 'missing' | 'uncertain'
export interface NoteResult { id: string; midi: number; hand: Hand; measure: number; beat: number; status: NoteStatus; dt?: number; durRatio?: number }
export interface WrongNote { midi: number; t: number; measure: number; insteadOf?: string; confidence: number }
export interface Metrics { notes: number | null; rhythm: number | null; tempo: number | null; duration: number | null; chords: number | null; dynamics: number | null }
export interface Report {
  kind: 'timed' | 'wait'
  overall: number
  metrics: Metrics
  notes: NoteResult[]
  wrong: WrongNote[]
  measures: { measure: number; score: number; errors: number }[]
  playedTempo: number | null
  bias: number | null
  handScore: Partial<Record<Hand, number>>
  advice: L10n[]
  uncertain: number
}
export const CAPS: Record<InputSource, { duration: boolean; velocity: boolean; chords: boolean }> = {
  midi: { duration: true, velocity: true, chords: true },
  touch: { duration: true, velocity: false, chords: true },
  keyboard: { duration: true, velocity: false, chords: true },
  mic: { duration: false, velocity: false, chords: false },
}
export const WEIGHTS: Record<keyof Metrics, number> = { notes: 45, rhythm: 30, tempo: 10, duration: 5, chords: 10, dynamics: 0 }
/** Microphone detections below this confidence are never counted as mistakes. */
export const MIC_CERTAIN = 0.85
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
const std = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))) }
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const pct = (x: number) => Math.round(clamp(x) * 100)

export const timingWindow = (secPerQuarter: number) => clamp(0.5 * secPerQuarter, 0.18, 0.4)
export const timingTolerance = (secPerQuarter: number) => clamp(0.1 * secPerQuarter, 0.05, 0.09)
export const timingCredit = (dt: number, tol: number, win: number) => (Math.abs(dt) <= tol ? 1 : clamp(1 - (Math.abs(dt) - tol) / (win - tol)))

export function overallOf(m: Metrics): number {
  let sum = 0, w = 0
  for (const k of Object.keys(WEIGHTS) as (keyof Metrics)[]) if (m[k] !== null) { sum += m[k]! * WEIGHTS[k]; w += WEIGHTS[k] }
  return w ? Math.round(sum / w) : 0
}

export function analyzeTimed(score: Score, expected: ScoreNote[], events: PerfEvent[], tempo: number, offset = 0): Report {
  const spq = 60 / tempo
  const win = timingWindow(spq), tol = timingTolerance(spq)
  const beat = beatLength(score.time)
  const mic = events.length > 0 && events.every((e) => e.source === 'mic')
  const caps = { duration: events.some((e) => CAPS[e.source].duration), velocity: events.some((e) => CAPS[e.source].velocity) }
  // 1. closest same-pitch pairs first
  const pairs: [number, number, number][] = []
  expected.forEach((n, i) => events.forEach((e, j) => {
    const dt = e.t - (n.start - offset) * spq
    if (e.midi === n.midi && Math.abs(dt) <= win) pairs.push([Math.abs(dt), i, j])
  }))
  pairs.sort((a, b) => a[0] - b[0])
  const ofNote = new Map<number, number>(), used = new Set<number>()
  for (const [, i, j] of pairs) if (!ofNote.has(i) && !used.has(j)) { ofNote.set(i, j); used.add(j) }
  // 2. classify
  const notes: NoteResult[] = expected.map((n, i) => {
    const base = { id: n.id, midi: n.midi, hand: n.hand, measure: n.measure, beat: Math.floor((n.start - n.measure * score.measureLen) / beat + 1e-6) }
    const j = ofNote.get(i)
    // a microphone cannot prove silence, and cannot hear inner chord notes reliably
    if (j === undefined) return { ...base, status: mic ? 'uncertain' : 'missing' }
    const e = events[j]!, dt = e.t - (n.start - offset) * spq
    return { ...base, status: Math.abs(dt) <= tol ? 'correct' : dt < 0 ? 'early' : 'late', dt, ...(e.dur !== undefined && CAPS[e.source].duration ? { durRatio: e.dur / (n.dur * spq) } : {}) }
  })
  // 3. leftovers: substitute for a missing note, or extra
  const open = new Set(expected.map((_, i) => i).filter((i) => !ofNote.has(i)))
  let uncertain = mic ? open.size : 0
  const wrong: WrongNote[] = []
  events.forEach((e, j) => {
    if (used.has(j)) return
    const confidence = e.confidence ?? 1
    if (e.source === 'mic' && confidence < MIC_CERTAIN) { uncertain++; return }
    let near: number | undefined, best = win
    for (const i of open) { const d = Math.abs(e.t - (expected[i]!.start - offset) * spq); if (d < best) { best = d; near = i } }
    const w: WrongNote = { midi: e.midi, t: e.t, measure: Math.max(0, Math.min(score.measures - 1, Math.floor((e.t / spq + offset) / score.measureLen))), confidence }
    if (near !== undefined) { open.delete(near); w.insteadOf = expected[near]!.id; w.measure = expected[near]!.measure }
    wrong.push(w)
  })
  const matched = notes.filter((n) => n.dt !== undefined)
  const missing = mic ? 0 : notes.length - matched.length
  const pureExtra = wrong.filter((w) => !w.insteadOf).length
  const denom = matched.length + (mic ? wrong.filter((w) => w.insteadOf).length : missing) + pureExtra
  // 4. metrics
  const credit = (n: NoteResult) => timingCredit(n.dt!, tol, win)
  const steps = stepsOf(expected.filter((_, i) => ofNote.has(i))).map((s) => ({ s: s.start, t: mean(s.notes.map((n) => events[ofNote.get(expected.indexOf(n))!]!.t)) }))
  const ratios: number[] = []
  for (let i = 1; i < steps.length; i++) { const a = steps[i - 1]!, b = steps[i]!; if (b.s - a.s <= score.measureLen) ratios.push(Math.log(Math.max(0.05, (b.t - a.t) / ((b.s - a.s) * spq)))) }
  let playedTempo: number | null = null
  if (steps.length >= 4) { const ms = mean(steps.map((x) => x.s)), mt = mean(steps.map((x) => x.t)); const slope = steps.reduce((a, x) => a + (x.s - ms) * (x.t - mt), 0) / steps.reduce((a, x) => a + (x.s - ms) ** 2, 0); if (slope > 0) playedTempo = Math.round(60 / slope) }
  const durs = notes.filter((n) => n.durRatio !== undefined)
  const durCredit = (n: NoteResult) => { const st = expected.find((x) => x.id === n.id)!.staccato, r = n.durRatio!; return st ? (r <= 0.6 ? 1 : clamp(1 - (r - 0.6) / 0.5)) : r < 0.7 ? clamp(r / 0.7) : r > 1.2 ? clamp(1 - (r - 1.2)) : 1 }
  const chordSteps = (['R', 'L'] as Hand[]).flatMap((h) => stepsOf(expected.filter((n) => n.hand === h))).filter((s) => s.notes.length > 1)
  const chordOk = chordSteps.map((s) => { const ts = s.notes.map((n) => ofNote.get(expected.indexOf(n))).filter((j) => j !== undefined).map((j) => events[j!]!.t); return ts.length < s.notes.length ? (ts.length / s.notes.length) * 0.8 : Math.max(...ts) - Math.min(...ts) <= 0.08 ? 1 : 0.8 })
  const vels = events.filter((e, j) => used.has(j) && e.vel !== undefined && CAPS[e.source].velocity).map((e) => e.vel!)
  const metrics: Metrics = {
    notes: denom ? pct(matched.length / denom) : mic ? null : 0,
    rhythm: matched.length >= 2 ? pct(mean(matched.map(credit))) : mic ? null : 0,
    tempo: ratios.length >= 3 ? pct(1 - std(ratios) / 0.5) : null,
    duration: caps.duration && durs.length >= 2 ? pct(mean(durs.map(durCredit))) : null,
    chords: !mic && chordSteps.length ? pct(mean(chordOk)) : null,
    dynamics: caps.velocity && vels.length >= 6 ? pct(1 - std(vels) / 40) : null,
  }
  const measures = [...new Set(expected.map((n) => n.measure))].map((m) => {
    const ns = notes.filter((n) => n.measure === m), ok = ns.filter((n) => n.dt !== undefined), extra = wrong.filter((w) => w.measure === m && !w.insteadOf).length
    const judged = mic ? ok.length + wrong.filter((w) => w.measure === m && w.insteadOf).length : ns.length
    const s = judged + extra ? (ok.length * 0.6 + ok.reduce((a, n) => a + credit(n), 0) * 0.4) / (judged + extra) : 1
    return { measure: m, score: pct(s), errors: judged - ok.length + extra + ok.filter((n) => n.status !== 'correct').length }
  })
  const handScore: Report['handScore'] = {}
  for (const h of ['R', 'L'] as Hand[]) { const ns = notes.filter((n) => n.hand === h && n.status !== 'uncertain'); if (ns.length) handScore[h] = pct(ns.reduce((a, n) => a + (n.dt !== undefined ? 0.5 + 0.5 * credit(n) : 0), 0) / ns.length) }
  const report: Report = { kind: 'timed', overall: overallOf(metrics), metrics, notes, wrong, measures, playedTempo, bias: matched.length >= 4 ? mean(matched.map((n) => n.dt!)) : null, handScore, advice: [], uncertain }
  report.advice = advise(report, score, tempo)
  return report
}

/** Wait mode has no clock, so only pitch accuracy is meaningful. */
export function analyzeWait(score: Score, expected: ScoreNote[], errors: Map<number, number[]>, completed: number): Report {
  const steps = stepsOf(expected), beat = beatLength(score.time)
  const clean = steps.slice(0, completed).filter((_, i) => !errors.get(i)?.length).length
  const wrong: WrongNote[] = [...errors].flatMap(([i, ms]) => ms.map((midi) => ({ midi, t: 0, measure: steps[i]!.notes[0]!.measure, insteadOf: steps[i]!.notes[0]!.id, confidence: 1 })))
  const notes: NoteResult[] = steps.flatMap((s, i) => s.notes.map((n) => ({ id: n.id, midi: n.midi, hand: n.hand, measure: n.measure, beat: Math.floor((n.start - n.measure * score.measureLen) / beat + 1e-6), status: i < completed ? ('correct' as const) : ('missing' as const) })))
  const metrics: Metrics = { notes: steps.length ? pct(clean / steps.length) : 0, rhythm: null, tempo: null, duration: null, chords: null, dynamics: null }
  const measures = [...new Set(expected.map((n) => n.measure))].map((m) => { const idx = steps.map((s, i) => [s, i] as const).filter(([s]) => s.notes[0]!.measure === m); const bad = idx.filter(([, i]) => i >= completed || errors.get(i)?.length).length; return { measure: m, score: pct(1 - bad / idx.length), errors: bad } })
  const report: Report = { kind: 'wait', overall: overallOf(metrics), metrics, notes, wrong, measures, playedTempo: null, bias: null, handScore: {}, advice: [], uncertain: 0 }
  report.advice = advise(report, score, score.tempo)
  return report
}

const range = (ms: number[], total: number) => { const a = Math.max(1, Math.min(...ms)), b = Math.min(total, Math.max(...ms) + 2); return a === b ? `${a}` : `${a}–${b}` }
function advise(r: Report, score: Score, tempo: number): L10n[] {
  const out: L10n[] = []
  const slow = Math.max(40, Math.round((tempo * 0.75) / 5) * 5)
  const played = r.notes.filter((n) => n.dt !== undefined)
  if (r.kind === 'timed' && played.length === 0) {
    return [l('Chưa ghi nhận được nốt nào khớp với bài. Hãy kiểm tra thiết bị đầu vào, hoặc dùng chế độ Chờ nốt để làm quen trước.', 'No matching notes were detected. Check your input device, or start with Wait mode.')]
  }
  const worst = r.measures.filter((m) => m.score < 80).sort((a, b) => a.score - b.score).slice(0, 2).map((m) => m.measure)
  // repeated late/early at one beat
  const groups = new Map<string, NoteResult[]>()
  for (const n of played) { const k = `${n.measure}|${n.beat}`; groups.set(k, [...(groups.get(k) ?? []), n]) }
  const byBeat = new Map<number, number[]>()
  for (const n of played) byBeat.set(n.beat, [...(byBeat.get(n.beat) ?? []), n.dt!])
  const slipBeat = [...byBeat].filter(([, d]) => d.length >= 2).map(([b, d]) => [b, mean(d)] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]
  const tol = timingTolerance(60 / tempo)
  if (r.metrics.rhythm !== null && r.metrics.rhythm < 85 && slipBeat && Math.abs(slipBeat[1]) > tol) {
    const late = slipBeat[1] > 0, ms = played.filter((n) => n.beat === slipBeat[0] && (late ? n.dt! > tol : n.dt! < -tol)).map((n) => n.measure + 1), rg = range([ms[0] ?? 1], score.measures)
    out.push(l(`Bạn thường vào ${late ? 'chậm' : 'sớm'} ở phách ${slipBeat[0] + 1} (trung bình ${Math.round(Math.abs(slipBeat[1]) * 1000)} ms). Hãy giảm tempo từ ${tempo} xuống ${slow} BPM và tập riêng ô nhịp ${rg} trước khi ghép lại.`, `You tend to come in ${late ? 'late' : 'early'} on beat ${slipBeat[0] + 1} (about ${Math.round(Math.abs(slipBeat[1]) * 1000)} ms). Drop from ${tempo} to ${slow} BPM and loop measures ${rg}.`))
  }
  if (worst.length && (r.metrics.notes ?? 100) < 95) {
    const rg = range([worst[0]! + 1], score.measures)
    out.push(l(`Ô nhịp ${worst.map((m) => m + 1).join(' và ')} có nhiều lỗi nhất. Dùng chế độ Lặp đoạn cho ô ${rg}, chơi đúng 3 lần liên tiếp rồi mới tăng tốc.`, `Measure ${worst.map((m) => m + 1).join(' and ')} had the most errors. Loop measures ${rg} until you play it right three times in a row.`))
  }
  if (r.handScore.R !== undefined && r.handScore.L !== undefined && Math.abs(r.handScore.R - r.handScore.L) >= 12) {
    const weak = r.handScore.L < r.handScore.R ? l('trái', 'left') : l('phải', 'right')
    out.push(l(`Tay ${weak.vi} đang yếu hơn rõ rệt. Tập riêng tay ${weak.vi} vài lượt rồi ghép lại.`, `Your ${weak.en} hand is clearly behind. Practise it alone for a few passes, then combine.`))
  }
  if (r.metrics.tempo !== null && r.metrics.tempo < 70) out.push(l('Khoảng cách giữa các nốt chưa đều. Bật máy đếm nhịp có chia nhỏ phách và đếm thành tiếng.', 'Note spacing is uneven. Use the metronome with subdivisions and count aloud.'))
  if (r.playedTempo && Math.abs(r.playedTempo / tempo - 1) > 0.06) out.push(r.playedTempo > tempo ? l(`Bạn có xu hướng nhanh dần (khoảng ${r.playedTempo} BPM so với ${tempo}).`, `You are rushing (about ${r.playedTempo} BPM against ${tempo}).`) : l(`Bạn có xu hướng chậm dần (khoảng ${r.playedTempo} BPM so với ${tempo}).`, `You are dragging (about ${r.playedTempo} BPM against ${tempo}).`))
  if (r.metrics.duration !== null && r.metrics.duration < 70) out.push(l('Nhiều nốt được giữ chưa đúng độ dài. Hãy giữ phím cho đến khi nốt kế tiếp vang lên, trừ nốt có dấu chấm staccato.', 'Many notes were not held for their full value. Hold each key until the next note sounds, except staccato notes.'))
  if (r.metrics.chords !== null && r.metrics.chords < 80) out.push(l('Các nốt trong hợp âm chưa vang cùng lúc. Đặt sẵn cả bàn tay lên phím rồi mới nhấn.', 'Chord notes are not sounding together. Shape the hand over the keys before pressing.'))
  if (r.uncertain) out.push(l(`${r.uncertain} âm micro nghe chưa chắc chắn nên không được tính là lỗi.`, `${r.uncertain} sounds were unclear to the microphone and were not counted as mistakes.`))
  if (!out.length || (out.length === 1 && r.uncertain)) out.unshift(r.overall >= 90 ? (r.kind === 'wait' ? l('Nốt đã chắc. Bước tiếp theo: chế độ Giữ nhịp để luyện thời điểm.', 'The notes are secure. Next, try Rhythm mode to work on timing.') : l(`Rất chắc chắn. Có thể tăng lên ${tempo + 5} BPM hoặc thử chế độ Nhớ bài.`, `Very secure. Move up to ${tempo + 5} BPM or try Memory mode.`)) : l('Khá tốt. Chơi lại một lượt nữa ở cùng tốc độ để ổn định.', 'Good. Play once more at the same tempo to settle it.'))
  return out.slice(0, 4)
}

/** Tapped rhythm: pitch is ignored. */
export function analyzeRhythm(score: Score, taps: number[], tempo: number): Report {
  const ev = taps.map((t) => ({ midi: score.notes[0]!.midi, t, source: 'touch' as const }))
  const r = analyzeTimed(score, score.notes, ev, tempo)
  r.metrics = { ...r.metrics, chords: null, duration: null, dynamics: null }
  r.overall = overallOf(r.metrics)
  return r
}

/** Turn one report into evidence for separate competencies. */
export function competencyEvidence(ex: Pick<Exercise, 'comps'>, r: Report): Partial<Record<CompetencyId, number>> {
  const out: Partial<Record<CompetencyId, number>> = {}
  const { notes, rhythm } = r.metrics
  for (const c of ex.comps) {
    if (c === 'rhythm' || c === 'timing') { if (rhythm !== null) out[c] = c === 'timing' && r.metrics.tempo !== null ? Math.round(rhythm * 0.6 + r.metrics.tempo * 0.4) : rhythm }
    else if (c === 'coordination') { const hs = Object.values(r.handScore); if (hs.length === 2) out[c] = Math.min(...hs) }
    else if (c === 'expression') continue // only self-assessment or a teacher can judge this
    else if (notes !== null) out[c] = rhythm === null ? notes : Math.round(notes * 0.7 + rhythm * 0.3)
  }
  return out
}
