import { useMemo, useState } from 'react'
import { parseScore, type ScoreDef } from '../core/score.ts'
import { displayPc, fromMidi } from '../core/theory.ts'
import type { Metrics, Report } from '../core/scoring.ts'
import { Sheet, type Mark } from './Sheet.tsx'
import { useApp } from './app.tsx'
export const METRIC: Record<keyof Metrics, [string, string]> = { notes: ['Đúng nốt', 'Right notes'], rhythm: ['Đúng thời điểm', 'Timing'], tempo: ['Nhịp đều', 'Steady tempo'], duration: ['Độ dài nốt', 'Note length'], chords: ['Hợp âm vang cùng lúc', 'Chords together'], dynamics: ['Lực đều', 'Even touch'] }
export function reportMarks(r: Report): Map<string, Mark> {
  const m = new Map<string, Mark>()
  for (const n of r.notes) m.set(n.id, n.status === 'correct' ? 'good' : n.status === 'missing' ? 'bad' : n.status === 'uncertain' ? 'hide' : 'off')
  for (const [k, v] of m) if (v === 'hide') m.delete(k)
  if (r.kind === 'wait') for (const w of r.wrong) if (w.insteadOf) m.set(w.insteadOf, 'off')
  return m
}
export function ReportView({ report: r, def, full }: { report: Report; def: ScoreDef | null; full?: boolean }) {
  const { t, tl, settings } = useApp(), [sel, setSel] = useState<number | null>(null)
  const score = useMemo(() => (def ? parseScore(def) : null), [def]), marks = useMemo(() => reportMarks(r), [r])
  const nm = (m: number) => { const p = fromMidi(m); return `${displayPc(p, settings.naming)}${p.octave}` }
  const errs = sel === null ? null : { n: r.notes.filter((n) => n.measure === sel && n.status !== 'correct'), w: r.wrong.filter((w) => w.measure === sel) }
  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2"><p className="text-5xl font-semibold tabular-nums tracking-tight" aria-label={t('Điểm tổng', 'Overall')}>{r.overall}<span className="text-xl text-mute">/100</span></p>
        <dl className="flex flex-wrap gap-x-6 gap-y-1">{(Object.keys(METRIC) as (keyof Metrics)[]).map((k) => r.metrics[k] !== null && <div key={k}><dt className="text-sm text-mute">{t(...METRIC[k])}{k === 'dynamics' ? ` (${t('không tính điểm', 'not scored')})` : ''}</dt><dd className="text-lg font-semibold tabular-nums">{r.metrics[k]}%</dd></div>)}</dl>
      </div>
      <ul className="mt-4 space-y-2">{r.advice.map((a, i) => <li key={i} className="border-l-4 border-gold pl-3">{tl(a)}</li>)}</ul>
      {r.measures.length > 1 && <div className="mt-5"><p className="mb-1.5 text-sm text-mute">{t('Từng ô nhịp (chạm để xem lỗi)', 'Each measure (tap for details)')}</p>
        <div className="flex h-20 items-end gap-0.5">{r.measures.map((m) => <button key={m.measure} onClick={() => setSel(sel === m.measure ? null : m.measure)} aria-pressed={sel === m.measure} aria-label={`${t('Ô', 'Measure')} ${m.measure + 1}: ${m.score}%, ${m.errors} ${t('lỗi', 'errors')}`} title={`${t('Ô', 'Measure')} ${m.measure + 1}: ${m.score}%`} className={`flex h-full min-w-5 flex-1 flex-col justify-end rounded-t ${sel === m.measure ? 'bg-accent-soft' : 'hover:bg-sunk'}`}><span className={`block rounded-t ${m.score >= 80 ? 'bg-accent' : 'bg-gold'}`} style={{ height: `${Math.max(4, m.score * 0.6)}%` }} /><span className="pt-0.5 text-center text-xs text-mute">{m.measure + 1}</span></button>)}</div>
        {errs && <div className="mt-2 text-sm" aria-live="polite">{errs.n.length + errs.w.length === 0 ? t('Ô này không có lỗi.', 'No errors here.') : <ul className="space-y-0.5">{errs.n.map((n) => <li key={n.id}>{t('Phách', 'Beat')} {n.beat + 1}, {nm(n.midi)}: {n.status === 'missing' ? t('bỏ sót', 'missed') : n.status === 'uncertain' ? t('micro nghe không chắc, không tính lỗi', 'unclear to the microphone, not counted') : n.status === 'late' ? t(`chậm ${Math.round(n.dt! * 1000)} ms`, `${Math.round(n.dt! * 1000)} ms late`) : t(`sớm ${Math.round(-n.dt! * 1000)} ms`, `${Math.round(-n.dt! * 1000)} ms early`)}</li>)}{errs.w.map((w, i) => <li key={`w${i}`}>{w.insteadOf ? t(`Đã nhấn ${nm(w.midi)} thay cho nốt cần chơi`, `Pressed ${nm(w.midi)} instead`) : t(`Nốt thừa: ${nm(w.midi)}`, `Extra note: ${nm(w.midi)}`)}</li>)}</ul>}</div>}
      </div>}
      {score && (full || r.overall < 100) && <details className="mt-4" open={full}><summary className="min-h-9 cursor-pointer text-accent">{t('Xem bản nhạc đã đánh dấu', 'See the marked score')}</summary>
        <p className="my-2 flex flex-wrap gap-x-4 text-sm text-mute"><span><b className="text-accent">●</b> {t('đúng', 'right')}</span><span><b className="text-gold">●</b> {r.kind === 'wait' ? t('có lúc nhấn nhầm', 'had a wrong press') : t('sớm hoặc chậm', 'early or late')}</span><span><b className="text-bad">●</b> {t('bỏ sót', 'missed')}</span></p>
        <Sheet score={score} marks={marks} label={t('Bản nhạc đã đánh dấu', 'Marked score')} /></details>}
      {full && <div className="mt-5 space-y-1 text-sm text-mute">{r.playedTempo && <p>{t('Tốc độ thực tế', 'Actual tempo')}: {r.playedTempo} BPM</p>}{r.bias !== null && <p>{t('Lệch trung bình', 'Average offset')}: {Math.round(r.bias * 1000)} ms ({r.bias > 0 ? t('chậm', 'late') : t('sớm', 'early')})</p>}{r.handScore.R !== undefined && r.handScore.L !== undefined && <p>{t('Tay phải', 'Right hand')} {r.handScore.R}%, {t('tay trái', 'left hand')} {r.handScore.L}%</p>}<p>{t('Chỉ số nào thiết bị không đo được thì bị bỏ qua, không bị tính là 0. Ứng dụng không nhìn thấy tay bạn nên không đánh giá tư thế, ngón tay hay độ căng cơ.', 'Metrics your device cannot measure are left out. The app cannot see your hands, so it never judges posture, fingering or tension.')}</p></div>}
    </div>
  )
}
