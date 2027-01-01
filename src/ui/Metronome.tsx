import { useEffect, useRef, useState } from 'react'
import { Minus, Play, Plus, Square } from 'lucide-react'
import { engine } from '../audio/engine.ts'
import { useApp, usePracticeClock } from './app.tsx'
import { Segmented, Toggle } from './kit.tsx'
type Acc = 0 | 1 | 2 | 3 // 3 = silent
const METERS: [string, Acc[]][] = [['2/4', [2, 1]], ['3/4', [2, 1, 1]], ['4/4', [2, 1, 1, 1]], ['5/4', [2, 1, 1, 2, 1]], ['6/8', [2, 0, 0, 1, 0, 0]], ['7/8', [2, 0, 1, 0, 1, 0, 0]]]
export function Metronome() {
  const { t } = useApp(), [bpm, setBpm] = useState(72), [acc, setAcc] = useState<Acc[]>([2, 1, 1, 1]), [sub, setSub] = useState(1), [on, setOn] = useState(false), [beat, setBeat] = useState(-1), [train, setTrain] = useState(false), [step, setStep] = useState(4), [bars, setBars] = useState(4), [max, setMax] = useState(120)
  usePracticeClock('metronome', on)
  const r = useRef({ bpm, acc, sub, train, step, bars, max }); r.current = { bpm, acc, sub, train, step, bars, max }
  const taps = useRef<number[]>([])
  useEffect(() => {
    if (!on) { setBeat(-1); return }
    let iv: ReturnType<typeof setInterval> | undefined, dead = false; const q: [number, number][] = []
    void engine.start().then(() => {
      if (dead) return
      let next = engine.now + 0.1, b = 0, s = 0, bar = 0
      iv = setInterval(() => {
        const c = r.current
        while (next < engine.now + 0.12) {
          const a = c.acc[b % c.acc.length]!
          if (s === 0) { q.push([next, b % c.acc.length]); if (a !== 3) engine.tick(next, a as 0 | 1 | 2) } else if (a !== 3) engine.tick(next, 0)
          next += 60 / c.bpm / c.sub
          if (++s >= c.sub) { s = 0; if (++b >= c.acc.length) { b = 0; if (++bar % c.bars === 0 && c.train && c.bpm < c.max) { const nb = Math.min(c.max, c.bpm + c.step); r.current.bpm = nb; setBpm(nb) } } }
        }
        while (q.length && q[0]![0] <= engine.now - engine.outputLatency) setBeat(q.shift()![1])
      }, 25)
    })
    return () => { dead = true; clearInterval(iv) }
  }, [on])
  const set = (v: number) => setBpm(Math.max(20, Math.min(300, Math.round(v))))
  const tap = () => { const n = performance.now(), a = taps.current.filter((x) => n - x < 2500); a.push(n); taps.current = a.slice(-6); if (a.length > 2) { const k = taps.current; set(60000 / ((k.at(-1)! - k[0]!) / (k.length - 1))) } }
  const name = METERS.find(([, m]) => m.length === acc.length)?.[0]
  const word = [t('nhẹ', 'soft'), t('thường', 'normal'), t('mạnh', 'strong'), t('tắt', 'silent')]
  return <div>
    <div className="flex flex-wrap items-center gap-4"><button className="btn-icon" onClick={() => set(bpm - 1)} aria-label="-1 BPM"><Minus size={18} /></button><label className="flex items-baseline gap-2"><input type="number" min={20} max={300} value={bpm} onChange={(e) => e.target.value && setBpm(Math.min(300, +e.target.value))} onBlur={() => set(bpm)} className="w-28 bg-transparent text-center text-5xl font-semibold tabular-nums" aria-label={t('Nhịp mỗi phút', 'Beats per minute')} />BPM</label><button className="btn-icon" onClick={() => set(bpm + 1)} aria-label="+1 BPM"><Plus size={18} /></button><button className="btn-line" onClick={tap}>{t('Gõ để lấy tốc độ', 'Tap tempo')}</button></div>
    <input type="range" className="mt-4 w-full max-w-lg" min={30} max={220} value={bpm} onChange={(e) => setBpm(+e.target.value)} aria-label={t('Tốc độ', 'Tempo')} />
    <div className="my-5 flex flex-wrap gap-2" role="group" aria-label={t('Các phách, bấm để đổi độ nhấn', 'Beats, press to change accent')}>{acc.map((a, i) => <button key={i} onClick={() => setAcc((x) => x.map((v, j) => (j === i ? (((v + 1) % 4) as Acc) : v)))} aria-label={`${t('Phách', 'Beat')} ${i + 1}: ${word[a]}`} className={`flex h-20 w-11 flex-col justify-end rounded-lg border-2 ${beat === i ? 'border-gold' : 'border-line'}`}><span className={`rounded-md ${beat === i ? 'bg-gold' : 'bg-accent'}`} style={{ height: ['30%', '60%', '100%', '0%'][a] }} /></button>)}</div>
    <div className="flex flex-wrap items-center gap-3"><Segmented label={t('Loại nhịp', 'Meter')} value={name ?? ''} onChange={(v) => setAcc(METERS.find(([n]) => n === v)![1])} options={METERS.map(([n]) => [n, n])} /><label className="flex items-center gap-2 text-sm">{t('Số phách', 'Beats')}<input type="number" min={1} max={16} className="field w-20" value={acc.length} onChange={(e) => { const n = Math.max(1, Math.min(16, +e.target.value || 1)); setAcc((a) => Array.from({ length: n }, (_, i) => a[i] ?? 1)) }} /></label><Segmented label={t('Chia nhỏ', 'Subdivision')} value={sub} onChange={setSub} options={[[1, '1'], [2, '2'], [3, '3'], [4, '4']]} /></div>
    <Toggle checked={train} onChange={setTrain} label={t('Tăng tốc tự động', 'Tempo trainer')} />
    {train && <div className="mb-3 flex flex-wrap items-center gap-2">{t('Thêm', 'Add')}<input type="number" className="field w-20" min={1} max={20} value={step} onChange={(e) => setStep(Math.max(1, +e.target.value))} aria-label="BPM" />BPM {t('sau mỗi', 'every')}<input type="number" className="field w-20" min={1} max={64} value={bars} onChange={(e) => setBars(Math.max(1, +e.target.value))} aria-label={t('Số ô', 'Bars')} />{t('ô, đến', 'bars, up to')}<input type="number" className="field w-24" min={30} max={300} value={max} onChange={(e) => setMax(+e.target.value)} aria-label={t('Tối đa', 'Maximum')} /></div>}
    <button className="btn-main mt-2 px-7" onClick={() => setOn(!on)}>{on ? <Square size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}{on ? t('Dừng', 'Stop') : t('Bật nhịp', 'Start')}</button>
  </div>
}
