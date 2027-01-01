import { useEffect, useState } from 'react'
import { Circle, Square } from 'lucide-react'
import { audioSupported, recording, startRecording, stopRecording, type RecKind } from '../audio/recorder.ts'
import { useApp } from './app.tsx'
export function Recorder({ name, songId }: { name: string; songId?: string }) {
  const { t, en } = useApp(), [on, setOn] = useState(false), [sec, setSec] = useState(0), [kind, setKind] = useState<RecKind>('notes'), [msg, setMsg] = useState('')
  useEffect(() => { if (!on) return; const id = setInterval(() => setSec((s) => s + 1), 1000); return () => clearInterval(id) }, [on])
  const stop = async () => { setOn(false); const id = await stopRecording(`${name} ${new Intl.DateTimeFormat(en ? 'en-GB' : 'vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(Date.now())}`, songId); setMsg(id ? t('Đã lưu vào Bản ghi trên máy này.', 'Saved to Recordings on this device.') : t('Chưa có âm thanh nào nên không lưu.', 'Nothing was played, so nothing was saved.')) }
  useEffect(() => () => { if (recording()) void stopRecording(name, songId) }, []) // eslint-disable-line
  return <div className="flex flex-wrap items-center gap-2">
    {on ? <button className="btn-line border-bad" onClick={() => void stop()}><Square size={15} fill="currentColor" className="text-bad" />{t('Dừng ghi', 'Stop')} {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</button>
      : <button className="btn-line" onClick={() => { setMsg(''); setSec(0); startRecording(kind).then(() => setOn(true), () => setMsg(t('Không mở được micro. Kiểm tra quyền trong phần Đàn MIDI và micro.', 'Could not open the microphone. Check permissions in MIDI and microphone.'))) }}><Circle size={15} fill="currentColor" className="text-bad" />{t('Ghi lại', 'Record')}</button>}
    {!on && <select aria-label={t('Nguồn ghi', 'Source')} className="field w-auto text-sm" value={kind} onChange={(e) => setKind(e.target.value as RecKind)}><option value="notes">{t('Nốt đã nhấn (nhẹ nhất)', 'Notes only')}</option>{audioSupported() && <><option value="app">{t('Âm thanh ứng dụng', 'App sound')}</option><option value="mic">{t('Micro (đàn thật)', 'Microphone (real piano)')}</option></>}</select>}
    {msg && <span className="text-sm text-mute" role="status">{msg}</span>}
  </div>
}
