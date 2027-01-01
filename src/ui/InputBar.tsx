import { Mic, MicOff, Piano as PianoIcon, Keyboard } from 'lucide-react'
import { Link } from 'react-router-dom'
import { connectMidi, micStatus, midiStatus, startMic, stopMic } from '../audio/input.ts'
import { displayPc, fromMidi } from '../core/theory.ts'
import { useApp, useEngine, useKeys } from './app.tsx'
import { engine } from '../audio/engine.ts'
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
      {engine.state === 'loading' && <span role="status">{t('Đang tải âm thanh', 'Loading sound')} {engine.progress}%</span>}
      {engine.state === 'error' && <button className="text-bad" onClick={() => void engine.start()}>{t('Không tải được âm thanh đàn, thử lại', 'Piano sound failed, retry')}</button>}
      {engine.silent && <button className="text-bad underline" onClick={() => void engine.start()}>{t('Trình duyệt đang tạm dừng âm thanh, bấm để bật lại', 'The browser paused the sound, tap to turn it on')}</button>}
      {settings.volume === 0 && <Link className="text-bad underline" to="/settings">{t('Âm lượng đàn đang ở mức 0', 'Piano volume is at 0')}</Link>}
      {(mic.state === 'denied' || m.state === 'denied') && <Link className="text-accent underline" to="/devices">{t('Cách cấp quyền', 'How to allow')}</Link>}
    </div>
  )
}
