/**
 * Low-latency piano sampler on plain Web Audio. Salamander Grand Piano samples (CC BY 3.0, Alexander Holm),
 * one every three semitones, pitch-shifted by at most one and a half semitones.
 */
import { midiToFreq } from '../core/theory.ts'
import { BackupPiano, type Sounding } from './backup.ts'
import type { Cue } from '../core/exercise.ts'

const ROOTS = Array.from({ length: 30 }, (_, i) => 21 + i * 3)
const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B']
const fileOf = (m: number) => `${import.meta.env.BASE_URL}samples/${NAMES[m % 12]}${Math.floor(m / 12) - 1}.mp3`

export type LoadState = 'idle' | 'loading' | 'ready' | 'error'
export type Route = 'web' | 'backup'
const ROUTE = 'pianora-sound-route'
const saved = (): Route => { try { return localStorage.getItem(ROUTE) === 'backup' ? 'backup' : 'web' } catch { return 'web' } }
/** Safari on Mac and every browser on iPhone: a context can keep saying "running" and stay silent after a pause. */
const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent)
interface Voice { gain: GainNode; src: AudioScheduledSourceNode; at: number }

class PianoEngine {
  ctx: AudioContext | null = null
  state: LoadState = 'idle'
  progress = 0
  pedal = false
  private master!: GainNode
  private click!: GainNode
  private buffers = new Map<number, AudioBuffer>()
  private held = new Map<number, Voice[]>()
  private sustained = new Set<number>()
  private scheduled = new Set<Voice>()
  private volume = 0.8
  private listeners = new Set<() => void>()
  private waiting = new Map<number, { vel: number; at: number; up?: boolean }>()
  private watching = false
  private troubles = 0
  /** Added to the context's own clock, so that `now` never jumps back when a context is replaced. */
  private base = 0
  private altBase = 0
  private stale = false
  /** `now` at which the last planned sound ends. */
  private quietAt = 0
  /** Set while the microphone is attached to the current context. */
  pinned = false
  /** What happened to the sound lately, shown in the sound check. Never leaves this device. */
  readonly trail: string[] = []
  private note(x: string) { this.trail.push(`${new Date().toTimeString().slice(0, 8)} ${x}`); if (this.trail.length > 12) this.trail.shift() }
  /** 'backup' plays through audio elements. Chosen by the learner, or after Web Audio failed twice. */
  route: Route = saved()
  private backup = new BackupPiano()
  private alt = new Map<number, Sounding>()
  private timers = new Map<ReturnType<typeof setTimeout>, Sounding | null>()
  recordTap: MediaStreamAudioDestinationNode | null = null

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  snapshot = () => `${this.state}:${this.progress}:${this.silent}:${this.pedal}:${this.route}`
  /** The browser has paused, closed or never allowed our sound. */
  get silent() { return this.route === 'web' && !!this.ctx && this.ctx.state !== 'running' }
  /** Sound has been allowed and can start without another click. */
  get live() { return !!this.ctx && !this.silent }
  setRoute(r: Route, remember = true) {
    this.stopAll(); const n = this.now; this.route = r; this.troubles = 0; this.note(`route ${r}`)
    if (remember) try { localStorage.setItem(ROUTE, r) } catch { /* private mode */ }
    if (r === 'backup') { this.altBase = n - performance.now() / 1000; this.backup.unlock() } else { this.build(); this.base = n }
    this.emit()
  }
  /** Web Audio gave no sound: first try a fresh context, then fall back for this visit. */
  private trouble() {
    if (this.route !== 'web' || navigator.userActivation?.hasBeenActive === false) return
    if (this.troubles++ === 0) { this.build(); void this.start() } else this.setRoute('backup', false)
  }
  private emit() { this.listeners.forEach((f) => f()) }

