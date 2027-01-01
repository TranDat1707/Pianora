/** Deterministic random numbers, so each generated exercise can be replayed from its seed. */
export interface Rng { next(): number; int(min: number, max: number): number; pick<T>(a: readonly T[]): T; shuffle<T>(a: readonly T[]): T[]; weighted<T>(a: readonly (readonly [T, number])[]): T }
export function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
export function rng(seed: number | string): Rng {
  let a = typeof seed === 'string' ? hashSeed(seed) : seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  return {
    next, int,
    pick: (arr) => arr[int(0, arr.length - 1)]!,
    shuffle: (arr) => { const o = [...arr]; for (let i = o.length - 1; i > 0; i--) { const j = int(0, i); [o[i], o[j]] = [o[j]!, o[i]!] } return o },
    weighted: (arr) => { let x = next() * arr.reduce((s, [, w]) => s + w, 0); for (const [v, w] of arr) { x -= w; if (x < 0) return v } return arr.at(-1)![0] },
  }
}
