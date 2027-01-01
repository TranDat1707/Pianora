/**
 * Plays notes through ordinary audio elements, the way a video page does. Used when the browser's Web Audio output
 * is stuck: Safari can play videos while every AudioContext on the machine stays silent.
 */
export interface Sounding { stop: () => void }
const wav = (freq: number, sec: number): string => {
  const rate = 22050, n = Math.round(rate * sec), b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o: number, x: string) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
  s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, freq ? 24000 * Math.sin((2 * Math.PI * freq * i) / rate) * Math.exp((-5 * i) / n) : 0, true)
  return URL.createObjectURL(new Blob([b.buffer as ArrayBuffer], { type: 'audio/wav' }))
}
interface Slot { el: HTMLAudioElement; src: string; free: boolean; since: number; id: number }
export class BackupPiano {
  private urls = new Map<number, string>()
  private made = new Map<number, string>()
  private slots: Slot[] = []
  private unlocked = false
  add(root: number, data: Blob) { if (!this.urls.has(root)) this.urls.set(root, URL.createObjectURL(data)) }
  private tone(freq: number, sec: number) { let u = this.made.get(freq); if (!u) this.made.set(freq, (u = wav(freq, sec))); return u }
  /** Browsers allow sound per element, so each one is started once, silently, during a real click or key press. */
  unlock() {
    if (!this.slots.length) this.slots = Array.from({ length: 20 }, () => { const el = new Audio(); el.preservesPitch = false; el.preload = 'auto'; return { el, src: '', free: true, since: 0, id: 0 } })
    if (this.unlocked || navigator.userActivation?.isActive === false) return
    this.unlocked = true
    const quiet = this.tone(0, 0.05)
    for (const s of this.slots) if (s.free) { s.src = s.el.src = quiet; s.el.play().catch((e: Error) => { if (e.name === 'NotAllowedError') this.unlocked = false }) }
  }
  private begin(src: string, volume: number, rate: number): Sounding {
    this.unlock()
    const free = this.slots.filter((s) => s.free), s = free.find((x) => x.src === src) ?? free[0] ?? [...this.slots].sort((a, b) => a.since - b.since)[0]!
    const id = ++s.id, { el } = s
    s.free = false; s.since = performance.now()
    if (s.src !== src) s.src = el.src = src; else el.currentTime = 0
    el.volume = Math.max(0, Math.min(1, volume)); el.playbackRate = rate; el.onended = () => { if (s.id === id) s.free = true }
    el.play().catch(() => { if (s.id === id) s.free = true })
    return { stop: () => {
      const from = el.volume, t0 = performance.now(), iv = setInterval(() => {
        if (s.id !== id) return clearInterval(iv)
        const k = 1 - (performance.now() - t0) / 220
        if (k > 0) el.volume = from * k; else { clearInterval(iv); el.pause(); s.free = true }
      }, 16)
    } }
  }
  note(midi: number, vel: number, volume: number): Sounding {
    let root: number | undefined
    for (const r of this.urls.keys()) if (root === undefined || Math.abs(r - midi) < Math.abs(root - midi)) root = r
    const v = Math.max(0.05, Math.min(1, vel / 127)), level = volume * (0.15 + 0.85 * v ** 1.3)
    if (root !== undefined && Math.abs(root - midi) <= 6) return this.begin(this.urls.get(root)!, level, 2 ** ((midi - root) / 12))
    return this.begin(this.tone(440 * 2 ** ((midi - 69) / 12), 1.5), level * 0.5, 1)
  }
  tick(accent: 0 | 1 | 2) { this.begin(this.tone(accent === 2 ? 1760 : accent === 1 ? 1175 : 880, 0.05), accent === 0 ? 0.2 : 0.5, 1) }
}
