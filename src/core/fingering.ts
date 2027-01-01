import type { Hand } from './score.ts'
/** Standard scale fingerings. cycle = 7 notes of an inner octave; start/top override the ends. */
interface F { start?: number; cycle: number[]; top: number }
const R_C: F = { cycle: [1, 2, 3, 1, 2, 3, 4], top: 5 }
const R_F: F = { cycle: [1, 2, 3, 4, 1, 2, 3], top: 4 }
const L_C: F = { start: 5, cycle: [1, 4, 3, 2, 1, 3, 2], top: 1 }
const L_B: F = { start: 4, cycle: [1, 3, 2, 1, 4, 3, 2], top: 1 }
const L_FLAT: F = { cycle: [3, 2, 1, 4, 3, 2, 1], top: 3 }
const L_FS: F = { cycle: [4, 3, 2, 1, 3, 2, 1], top: 4 }
const R_AB: F = { cycle: [3, 4, 1, 2, 3, 1, 2], top: 3 }
const R_EB: F = { cycle: [3, 1, 2, 3, 4, 1, 2], top: 3 }
const MAJOR: Record<string, [F, F]> = {
  C: [R_C, L_C], G: [R_C, L_C], D: [R_C, L_C], A: [R_C, L_C], E: [R_C, L_C], F: [R_F, L_C], B: [R_C, L_B],
  Bb: [{ cycle: [4, 1, 2, 3, 1, 2, 3], top: 4 }, L_FLAT], Eb: [R_EB, L_FLAT], Ab: [R_AB, L_FLAT],
  Db: [{ cycle: [2, 3, 1, 2, 3, 4, 1], top: 2 }, L_FLAT],
  'F#': [{ cycle: [2, 3, 4, 1, 2, 3, 1], top: 2 }, L_FS], Gb: [{ cycle: [2, 3, 4, 1, 2, 3, 1], top: 2 }, L_FS],
}
const MINOR: Record<string, [F, F]> = {
  A: [R_C, L_C], E: [R_C, L_C], D: [R_C, L_C], G: [R_C, L_C], C: [R_C, L_C], B: [R_C, L_B], F: [R_F, L_C],
  'F#': [R_AB, L_FS], 'C#': [R_AB, L_FLAT], 'G#': [R_AB, L_FLAT],
  'D#': [R_EB, { cycle: [2, 1, 4, 3, 2, 1, 3], top: 2 }], Eb: [R_EB, { cycle: [2, 1, 4, 3, 2, 1, 3], top: 2 }],
  Bb: [{ start: 2, cycle: [4, 1, 2, 3, 1, 2, 3], top: 4 }, { cycle: [2, 1, 3, 2, 1, 4, 3], top: 2 }],
}
export function scaleFingering(tonic: string, scale: string, hand: Hand, octaves: number): number[] | null {
  const table = scale === 'major' ? MAJOR : scale === 'minor' || scale === 'harmonic' ? MINOR : null
  // the natural 7th (F#) would put the left thumb on a black key; no verified fingering, so show none
  if (tonic === 'G#' && scale === 'minor' && hand === 'L') return null
  const f = table?.[tonic]?.[hand === 'R' ? 0 : 1]
  if (!f) return null
  const out = Array.from({ length: octaves * 7 }, (_, i) => f.cycle[i % 7]!)
  if (f.start) out[0] = f.start
  return [...out, f.top]
}
/** Root-position arpeggios starting on a white key. Others return null rather than a guess. */
export function arpeggioFingering(tonic: string, minor: boolean, hand: Hand, octaves: number): number[] | null {
  if (tonic.length > 1) return null
  if (hand === 'R') return [...Array.from({ length: octaves * 3 }, (_, i) => [1, 2, 3][i % 3]!), 5]
  const second = !minor && ['D', 'A', 'E', 'B'].includes(tonic) ? 3 : 4
  const out = Array.from({ length: octaves * 3 }, (_, i) => [1, second, 2][i % 3]!)
  out[0] = 5
  return [...out, 1]
}
export function triadFingering(inversion: number, hand: Hand): number[] {
  if (hand === 'R') return inversion === 1 ? [1, 2, 5] : [1, 3, 5]
  return inversion === 2 ? [5, 2, 1] : [5, 3, 1]
}
