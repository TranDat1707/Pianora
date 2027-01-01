/**
 * Score model and compact text notation used by lessons, songs and generators.
 *
 *   "C4:q@1 D4 E4:h | [C4 E4 G4]:w@1,3,5 | r:h F4:q. G4:e'"
 *
 * Duration codes: w h q e s, "." dotted, "3" triplet (e3). Time unit is the quarter note.
 * "~" ties a note to the next one with the same pitch; "'" is staccato.
 */
import { midiOf, parsePitch, toMidi, transposeBy, pitchName, signatureAlter, keySignature, type Pitch } from './theory.ts'

export type Hand = 'R' | 'L'
export interface ScoreDef {
  id: string
  title: string
  key?: string
  time?: string
  tempo?: number
  rh?: string
  lh?: string
  /** Chord symbols per measure, shown above the staff. */
  chords?: string
}
export interface ScoreNote {
  id: string
  midi: number
  name: string
  start: number
  dur: number
  hand: Hand
  measure: number
  finger?: number
  staccato?: boolean
}
export interface VoiceItem {
  start: number
  dur: number
  code: string
  rest: boolean
  /** Names, ids are parallel arrays. Tied continuations reuse the first note's id. */
  names: string[]
  ids: string[]
  fingers: number[]
  staccato: boolean
  tied: boolean
}
export interface Score {
  id: string
  title: string
  key: string
  time: [number, number]
  tempo: number
  measureLen: number
  measures: number
  length: number
  notes: ScoreNote[]
  voices: { R: VoiceItem[][]; L: VoiceItem[][] }
  hands: Hand[]
  chords: string[]
}

const BASE: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 }
export const r6 = (n: number) => Math.round(n * 1e6) / 1e6
export function durOf(code: string): number {
  const m = /^([whqest])(\.?)(3?)$/.exec(code)
  if (!m) throw new Error(`Invalid duration "${code}"`)
  return BASE[m[1]!]! * (m[2] ? 1.5 : 1) * (m[3] ? 2 / 3 : 1)
}
export const DUR_CODES = ['w.', 'w', 'h.', 'h', 'q.', 'q', 'e.', 'e', 'q3', 'e3', 's', 't']
/** Split a length into notatable values, longest first. Returns null when impossible. */
export function splitDuration(len: number): string[] | null {
  const out: string[] = []
  let left = r6(len)
  while (left > 1e-4) {
    const c = DUR_CODES.find((x) => durOf(x) <= left + 1e-4)
    if (!c) return null
    out.push(c)
    left = r6(left - durOf(c))
  }
  return out
}

export function parseTime(t: string): [number, number] {
  const m = /^(\d+)\/(2|4|8|16)$/.exec(t)
  if (!m || +m[1]! < 1) throw new Error(`Invalid time signature "${t}"`)
  return [+m[1]!, +m[2]!]
}
export const measureLength = ([n, d]: [number, number]) => (n * 4) / d
/** Length of one felt beat in quarter notes: dotted quarter in 6/8, 9/8, 12/8. */
export const beatLength = ([n, d]: [number, number]) => (d === 8 && n % 3 === 0 && n > 3 ? 1.5 : 4 / d)

function parseVoice(src: string, hand: Hand, mlen: number, id: string) {
  const bars: VoiceItem[][] = []
  const notes: ScoreNote[] = []
  let code = 'q'
  let tie = new Map<string, ScoreNote>()
  const parts = src.trim().replace(/\|\s*$/, '').split('|')
  parts.forEach((bar, mi) => {
    const items: VoiceItem[] = []
    let t = 0
    for (const tok of bar.match(/\[[^\]]*\][^\s]*|[^\s]+/g) ?? []) {
      const m = /^(\[[^\]]*\]|[A-Ga-g][#bx]*-?\d|r)(?::([whqest]\.?3?))?(?:@([\d,]+))?('?)(~?)$/.exec(tok)
      if (!m) throw new Error(`${id}: cannot read "${tok}" (${hand}, measure ${mi + 1})`)
      if (m[2]) code = m[2]
      const dur = durOf(code)
      const rest = m[1] === 'r'
      const names = rest ? [] : (m[1]!.startsWith('[') ? m[1]!.slice(1, -1).trim().split(/\s+/) : [m[1]!]).map((n) => pitchName(parsePitch(n)))
      const fingers = m[3] ? m[3].split(',').map(Number) : []
      if (fingers.some((f) => f < 1 || f > 5)) throw new Error(`${id}: finger out of range in "${tok}"`)
      const next = new Map<string, ScoreNote>()
      const ids = names.map((n, i) => {
        const held = tie.get(n)
        const note: ScoreNote = held ?? {
          id: `${hand}${mi}-${items.length}-${i}`, midi: midiOf(n), name: n, start: r6(mi * mlen + t), dur: 0, hand, measure: mi,
          ...(fingers[i] ? { finger: fingers[i] } : {}), ...(m[4] ? { staccato: true } : {}),
        }
        if (!held) notes.push(note)
        note.dur = r6(note.dur + dur)
        if (m[5]) next.set(n, note)
        return note.id
      })
      tie = next
      items.push({ start: r6(mi * mlen + t), dur, code, rest, names, ids, fingers, staccato: !!m[4], tied: !!m[5] })
      t += dur
    }
    if (Math.abs(t - mlen) > 1e-3) throw new Error(`${id}: ${hand} measure ${mi + 1} has ${r6(t)} beats, expected ${mlen}`)
    bars.push(items)
  })
  return { bars, notes }
}

