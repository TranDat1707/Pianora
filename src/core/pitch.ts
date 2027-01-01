/** Monophonic pitch detection (YIN) and a note tracker that only reports what it is reasonably sure of. */
import { freqToMidi } from './theory.ts'
export interface PitchFrame { freq: number; midi: number; cents: number; confidence: number; rms: number }

export function rmsOf(buf: Float32Array): number { let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length) }

export function yin(buf: Float32Array, sampleRate: number, a4 = 440, minF = 60, maxF = 2200, threshold = 0.15): PitchFrame | null {
  const half = Math.floor(buf.length / 2)
  const maxTau = Math.min(half - 1, Math.ceil(sampleRate / minF)), minTau = Math.max(2, Math.floor(sampleRate / maxF))
  const d = new Float32Array(maxTau + 1)
  d[0] = 1
  let sum = 0
  for (let tau = 1; tau <= maxTau; tau++) {
    let acc = 0
    for (let i = 0; i < half; i++) { const x = buf[i]! - buf[i + tau]!; acc += x * x }
    sum += acc
    d[tau] = sum === 0 ? 1 : (acc * tau) / sum
  }
  let tau = -1
  for (let t = minTau; t < maxTau; t++) if (d[t]! < threshold) { while (t + 1 < maxTau && d[t + 1]! < d[t]!) t++; tau = t; break }
  if (tau < 0) return null
  const a = d[tau - 1]!, b = d[tau]!, c = d[tau + 1]!, den = a + c - 2 * b
  const freq = sampleRate / (tau + (den === 0 ? 0 : (a - c) / (2 * den)))
  const m = freqToMidi(freq, a4), midi = Math.round(m)
  return { freq, midi, cents: Math.round((m - midi) * 100), confidence: Math.max(0, Math.min(1, 1 - b)), rms: rmsOf(buf) }
}

export interface TrackerOptions { noiseFloor: number; frames?: number; minConfidence?: number }
export interface TrackedNote { midi: number; confidence: number; rms: number; framesBack: number }
/** Call once per analysis frame. Returns a note when a new one is established. */
export function createTracker(o: TrackerOptions) {
  const need = o.frames ?? 2, minC = o.minConfidence ?? 0.75
  let cand = -1, count = 0, current = -1, conf = 0, prev = 0, silent = 0, dip = Infinity
  return (f: PitchFrame | null, rms: number): TrackedNote | null => {
    const gate = Math.max(o.noiseFloor * 3, 0.004)
    dip = Math.min(dip * 1.15, rms)
    const attack = rms > gate * 1.5 && rms > prev * 1.6 && rms > dip * 1.35
    prev = rms
    if (rms < gate) { if (++silent >= 2) { current = -1; cand = -1; count = 0 } return null }
    silent = 0
    if (attack) { current = -1; cand = -1; count = 0; dip = rms }
    if (!f || f.confidence < minC) return null
    if (f.midi === cand) { count++; conf += f.confidence } else { cand = f.midi; count = 1; conf = f.confidence }
    if (count === need && cand !== current) { current = cand; return { midi: cand, confidence: conf / count, rms, framesBack: need } }
    return null
  }
}
