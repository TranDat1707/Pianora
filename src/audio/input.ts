/** One event stream for every way of playing: touch, mouse, computer keyboard, MIDI and microphone. */
import { engine } from './engine.ts'
import { createTracker, rmsOf, yin } from '../core/pitch.ts'
import type { InputSource } from '../core/scoring.ts'

export interface NoteInput { type: 'on' | 'off'; midi: number; vel: number; at: number; source: InputSource; confidence: number }
type L = (e: NoteInput) => void
const subs = new Set<L>()
export const onNote = (f: L) => { subs.add(f); return () => { subs.delete(f) } }
export const down = new Set<number>()
const viewers = new Set<() => void>()
let version = 0
export const watchKeys = (f: () => void) => { viewers.add(f); return () => { viewers.delete(f) } }
export const keysVersion = () => version
const changed = () => { version++; viewers.forEach((f) => f()) }

/** Correction in seconds per source, set from Settings. */
export const latency: Record<InputSource, number> = { touch: 0, keyboard: 0, midi: 0, mic: 0 }
export const inputOptions = { echoMidi: true }

export function press(midi: number, vel: number, source: InputSource, opt: { sound?: boolean; confidence?: number; ago?: number } = {}) {
  if (midi < 21 || midi > 108) return
  if (opt.sound !== false) engine.noteOn(midi, vel)
  down.add(midi); changed()
  // learners play along with what they hear, which is later than the audio clock by the output latency
  const at = engine.now - (opt.ago ?? 0) - latency[source] - engine.outputLatency
  subs.forEach((f) => f({ type: 'on', midi, vel, at, source, confidence: opt.confidence ?? 1 }))
}
export function lift(midi: number, source: InputSource, sound = true) {
  if (!down.delete(midi)) return
  if (sound) engine.noteOff(midi)
  changed()
  subs.forEach((f) => f({ type: 'off', midi, vel: 0, at: engine.now - latency[source] - engine.outputLatency, source, confidence: 1 }))
}
export function liftAll() { [...down].forEach((m) => lift(m, 'touch')) }

/* ---------- Computer keyboard ---------- */
const ROW = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon']
export const kbd = { base: 60, enabled: true }
export const keyHint = (midi: number): string | null => { const i = midi - kbd.base; return i >= 0 && i < ROW.length ? ROW[i]!.replace('Key', '').replace('Semicolon', ';') : null }
const heldKeys = new Map<string, number>()
export function shiftOctave(d: number) { kbd.base = Math.max(24, Math.min(84, kbd.base + d * 12)); changed() }
export function attachKeyboard(): () => void {
  const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return !!t.closest?.('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]') }
  const dn = (e: KeyboardEvent) => {
    if (!kbd.enabled || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return
    if (e.code === 'KeyZ') return shiftOctave(-1)
    if (e.code === 'KeyX') return shiftOctave(1)
    if (e.code === 'ShiftLeft') return engine.setPedal(true)
    const i = ROW.indexOf(e.code)
    if (i < 0) return
    heldKeys.set(e.code, kbd.base + i); press(kbd.base + i, 78, 'keyboard')
  }
  const up = (e: KeyboardEvent) => {
    if (e.code === 'ShiftLeft') engine.setPedal(false)
    const m = heldKeys.get(e.code); if (m !== undefined) { heldKeys.delete(e.code); lift(m, 'keyboard') }
  }
  const blur = () => { heldKeys.clear(); engine.setPedal(false); liftAll() }
  addEventListener('keydown', dn); addEventListener('keyup', up); addEventListener('blur', blur)
  return () => { removeEventListener('keydown', dn); removeEventListener('keyup', up); removeEventListener('blur', blur) }
}

