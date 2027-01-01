import { Mic, MicOff, Piano as PianoIcon, Keyboard, Volume2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { connectMidi, micStatus, midiStatus, startMic, stopMic } from '../audio/input.ts'
import { displayPc, fromMidi } from '../core/theory.ts'
import { useApp, useEngine, useKeys } from './app.tsx'
import { useState } from 'react'
import { Dialog } from './kit.tsx'
import { engine, type Route } from '../audio/engine.ts'

const browser = () => { const u = navigator.userAgent, m = /(Edg|Firefox|Chrome|Version)\/([\d.]+)/.exec(u); return m ? `${m[1] === 'Version' ? 'Safari' : m[1]} ${m[2]}` : u.slice(0, 40) }
/** Lets the learner find out by ear which way of playing sound works on this computer. */
function SoundCheck() {
  const { t, settings } = useApp(), [open, setOpen] = useState(false), [last, setLast] = useState<Route | null>(null)
  const test = (r: Route) => { engine.setRoute(r); setLast(r); void engine.cue([60, 64, 67].map((m, i) => ({ midis: [m], at: i * 0.45, dur: 0.6, vel: 95 }))) }
  const name = { web: t('Cách 1', 'Way 1'), backup: t('Cách 2', 'Way 2') }
  return <>
    <button className="inline-flex min-h-9 items-center gap-1.5 hover:text-ink" onClick={() => setOpen(true)}><Volume2 size={15} />{t('Không nghe thấy tiếng?', 'No sound?')}</button>
    <Dialog open={open} onClose={() => setOpen(false)} title={t('Thử âm thanh', 'Sound check')}>
      <p>{t('Bấm từng cách và nghe ba nốt Đô Mi Sol. Pianora sẽ dùng cách bạn bấm sau cùng, nên hãy dừng ở cách bạn nghe thấy.', 'Press each way and listen for three notes, C E G. Pianora keeps the one you pressed last, so stop at the one you can hear.')}</p>
      <div className="mt-4 flex flex-wrap gap-2">{(['web', 'backup'] as const).map((r) => <button key={r} className={engine.route === r ? 'btn-main' : 'btn-line'} aria-pressed={engine.route === r} onClick={() => test(r)}><Volume2 size={16} />{name[r]}</button>)}</div>
      {last && <p className="mt-3" role="status">{t('Đang dùng', 'Using')}: {name[engine.route]}. {engine.route === 'backup' && t('Tiếng có thể trễ hơn một chút, và chưa ghi âm được tiếng đàn của ứng dụng.', 'Sound may lag slightly, and the app piano cannot be recorded as audio.')}</p>}
      <p className="mt-3 text-sm text-mute">{t('Nếu cả hai cách đều im: bấm chuột phải vào thẻ trang này xem có bị tắt tiếng không, kiểm tra Âm lượng đàn trong Cài đặt, rồi thoát hẳn trình duyệt và mở lại.', 'If both are silent: right-click this tab to see whether it is muted, check Piano volume in Settings, then quit the browser fully and reopen it.')}</p>
      <p className="mt-3 select-text text-xs text-mute">{browser()} · {__BUILD__} · {engine.route} · {engine.ctx?.state ?? t('chưa bật', 'not started')} · {engine.ctx?.sampleRate ?? 0} Hz · {t('mẫu', 'samples')} {engine.progress}% · {t('âm lượng', 'volume')} {Math.round(settings.volume * 100)}%<br />{engine.trail.join(' · ')}</p>
      <div className="mt-5 flex justify-end"><button className="btn-line" onClick={() => setOpen(false)}>{t('Xong', 'Done')}</button></div>
    </Dialog>
  </>
}
/** Always says which input is being listened to. */
export function InputBar() {
  useKeys(); useEngine()
  const { t, settings } = useApp(), m = midiStatus, mic = micStatus
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mute">
      {m.state === 'on' && m.devices.length ? <span className="inline-flex items-center gap-1.5 text-accent"><PianoIcon size={15} />{m.devices.join(', ')}</span>
        : m.state === 'unsupported' ? <span className="inline-flex items-center gap-1.5"><PianoIcon size={15} />{t('Trình duyệt này không hỗ trợ MIDI', 'No MIDI in this browser')}</span>
        : <button className="inline-flex min-h-9 items-center gap-1.5 hover:text-ink" onClick={() => void connectMidi()}><PianoIcon size={15} />{m.state === 'denied' ? t('MIDI bị từ chối, thử lại', 'MIDI denied, retry') : m.state === 'on' ? t('Chưa thấy đàn MIDI', 'No MIDI piano found') : t('Kết nối đàn MIDI', 'Connect MIDI')}</button>}
      <button className={`inline-flex min-h-9 items-center gap-1.5 hover:text-ink ${mic.state === 'on' ? 'text-accent' : ''}`} disabled={mic.state === 'unsupported'} onClick={() => (mic.state === 'on' ? stopMic() : void startMic())}>
        {mic.state === 'on' ? <Mic size={15} /> : <MicOff size={15} />}{mic.state === 'on' ? `${t('Đang nghe', 'Listening')}${mic.note !== null ? `: ${displayPc(fromMidi(mic.note), settings.naming)}${Math.floor(mic.note / 12) - 1}` : ''}` : mic.state === 'denied' ? t('Micro bị từ chối', 'Microphone denied') : mic.state === 'unsupported' ? t('Không có micro', 'No microphone') : t('Dùng micro', 'Use microphone')}
      </button>
      <span className="hidden items-center gap-1.5 md:inline-flex"><Keyboard size={15} />{t('Chuột và phím máy tính luôn bật', 'Mouse and computer keys always on')}</span>
      <SoundCheck />
      {engine.state === 'loading' && <span role="status">{t('Đang tải âm thanh', 'Loading sound')} {engine.progress}%</span>}
      {engine.state === 'error' && <button className="text-bad" onClick={() => void engine.start()}>{t('Không tải được âm thanh đàn, thử lại', 'Piano sound failed, retry')}</button>}
      {engine.silent && <button className="text-bad underline" onClick={() => void engine.start()}>{t('Trình duyệt đang tạm dừng âm thanh, bấm để bật lại', 'The browser paused the sound, tap to turn it on')}</button>}
      {settings.volume === 0 && <Link className="text-bad underline" to="/settings">{t('Âm lượng đàn đang ở mức 0', 'Piano volume is at 0')}</Link>}
      {(mic.state === 'denied' || m.state === 'denied') && <Link className="text-accent underline" to="/devices">{t('Cách cấp quyền', 'How to allow')}</Link>}
    </div>
  )
}