  private build() {
    const old = this.ctx, ctx = new AudioContext({ latencyHint: 'interactive' })
    if (this.route === 'web') this.base = this.now
    this.stale = false; this.note('new context')
    this.ctx = ctx
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14; comp.ratio.value = 4
    this.master = ctx.createGain(); this.master.gain.value = this.volume
    this.click = ctx.createGain(); this.click.gain.value = 0.6
    this.master.connect(comp); comp.connect(ctx.destination); this.click.connect(ctx.destination)
    this.held.clear(); this.sustained.clear(); this.scheduled.clear(); this.recordTap = null
    ctx.onstatechange = () => { if (this.ctx === ctx) { this.note(ctx.state); this.emit() } }
    if (old && old.state !== 'closed') void old.close().catch(() => {})
  }
  /**
   * Makes sure sound can come out. Browsers pause or close audio after sleep, an interruption or a change of
   * speakers, so every key press, click and return to the page comes through here, not only the first one.
   */
  async start(): Promise<AudioContext> {
    if (!this.ctx || (this.ctx.state as string) === 'closed' || this.tired) this.build()
    const ctx = this.ctx!
    if (this.route === 'backup') this.backup.unlock()
    if (this.state === 'idle' || this.state === 'error') void this.load()
    if (ctx.state !== 'running' && this.route === 'web') {
      // without a user gesture resume() may stay pending for ever, so never wait long for it
      await Promise.race([ctx.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 2000))])
    }
    return this.ctx!
  }
  /** Away from the page, or quiet for long, on WebKit: use a new context for the next sound instead of trusting the old one. */
  private get tired() {
    return WEBKIT && this.route === 'web' && !!this.ctx && !this.pinned && !this.recordTap && !this.held.size && (this.stale || this.now > this.quietAt + 45)
  }
  away = (why: string) => { if (this.ctx) { this.stale = true; this.note(why) } }
  /** Wake existing audio from any gesture. Does nothing before sound was first used. */
  wake = () => { if (this.silent || this.tired) void this.start(); else if (this.route === 'backup') this.backup.unlock() }
  /** Some systems report "running" while the clock stands still, for example after the output device vanished. */
  private watchClock() {
    const ctx = this.ctx!, t = ctx.currentTime
    if (this.watching) return
    this.watching = true
    setTimeout(() => {
      this.watching = false
      if (this.ctx !== ctx || ctx.state !== 'running') return
      if (ctx.currentTime === t) this.trouble(); else this.troubles = 0
    }, 1200)
  }
  get now() { return this.route === 'backup' ? performance.now() / 1000 + this.altBase : this.ctx ? this.ctx.currentTime + this.base : 0 }
  get outputLatency() { return this.route === 'web' && this.ctx ? (this.ctx.outputLatency || this.ctx.baseLatency || 0) : 0 }
  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02) }

  private async load() {
    this.state = 'loading'; this.progress = 0; this.emit()
    // middle of the keyboard first, so the first lesson is playable quickly
    const order = [...ROOTS].sort((a, b) => Math.abs(a - 60) - Math.abs(b - 60))
    let failed = 0, done = 0
    const worker = async () => {
      for (let m = order.shift(); m !== undefined; m = order.shift()) {
        try { const r = await fetch(fileOf(m)); if (!r.ok) throw new Error(String(r.status)); const b = await r.blob(); this.backup.add(m, b)
          const data = await b.arrayBuffer(), slow = new Promise<never>((_, no) => setTimeout(() => no(new Error('decode')), 8000))
          this.buffers.set(m, await Promise.race([this.ctx!.decodeAudioData(data), slow])) } catch { failed++ }
        this.progress = Math.round((++done / ROOTS.length) * 100); this.emit()
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()])
    this.state = failed > 10 ? 'error' : 'ready'; this.emit()
  }

  private voice(midi: number, vel: number, when: number): Voice {
    const ctx = this.ctx!, gain = ctx.createGain(), v = Math.max(0.05, Math.min(1, vel / 127))
    let src: AudioScheduledSourceNode, root: number | undefined
    for (const r of this.buffers.keys()) if (root === undefined || Math.abs(r - midi) < Math.abs(root - midi)) root = r
    if (root !== undefined && Math.abs(root - midi) <= 6) {
      const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter()
      s.buffer = this.buffers.get(root)!; s.playbackRate.value = 2 ** ((midi - root) / 12)
      lp.type = 'lowpass'; lp.frequency.value = 900 + 15000 * v ** 1.4 // softer touch, darker tone
      s.connect(lp); lp.connect(gain); src = s
      gain.gain.setValueAtTime(0.15 + 1.1 * v ** 1.5, when)
    } else { // simple tone until samples arrive
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = midiToFreq(midi); o.connect(gain); src = o
      gain.gain.setValueAtTime(0.0001, when); gain.gain.linearRampToValueAtTime(0.35 * v, when + 0.008); gain.gain.exponentialRampToValueAtTime(0.001, when + 2.5)
    }
    gain.connect(this.master); src.start(when)
    if (src instanceof OscillatorNode) src.stop(when + 2.6) // stop() is only legal after start()
    return { gain, src, at: when }
  }
  private release(v: Voice, when: number) {
    const t = Math.max(when, this.ctx!.currentTime, v.at + 0.12) // a trackpad tap is too short to hear otherwise
    v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, 0.09)
    try { v.src.stop(t + 0.7) } catch { /* already stopped */ }
  }
  noteOn(midi: number, vel = 80) {
    if (this.route === 'backup') {
      if (this.state === 'idle') void this.start()
      this.sustained.delete(midi); this.alt.get(midi)?.stop(); this.alt.set(midi, this.backup.note(midi, vel, this.volume))
      return
    }
    const first = !this.ctx
    if (first || this.silent || this.tired) {
      const woke = this.start() // creates the context at once, so the very first key already sounds
      if (!first) { // paused: play the key as soon as sound is back, but drop keys that are long gone
        this.waiting.set(midi, { vel, at: Date.now() })
        void woke.then(() => {
          const w = this.waiting.get(midi)
          this.waiting.delete(midi)
          if (this.silent) return this.trouble()
          if (!w || Date.now() - w.at > 2200) return
          this.noteOn(midi, w.vel)
          if (w.up) setTimeout(() => this.noteOff(midi), 200)
        })
        return
      }
    }
    this.watchClock()
    this.sustained.delete(midi)
    this.held.get(midi)?.forEach((v) => this.release(v, this.ctx!.currentTime))
    this.held.set(midi, [this.voice(midi, vel, this.ctx!.currentTime)]); this.quietAt = Math.max(this.quietAt, this.now)
  }
  noteOff(midi: number) {
    if (!this.ctx) return
    const w = this.waiting.get(midi)
    if (w) { w.up = true; return }
    if (this.pedal) { this.sustained.add(midi); return }
    this.alt.get(midi)?.stop(); this.alt.delete(midi)
    this.held.get(midi)?.forEach((v) => this.release(v, this.ctx!.currentTime)); this.held.delete(midi)
  }
  setPedal(down: boolean) {
    this.pedal = down
    if (!down) { const s = [...this.sustained]; this.sustained.clear(); s.forEach((m) => this.noteOff(m)) }
    this.emit()
  }
  private later(when: number, f: () => null, s: Sounding | null = null) {
    const id = setTimeout(() => { this.timers.delete(id); f() }, Math.max(0, (when - this.now) * 1000)); this.timers.set(id, s)
  }
  /** Scheduled playback, e.g. demonstrations. */
  play(midi: number, when: number, dur: number, vel = 72) {
    if (this.route === 'backup') return this.later(when, () => { const s = this.backup.note(midi, vel, this.volume); this.later(when + dur, () => { s.stop(); return null }, s); return null })
    const at = when - this.base, v = this.voice(midi, vel, Math.max(at, this.ctx!.currentTime)); this.quietAt = Math.max(this.quietAt, when + dur)
    this.release(v, at + dur); this.scheduled.add(v)
    v.src.onended = () => this.scheduled.delete(v)
  }
  tick(when: number, accent: 0 | 1 | 2) {
    if (this.route === 'backup') return this.later(when, () => { this.backup.tick(accent); return null })
    this.quietAt = Math.max(this.quietAt, when); when -= this.base
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = accent === 2 ? 1760 : accent === 1 ? 1175 : 880
    g.gain.setValueAtTime(accent === 0 ? 0.18 : 0.5, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.05)
    o.connect(g); g.connect(this.click); o.start(when); o.stop(when + 0.06)
  }
  stopAll() {
    this.timers.forEach((s, id) => { clearTimeout(id); s?.stop() }); this.timers.clear(); this.alt.forEach((s) => s.stop()); this.alt.clear()
    if (!this.ctx) return
    for (const v of this.scheduled) { v.gain.gain.cancelScheduledValues(0); v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); try { v.src.stop(this.ctx!.currentTime + 0.2) } catch { /* not started */ } }
    this.quietAt = Math.min(this.quietAt, this.now)
    this.scheduled.clear(); [...this.held.keys()].forEach((m) => { this.sustained.delete(m); this.held.get(m)?.forEach((v) => this.release(v, this.ctx!.currentTime)); this.held.delete(m) })
  }
  /** Plays a cue and resolves with its length in seconds. */
  async cue(c: Cue[]): Promise<number> {
    this.stopAll(); await this.start()
    const t0 = this.now + 0.08
    for (const x of c) for (const m of x.midis) this.play(m, t0 + x.at, x.dur, x.vel ?? 78)
    return Math.max(0, ...c.map((x) => x.at + x.dur)) + 0.3
  }
  /** Stream of the app's own piano sound, for recording. */
  tapStream(): MediaStream { if (this.route === 'backup') throw new Error('backup sound route'); this.recordTap ??= this.ctx!.createMediaStreamDestination(); this.master.connect(this.recordTap); return this.recordTap.stream }
}
export const engine = new PianoEngine()
if (typeof document !== 'undefined') {
  for (const e of ['pointerdown', 'pointerup', 'click', 'keydown'] as const) addEventListener(e, engine.wake, { passive: true, capture: true })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { engine.away('back to tab'); engine.wake() } })
  addEventListener('pageshow', (e) => { if (e.persisted) engine.away('back to page') })
  addEventListener('blur', () => engine.away('left window')) // Safari on Mac goes silent after a visit to another app
}