/* ---------- MIDI ---------- */
export interface MidiStatus { state: 'unsupported' | 'idle' | 'asking' | 'denied' | 'on'; devices: string[] }
export const midiStatus: MidiStatus = { state: typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator ? 'idle' : 'unsupported', devices: [] }
/** Decodes one raw message. Exported for tests with simulated devices. */
export function handleMidi(data: ArrayLike<number>) {
  const hi = data[0]! & 0xf0, a = data[1] ?? 0, b = data[2] ?? 0
  if (hi === 0x90 && b > 0) press(a, b, 'midi', { sound: inputOptions.echoMidi })
  else if (hi === 0x80 || hi === 0x90) lift(a, 'midi', inputOptions.echoMidi)
  else if (hi === 0xb0 && a === 64) engine.setPedal(b >= 64)
}
export async function connectMidi(): Promise<void> {
  if (midiStatus.state === 'unsupported' || midiStatus.state === 'on') return
  midiStatus.state = 'asking'; changed()
  try {
    const access = await navigator.requestMIDIAccess({ sysex: false })
    const bind = () => { midiStatus.devices = []; access.inputs.forEach((i) => { if (i.state === 'connected') { midiStatus.devices.push(i.name ?? 'MIDI'); i.onmidimessage = (e) => { if (e.data) handleMidi(e.data) } } }); changed() }
    access.onstatechange = bind; midiStatus.state = 'on'; bind()
  } catch { midiStatus.state = 'denied'; changed() }
}

/* ---------- Microphone ---------- */
export interface MicStatus { state: 'unsupported' | 'idle' | 'asking' | 'denied' | 'on'; level: number; noise: number; note: number | null; cents: number; confidence: number; freq: number }
export const micStatus: MicStatus = { state: typeof navigator !== 'undefined' && 'mediaDevices' in navigator ? 'idle' : 'unsupported', level: 0, noise: 0.002, note: null, cents: 0, confidence: 0, freq: 0 }
export const micOptions = { a4: 440 }
let micStop: (() => void) | null = null
export async function startMic(): Promise<boolean> {
  if (micStatus.state === 'unsupported') return false
  if (micStop) return true
  micStatus.state = 'asking'; changed()
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }) } catch { micStatus.state = 'denied'; changed(); return false }
  const ctx = await engine.start(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser()
  an.fftSize = 4096; src.connect(an); engine.pinned = true
  const buf = new Float32Array(an.fftSize)
  let track = createTracker({ noiseFloor: micStatus.noise }), floor = micStatus.noise, last: number | null = null, n = 0
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf)
    const recent = buf.subarray(buf.length - 2048), rms = rmsOf(recent)
    if (micStatus.noise !== floor) { floor = micStatus.noise; track = createTracker({ noiseFloor: floor }) }
    const f = rms > floor * 2 ? yin(buf, ctx.sampleRate, micOptions.a4) : null
    micStatus.level = rms; micStatus.note = f ? f.midi : null; micStatus.cents = f?.cents ?? 0; micStatus.confidence = f?.confidence ?? 0; micStatus.freq = f?.freq ?? 0
    const hit = track(f, rms)
    if (hit) {
      if (last !== null) lift(last, 'mic', false)
      last = hit.midi
      press(hit.midi, Math.min(120, 40 + rms * 400), 'mic', { sound: false, confidence: hit.confidence, ago: hit.framesBack * 0.025 })
    } else if (last !== null && rms < floor * 2) { lift(last, 'mic', false); last = null }
    if (++n % 3 === 0) changed()
  }, 25)
  micStop = () => { engine.pinned = false; clearInterval(timer); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); if (last !== null) lift(last, 'mic', false); micStop = null; micStatus.state = 'idle'; micStatus.level = 0; micStatus.note = null; changed() }
  micStatus.state = 'on'; changed()
  return true
}
export const stopMic = () => micStop?.()
/** Listen to the room for two seconds and keep the 90th percentile as noise floor. */
export async function calibrateNoise(): Promise<number> {
  if (!(await startMic())) throw new Error('mic')
  const xs: number[] = []
  await new Promise<void>((ok) => { const t = setInterval(() => { xs.push(micStatus.level); if (xs.length >= 60) { clearInterval(t); ok() } }, 33) })
  xs.sort((a, b) => a - b); micStatus.noise = Math.max(0.0008, xs[Math.floor(xs.length * 0.9)]!)
  return micStatus.noise
}
