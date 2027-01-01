import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db } from '../db/db.ts'
import { micStatus, startMic, stopMic } from '../audio/input.ts'
import { displayPc, fromMidi } from '../core/theory.ts'
import { engine } from '../audio/engine.ts'
import { Metronome } from '../ui/Metronome.tsx'
import { Recorder } from '../ui/Recorder.tsx'
import { JournalForm } from './start.tsx'
import { fmtDate, useApp, useKeys } from '../ui/app.tsx'
import { Loading, Note, Page, Segmented } from '../ui/kit.tsx'
import { useEffect } from 'react'

function Tuner() {
  useKeys(); const { t, settings } = useApp(), m = micStatus, on = m.state === 'on', ok = Math.abs(m.cents) <= 5
  useEffect(() => () => { stopMic() }, [])
  return <div><p className="mb-4 max-w-[60ch] text-mute">{t('Để kiểm tra một nốt, không thay được thợ lên dây. Dây piano cơ có độ căng rất lớn, đừng tự vặn.', 'For checking single notes; it does not replace a technician. Piano strings are under great tension, so do not turn the pins yourself.')}</p>
    {m.state === 'denied' && <div className="mb-3"><Note tone="bad">{t('Micro bị từ chối.', 'Microphone access was denied.')} <Link className="underline" to="/devices">{t('Cách cấp quyền', 'How to allow it')}</Link></Note></div>}
    <div className="my-6 text-center"><p className="text-6xl font-semibold">{on && m.note !== null ? <>{displayPc(fromMidi(m.note), settings.naming)}<span className="text-2xl text-mute">{Math.floor(m.note / 12) - 1}</span></> : <span className="text-mute">–</span>}</p><p className={`mt-1 ${on && m.note !== null && ok ? 'text-accent' : 'text-mute'}`} aria-live="polite">{on && m.note !== null ? `${m.cents > 0 ? '+' : ''}${Math.round(m.cents)} cent, ${m.freq.toFixed(1)} Hz${ok ? `, ${t('đúng cao độ', 'in tune')}` : ''}` : on ? t('Chơi một nốt và để ngân', 'Play one note and let it ring') : t('Micro đang tắt', 'Microphone is off')}</p><div className="relative mx-auto mt-5 h-8 max-w-md border-b-2 border-line" aria-hidden><span className="absolute inset-y-0 left-1/2 w-0.5 bg-accent" />{on && m.note !== null && <span className="absolute bottom-0 h-6 w-1.5 rounded bg-gold" style={{ left: `calc(${50 + Math.max(-50, Math.min(50, m.cents))}% - 3px)` }} />}</div></div>
    <button className="btn-main" disabled={m.state === 'unsupported'} onClick={() => (on ? stopMic() : void startMic())}>{on ? t('Tắt micro', 'Turn off') : t('Bật micro', 'Use microphone')}</button><p className="mt-3 text-sm text-mute">A4 = {settings.a4} Hz. <Link className="text-accent underline" to="/settings">{t('Đổi', 'Change')}</Link></p></div>
}
function Timer() {
  const { t } = useApp(), [min, setMin] = useState(10), [end, setEnd] = useState<number | null>(null), [now, setNow] = useState(Date.now()), [done, setDone] = useState(false), left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : min * 60
  useEffect(() => { if (!end) return; const id = setInterval(() => { setNow(Date.now()); if (Date.now() >= end) { setEnd(null); setDone(true); void engine.start().then(() => void engine.cue([{ midis: [72], at: 0, dur: 0.6 }, { midis: [79], at: 0.4, dur: 1 }])) } }, 250); return () => clearInterval(id) }, [end])
  return <div><p className="my-4 text-6xl font-semibold tabular-nums" role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p><div className="flex flex-wrap items-center gap-3">{!end && <Segmented label={t('Phút', 'Minutes')} value={min} onChange={(m) => { setMin(m); setDone(false) }} options={[5, 10, 15, 25].map((x) => [x, `${x} ${t('phút', 'min')}`])} />}<button className="btn-main" onClick={() => { void engine.start(); setDone(false); setNow(Date.now()); setEnd(end ? null : Date.now() + min * 60000) }}>{end ? t('Dừng', 'Stop') : t('Bắt đầu', 'Start')}</button></div>{done && <p className="mt-4 text-accent" role="status">{t('Hết giờ. Thả lỏng vai và cổ tay một chút nhé.', 'Time is up. Loosen your shoulders and wrists.')}</p>}</div>
}
function JournalBox() {
  const { t, en } = useApp(), rows = useLiveQuery(() => db.journal.orderBy('at').reverse().toArray()); if (!rows) return <Loading />
  return <div><JournalForm onSaved={() => {}} /><ul className="list mt-8">{rows.map((j) => <li key={j.id} className="flex gap-3 py-3"><div className="flex-1"><p className="text-sm text-mute">{fmtDate(j.at, en, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>{j.hard && <p><b className="font-medium">{t('Khó nhất', 'Hardest')}:</b> {j.hard}</p>}{j.text && <p className="whitespace-pre-wrap">{j.text}</p>}</div><button className="grid size-11 place-items-center text-mute" aria-label={t('Xóa ghi chú', 'Delete note')} onClick={() => { if (confirm(t('Xóa ghi chú này?', 'Delete this note?'))) void db.journal.delete(j.id!) }}><Trash2 size={16} /></button></li>)}</ul>{!rows.length && <p className="mt-6 text-mute">{t('Chưa có ghi chú.', 'No entries yet.')}</p>}</div>
}
export function Tools() {
  const { t } = useApp(), [tab, setTab] = useState<'metro' | 'tuner' | 'timer' | 'rec' | 'journal'>((new URLSearchParams(location.hash.split('?')[1]).get('tab') as 'metro') ?? 'metro')
  return <Page title={t('Hộp công cụ', 'Toolbox')}><div className="mb-7"><Segmented label={t('Công cụ', 'Tool')} value={tab} onChange={setTab} options={[['metro', t('Đếm nhịp', 'Metronome')], ['tuner', t('Lên dây', 'Tuner')], ['timer', t('Hẹn giờ', 'Timer')], ['rec', t('Ghi âm', 'Recorder')], ['journal', t('Nhật ký', 'Journal')]]} /></div>
    {tab === 'metro' ? <Metronome /> : tab === 'tuner' ? <Tuner /> : tab === 'timer' ? <Timer /> : tab === 'rec' ? <div><p className="mb-4 max-w-[60ch] text-mute">{t('“Nốt đã nhấn” ghi từ đàn ảo hoặc đàn MIDI và xuất được ra tệp MIDI. “Micro” ghi tiếng đàn thật. Tất cả lưu trên máy này.', '“Notes only” captures the virtual or MIDI piano and exports MIDI. “Microphone” records a real piano. All of it stays on this device.')}</p><Recorder name={t('Bản ghi', 'Recording')} /><Link className="btn-text mt-4" to="/recordings">{t('Xem và so sánh bản ghi', 'See and compare recordings')}</Link></div> : <JournalBox />}
    <section className="mt-10 border-t border-line pt-5"><h2>{t('Công cụ khác', 'Other tools')}</h2><ul className="mt-2 flex flex-wrap gap-x-6">{([['/theory?tool=scale', 'Âm giai', 'Scales'], ['/theory?tool=chord', 'Hợp âm', 'Chords'], ['/theory?tool=interval', 'Quãng', 'Intervals'], ['/theory?tool=circle', 'Vòng quãng năm', 'Circle of fifths'], ['/theory?tool=progression', 'Vòng hòa âm', 'Progressions'], ['/theory?tool=transpose', 'Dịch giọng', 'Transpose'], ['/theory?tool=rhythm', 'Tiết tấu', 'Rhythm'], ['/songs', 'Xem bản nhạc', 'Sheet viewer'], ['/repertoire', 'Tiết mục', 'Repertoire']] as [string, string, string][]).map(([to, vi, en]) => <li key={to}><Link className="inline-flex min-h-11 items-center text-accent hover:underline" to={to}>{t(vi, en)}</Link></li>)}</ul></section></Page>
}