export function parseScore(def: ScoreDef): Score {
  const time = parseTime(def.time ?? '4/4')
  const mlen = measureLength(time)
  const key = def.key ?? 'C'
  keySignature(key)
  const R = def.rh ? parseVoice(def.rh, 'R', mlen, def.id) : { bars: [], notes: [] }
  const L = def.lh ? parseVoice(def.lh, 'L', mlen, def.id) : { bars: [], notes: [] }
  const measures = Math.max(R.bars.length, L.bars.length)
  if (!measures) throw new Error(`${def.id}: empty score`)
  if (R.bars.length && L.bars.length && R.bars.length !== L.bars.length)
    throw new Error(`${def.id}: hands have ${R.bars.length} and ${L.bars.length} measures`)
  const notes = [...R.notes, ...L.notes].sort((a, b) => a.start - b.start || a.midi - b.midi)
  if (notes.some((n) => n.midi < 21 || n.midi > 108)) throw new Error(`${def.id}: note outside the 88 keys`)
  return {
    id: def.id, title: def.title, key, time, tempo: def.tempo ?? 80, measureLen: mlen, measures, length: measures * mlen, notes,
    voices: { R: R.bars, L: L.bars },
    hands: [...(R.bars.length ? ['R' as const] : []), ...(L.bars.length ? ['L' as const] : [])],
    chords: def.chords ? def.chords.split('|').map((s) => s.trim()) : [],
  }
}

/** Notes grouped by onset: what must be pressed together. */
export interface Step { start: number; notes: ScoreNote[] }
export function stepsOf(notes: ScoreNote[]): Step[] {
  const out: Step[] = []
  for (const n of [...notes].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1)
    if (last && Math.abs(last.start - n.start) < 1e-3) last.notes.push(n)
    else out.push({ start: n.start, notes: [n] })
  }
  return out
}

/** Transpose a whole definition while keeping correct spelling. */
export function transposeDef(def: ScoreDef, steps: number, semitones: number, key: string): ScoreDef {
  const mv = (s?: string) => s?.replace(/([A-G](?:##|#|bb|b|x)?)(-?\d)/g, (x) => {
    const p = transposeBy(parsePitch(x), steps, semitones)
    return pitchName(simplify(p))
  })
  const out: ScoreDef = { ...def, id: `${def.id}-${key}`, key }
  if (def.rh) out.rh = mv(def.rh)!
  if (def.lh) out.lh = mv(def.lh)!
  delete out.chords
  return out
}
/** Respell only when a note would need more than a double accidental. */
function simplify(p: Pitch): Pitch {
  if (Math.abs(p.alter) <= 2) return p
  const q = transposeBy(p, p.alter > 0 ? 1 : -1, 0)
  return { ...q, alter: toMidi(p) - toMidi({ ...q, alter: 0 }) }
}

/** Which accidental must be printed, following the key signature and measure rule. */
export function accidentals(items: VoiceItem[], key: string): (string | null)[][] {
  const sig = keySignature(key)
  const state = new Map<string, number>()
  const held = new Set<string>()
  return items.map((it) => it.names.map((n, i) => {
    const p = parsePitch(n)
    const k = p.letter + p.octave
    const cur = state.get(k) ?? signatureAlter(sig, p.letter)
    const isContinuation = held.has(it.ids[i]!)
    held.add(it.ids[i]!)
    if (cur === p.alter || isContinuation) return null
    state.set(k, p.alter)
    return p.alter === 0 ? 'n' : p.alter > 0 ? '#'.repeat(p.alter) : 'b'.repeat(-p.alter)
  }))
}

export interface PhysicalIssue { measure: number; problem: string }
/** Conservative playability check used by tests and the content validator. */
export function checkPlayable(s: Score, maxSpan = 12): PhysicalIssue[] {
  const out: PhysicalIssue[] = []
  for (const hand of ['R', 'L'] as Hand[])
    for (const st of stepsOf(s.notes.filter((n) => n.hand === hand))) {
      const ms = st.notes.map((n) => n.midi)
      const span = Math.max(...ms) - Math.min(...ms)
      if (span > maxSpan) out.push({ measure: st.notes[0]!.measure + 1, problem: `${hand} span ${span} semitones` })
      if (ms.length > 5) out.push({ measure: st.notes[0]!.measure + 1, problem: `${hand} plays ${ms.length} notes at once` })
      const fs = st.notes.map((n) => n.finger).filter(Boolean)
      if (new Set(fs).size !== fs.length) out.push({ measure: st.notes[0]!.measure + 1, problem: `${hand} uses one finger twice` })
    }
  return out
}
