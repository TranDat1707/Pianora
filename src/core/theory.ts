/**
 * Music theory primitives. Pitches keep their spelling (letter + accidental),
 * because C# and Db are the same key but not the same note on paper.
 */
export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'
export interface Pitch { letter: Letter; alter: number; octave: number }
export interface PitchClass { letter: Letter; alter: number }

export const LETTERS: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const SEMI: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const SOLFEGE: Record<Letter, string> = { C: 'Đô', D: 'Rê', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }
export const mod = (n: number, m: number) => ((n % m) + m) % m

const altToText = (a: number) => (a > 0 ? '#'.repeat(a) : 'b'.repeat(-a))

export function parsePitchClass(s: string): PitchClass {
  const m = /^([A-Ga-g])(##|#|bb|b|x)?$/.exec(s.trim())
  if (!m) throw new Error(`Invalid pitch class: "${s}"`)
  const acc = m[2] ?? ''
  return {
    letter: m[1]!.toUpperCase() as Letter,
    alter: acc === 'x' ? 2 : acc.startsWith('#') ? acc.length : -acc.length,
  }
}
export function parsePitch(s: string): Pitch {
  const m = /^([A-Ga-g](?:##|#|bb|b|x)?)(-?\d)$/.exec(s.trim())
  if (!m) throw new Error(`Invalid pitch: "${s}"`)
  return { ...parsePitchClass(m[1]!), octave: Number(m[2]) }
}
export const pcName = (p: PitchClass) => p.letter + altToText(p.alter)
export const pitchName = (p: Pitch) => pcName(p) + p.octave
export const toMidi = (p: Pitch) => (p.octave + 1) * 12 + SEMI[p.letter] + p.alter
export const midiOf = (s: string) => toMidi(parsePitch(s))
export const chroma = (p: PitchClass) => mod(SEMI[p.letter] + p.alter, 12)

/** Pretty label with real accidentals, e.g. "F♯4". */
export const pretty = (s: string) => s.replace(/bb/g, '𝄫').replace(/##/g, '𝄪').replace(/#/g, '♯').replace(/(?<=[A-G])b/g, '♭')

export type NamingStyle = 'intl' | 'vi'
export function displayPc(p: PitchClass, style: NamingStyle = 'intl'): string {
  if (style === 'intl') return pretty(pcName(p))
  const acc = ({ '-2': ' giáng kép', '-1': ' giáng', 0: '', 1: ' thăng', 2: ' thăng kép' } as Record<string, string>)[String(p.alter)] ?? ''
  return SOLFEGE[p.letter] + acc
}

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
export function fromMidi(midi: number, flats = false): Pitch {
  const pc = parsePitchClass((flats ? FLAT_NAMES : SHARP_NAMES)[mod(midi, 12)]!)
  return { ...pc, octave: Math.floor(midi / 12) - 1 }
}
export const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(mod(midi, 12))
export const midiToFreq = (m: number, a4 = 440) => a4 * 2 ** ((m - 69) / 12)
export const freqToMidi = (f: number, a4 = 440) => 69 + 12 * Math.log2(f / a4)

/* ---------- Intervals ---------- */
export interface IntervalDef { id: string; steps: number; semitones: number; vi: string; en: string }
export const INTERVALS: IntervalDef[] = [
  { id: 'P1', steps: 0, semitones: 0, vi: 'Quãng 1 đúng', en: 'Perfect unison' },
  { id: 'm2', steps: 1, semitones: 1, vi: 'Quãng 2 thứ', en: 'Minor 2nd' },
  { id: 'M2', steps: 1, semitones: 2, vi: 'Quãng 2 trưởng', en: 'Major 2nd' },
  { id: 'm3', steps: 2, semitones: 3, vi: 'Quãng 3 thứ', en: 'Minor 3rd' },
  { id: 'M3', steps: 2, semitones: 4, vi: 'Quãng 3 trưởng', en: 'Major 3rd' },
  { id: 'P4', steps: 3, semitones: 5, vi: 'Quãng 4 đúng', en: 'Perfect 4th' },
  { id: 'A4', steps: 3, semitones: 6, vi: 'Quãng 4 tăng', en: 'Augmented 4th' },
  { id: 'd5', steps: 4, semitones: 6, vi: 'Quãng 5 giảm', en: 'Diminished 5th' },
  { id: 'P5', steps: 4, semitones: 7, vi: 'Quãng 5 đúng', en: 'Perfect 5th' },
  { id: 'A5', steps: 4, semitones: 8, vi: 'Quãng 5 tăng', en: 'Augmented 5th' },
  { id: 'm6', steps: 5, semitones: 8, vi: 'Quãng 6 thứ', en: 'Minor 6th' },
  { id: 'M6', steps: 5, semitones: 9, vi: 'Quãng 6 trưởng', en: 'Major 6th' },
  { id: 'd7', steps: 6, semitones: 9, vi: 'Quãng 7 giảm', en: 'Diminished 7th' },
  { id: 'm7', steps: 6, semitones: 10, vi: 'Quãng 7 thứ', en: 'Minor 7th' },
  { id: 'M7', steps: 6, semitones: 11, vi: 'Quãng 7 trưởng', en: 'Major 7th' },
  { id: 'P8', steps: 7, semitones: 12, vi: 'Quãng 8 đúng', en: 'Perfect octave' },
]
/** Chord-building intervals beyond the octave. */
const COMPOUND: Record<string, [number, number]> = {
  b9: [8, 13], M9: [8, 14], '#9': [8, 15], P11: [10, 17], '#11': [10, 18], b13: [12, 20], M13: [12, 21],
}
export const interval = (id: string) => {
  const i = INTERVALS.find((x) => x.id === id)
  if (!i) throw new Error(`Unknown interval ${id}`)
  return i
}
const sizeOf = (id: string): [number, number] => COMPOUND[id] ?? [interval(id).steps, interval(id).semitones]

/** Transpose by diatonic steps and semitones so the spelling stays right. */
export function transposeBy(p: Pitch, steps: number, semitones: number): Pitch {
  const idx = LETTERS.indexOf(p.letter) + steps
  const letter = LETTERS[mod(idx, 7)]!
  const octave = p.octave + Math.floor(idx / 7)
  const natural = (octave + 1) * 12 + SEMI[letter]
  return { letter, octave, alter: toMidi(p) + semitones - natural }
}
export const transpose = (p: Pitch, id: string, dir: 1 | -1 = 1) => {
  const [st, se] = sizeOf(id)
  return transposeBy(p, dir * st, dir * se)
}
export function intervalBetween(a: Pitch, b: Pitch): { def: IntervalDef | null; octaves: number; semitones: number; steps: number } {
  const [lo, hi] = toMidi(a) <= toMidi(b) ? [a, b] : [b, a]
  const semitones = toMidi(hi) - toMidi(lo)
  const steps = LETTERS.indexOf(hi.letter) - LETTERS.indexOf(lo.letter) + 7 * (hi.octave - lo.octave)
  let octaves = 0, s = semitones, st = steps
  while (st > 7) { st -= 7; s -= 12; octaves++ }
  return { def: INTERVALS.find((i) => i.steps === st && i.semitones === s) ?? null, octaves, semitones, steps }
}

/* ---------- Scales ---------- */
export interface ScaleDef { id: string; vi: string; en: string; intervals: string[]; note: string }
export const SCALES: ScaleDef[] = [
  { id: 'major', vi: 'Trưởng', en: 'Major', intervals: ['P1', 'M2', 'M3', 'P4', 'P5', 'M6', 'M7'], note: 'Công thức cung: 1 – 1 – ½ – 1 – 1 – 1 – ½. Sáng, ổn định.' },
  { id: 'minor', vi: 'Thứ tự nhiên', en: 'Natural minor', intervals: ['P1', 'M2', 'm3', 'P4', 'P5', 'm6', 'm7'], note: 'Dùng chung bộ khóa với giọng trưởng cao hơn nó một quãng 3 thứ.' },
  { id: 'harmonic', vi: 'Thứ hòa thanh', en: 'Harmonic minor', intervals: ['P1', 'M2', 'm3', 'P4', 'P5', 'm6', 'M7'], note: 'Nâng bậc 7 để tạo lực kéo về chủ âm. Giữa bậc 6 và 7 có quãng 2 tăng.' },
  { id: 'melodic', vi: 'Thứ giai điệu (đi lên)', en: 'Melodic minor (ascending)', intervals: ['P1', 'M2', 'm3', 'P4', 'P5', 'M6', 'M7'], note: 'Nâng bậc 6 và 7 khi đi lên; trong nhạc cổ điển khi đi xuống thường trở về thứ tự nhiên.' },
  { id: 'dorian', vi: 'Dorian', en: 'Dorian', intervals: ['P1', 'M2', 'm3', 'P4', 'P5', 'M6', 'm7'], note: 'Thứ tự nhiên với bậc 6 nâng. Hay gặp trong jazz, folk.' },
  { id: 'phrygian', vi: 'Phrygian', en: 'Phrygian', intervals: ['P1', 'm2', 'm3', 'P4', 'P5', 'm6', 'm7'], note: 'Bậc 2 hạ tạo màu Tây Ban Nha.' },
  { id: 'lydian', vi: 'Lydian', en: 'Lydian', intervals: ['P1', 'M2', 'M3', 'A4', 'P5', 'M6', 'M7'], note: 'Trưởng với bậc 4 nâng. Lơ lửng, mơ màng.' },
  { id: 'mixolydian', vi: 'Mixolydian', en: 'Mixolydian', intervals: ['P1', 'M2', 'M3', 'P4', 'P5', 'M6', 'm7'], note: 'Trưởng với bậc 7 hạ. Nền của blues, rock, hợp âm 7 át.' },
  { id: 'locrian', vi: 'Locrian', en: 'Locrian', intervals: ['P1', 'm2', 'm3', 'P4', 'd5', 'm6', 'm7'], note: 'Bậc 5 giảm khiến chủ âm không ổn định.' },
  { id: 'majorPentatonic', vi: 'Ngũ cung trưởng', en: 'Major pentatonic', intervals: ['P1', 'M2', 'M3', 'P5', 'M6'], note: 'Năm nốt, không có nửa cung nên khó nghe chói.' },
  { id: 'minorPentatonic', vi: 'Ngũ cung thứ', en: 'Minor pentatonic', intervals: ['P1', 'm3', 'P4', 'P5', 'm7'], note: 'Khởi đầu tốt cho ngẫu hứng.' },
  { id: 'blues', vi: 'Blues', en: 'Blues', intervals: ['P1', 'm3', 'P4', 'd5', 'P5', 'm7'], note: 'Ngũ cung thứ thêm nốt blue (bậc 5 giảm).' },
]
export const scaleDef = (id: string) => {
  const s = SCALES.find((x) => x.id === id)
  if (!s) throw new Error(`Unknown scale ${id}`)
  return s
}
export function scalePitches(tonic: Pitch, id: string, octaves = 1, withTop = true): Pitch[] {
  const def = scaleDef(id)
  const out: Pitch[] = []
  for (let o = 0; o < octaves; o++)
    for (const iv of def.intervals) { const [st, se] = sizeOf(iv); out.push(transposeBy(tonic, st + 7 * o, se + 12 * o)) }
  if (withTop) out.push(transposeBy(tonic, 7 * octaves, 12 * octaves))
  return out
}
export function chromaticPitches(from: Pitch, semitones = 12): Pitch[] {
  return Array.from({ length: semitones + 1 }, (_, i) => fromMidi(toMidi(from) + i))
}

/* ---------- Chords ---------- */
export interface ChordDef { id: string; symbol: string; vi: string; en: string; intervals: string[]; feel: string }
export const CHORDS: ChordDef[] = [
  { id: 'maj', symbol: '', vi: 'Trưởng', en: 'Major', intervals: ['P1', 'M3', 'P5'], feel: 'Sáng, ổn định' },
  { id: 'min', symbol: 'm', vi: 'Thứ', en: 'Minor', intervals: ['P1', 'm3', 'P5'], feel: 'Trầm, man mác' },
  { id: 'dim', symbol: 'dim', vi: 'Giảm', en: 'Diminished', intervals: ['P1', 'm3', 'd5'], feel: 'Căng, bất ổn' },
  { id: 'aug', symbol: 'aug', vi: 'Tăng', en: 'Augmented', intervals: ['P1', 'M3', 'A5'], feel: 'Lơ lửng, kỳ bí' },
  { id: 'sus2', symbol: 'sus2', vi: 'Treo 2', en: 'Suspended 2nd', intervals: ['P1', 'M2', 'P5'], feel: 'Mở, chưa ngã ngũ' },
  { id: 'sus4', symbol: 'sus4', vi: 'Treo 4', en: 'Suspended 4th', intervals: ['P1', 'P4', 'P5'], feel: 'Muốn giải quyết về bậc 3' },
  { id: '6', symbol: '6', vi: 'Trưởng thêm 6', en: 'Major 6th', intervals: ['P1', 'M3', 'P5', 'M6'], feel: 'Ấm, hoài cổ' },
  { id: 'm6', symbol: 'm6', vi: 'Thứ thêm 6', en: 'Minor 6th', intervals: ['P1', 'm3', 'P5', 'M6'], feel: 'Bâng khuâng' },
  { id: '7', symbol: '7', vi: 'Bảy át', en: 'Dominant 7th', intervals: ['P1', 'M3', 'P5', 'm7'], feel: 'Kéo mạnh về chủ' },
  { id: 'maj7', symbol: 'maj7', vi: 'Bảy trưởng', en: 'Major 7th', intervals: ['P1', 'M3', 'P5', 'M7'], feel: 'Mềm, mơ màng' },
  { id: 'm7', symbol: 'm7', vi: 'Bảy thứ', en: 'Minor 7th', intervals: ['P1', 'm3', 'P5', 'm7'], feel: 'Êm, hiện đại' },
  { id: 'm7b5', symbol: 'm7b5', vi: 'Nửa giảm', en: 'Half-diminished', intervals: ['P1', 'm3', 'd5', 'm7'], feel: 'U tối, dẫn về V' },
  { id: 'dim7', symbol: 'dim7', vi: 'Bảy giảm', en: 'Diminished 7th', intervals: ['P1', 'm3', 'd5', 'd7'], feel: 'Kịch tính' },
  { id: 'mMaj7', symbol: 'mMaj7', vi: 'Thứ bảy trưởng', en: 'Minor-major 7th', intervals: ['P1', 'm3', 'P5', 'M7'], feel: 'Bí ẩn' },
  { id: 'add9', symbol: 'add9', vi: 'Thêm 9', en: 'Added 9th', intervals: ['P1', 'M3', 'P5', 'M9'], feel: 'Trong, hay gặp ở ballad' },
  { id: '9', symbol: '9', vi: 'Chín át', en: 'Dominant 9th', intervals: ['P1', 'M3', 'P5', 'm7', 'M9'], feel: 'Funk, jazz' },
  { id: 'maj9', symbol: 'maj9', vi: 'Chín trưởng', en: 'Major 9th', intervals: ['P1', 'M3', 'P5', 'M7', 'M9'], feel: 'Rộng, sang' },
  { id: 'm9', symbol: 'm9', vi: 'Chín thứ', en: 'Minor 9th', intervals: ['P1', 'm3', 'P5', 'm7', 'M9'], feel: 'Sâu, mượt' },
  { id: '7b9', symbol: '7b9', vi: 'Bảy giáng 9', en: 'Dominant 7♭9', intervals: ['P1', 'M3', 'P5', 'm7', 'b9'], feel: 'Căng gắt, về giọng thứ' },
  { id: '11', symbol: '11', vi: 'Mười một', en: 'Dominant 11th', intervals: ['P1', 'M3', 'P5', 'm7', 'M9', 'P11'], feel: 'Dày, treo' },
  { id: '13', symbol: '13', vi: 'Mười ba', en: 'Dominant 13th', intervals: ['P1', 'M3', 'P5', 'm7', 'M9', 'M13'], feel: 'Jazz, rực rỡ' },
]
export const chordDef = (id: string) => {
  const c = CHORDS.find((x) => x.id === id)
  if (!c) throw new Error(`Unknown chord ${id}`)
  return c
}
export const chordPitches = (root: Pitch, id: string) => chordDef(id).intervals.map((i) => transpose(root, i))
/** n-th inversion: move the n lowest notes up one octave. */
export function invert(ps: Pitch[], n: number): Pitch[] {
  const out = [...ps]
  for (let i = 0; i < n; i++) { const p = out.shift()!; out.push({ ...p, octave: p.octave + 1 }) }
  return out.sort((a, b) => toMidi(a) - toMidi(b))
}
export const chordSymbol = (root: PitchClass, id: string) => pcName(root) + chordDef(id).symbol

export function parseChord(sym: string): { root: PitchClass; id: string; bass?: PitchClass } {
  const m = /^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/.exec(sym.trim())
  if (!m) throw new Error(`Invalid chord: ${sym}`)
  const def = CHORDS.find((c) => c.symbol === m[2])
  if (!def) throw new Error(`Unknown chord quality: "${m[2]}"`)
  return { root: parsePitchClass(m[1]!), id: def.id, ...(m[3] ? { bass: parsePitchClass(m[3]) } : {}) }
}

export interface ChordMatch { root: PitchClass; id: string; inversion: number; symbol: string }
/** Name the chord formed by pressed keys. Exact pitch-class match only. */
export function identifyChord(midis: number[], flats = false): ChordMatch[] {
  const set = [...new Set(midis.map((m) => mod(m, 12)))]
  if (set.length < 3) return []
  const bass = mod(Math.min(...midis), 12)
  const res: ChordMatch[] = []
  for (const r of set) {
    const root = fromMidi(60 + r, flats)
    for (const def of CHORDS) {
      const tones = def.intervals.map((i) => mod(r + sizeOf(i)[1], 12))
      if (tones.length === set.length && tones.every((t) => set.includes(t))) {
        const inversion = tones.indexOf(bass)
        const sym = chordSymbol(root, def.id)
        res.push({ root, id: def.id, inversion, symbol: inversion ? `${sym}/${pcName(fromMidi(60 + bass, flats))}` : sym })
      }
    }
  }
  return res.sort((a, b) => a.inversion - b.inversion)
}

/* ---------- Keys ---------- */
export const FIFTHS: { major: string; minor: string; sig: number }[] = [
  { major: 'C', minor: 'A', sig: 0 }, { major: 'G', minor: 'E', sig: 1 }, { major: 'D', minor: 'B', sig: 2 },
  { major: 'A', minor: 'F#', sig: 3 }, { major: 'E', minor: 'C#', sig: 4 }, { major: 'B', minor: 'G#', sig: 5 },
  { major: 'F#', minor: 'D#', sig: 6 }, { major: 'Db', minor: 'Bb', sig: -5 }, { major: 'Ab', minor: 'F', sig: -4 },
  { major: 'Eb', minor: 'C', sig: -3 }, { major: 'Bb', minor: 'G', sig: -2 }, { major: 'F', minor: 'D', sig: -1 },
]
/** Key written as "G" (major) or "Em" (minor). Returns sharps (+) or flats (-). */
export function keySignature(key: string): number {
  const minor = key.endsWith('m')
  const t = parsePitchClass(minor ? key.slice(0, -1) : key)
  const base = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1 }[t.letter] + 7 * t.alter - (minor ? 3 : 0)
  if (Math.abs(base) > 7) throw new Error(`Key ${key} needs more than 7 accidentals`)
  return base
}
const SHARP_ORDER: Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
export function signatureAlter(sig: number, letter: Letter): number {
  if (sig > 0) return SHARP_ORDER.slice(0, sig).includes(letter) ? 1 : 0
  if (sig < 0) return [...SHARP_ORDER].reverse().slice(0, -sig).includes(letter) ? -1 : 0
  return 0
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
/** Roman numeral to chord. "V7", "ii", "vii°", "bVII", "V/V" are supported. */
export function romanToChord(num: string, key: string): { root: PitchClass; id: string } {
  const sec = num.split('/')
  const minorKey = key.endsWith('m')
  const tonic: Pitch = { ...parsePitchClass(minorKey ? key.slice(0, -1) : key), octave: 4 }
  if (sec.length === 2) {
    const target = romanToChord(sec[1]!, key)
    return romanToChord(sec[0]!, pcName(target.root) + (target.id.startsWith('m') && target.id !== 'maj' && target.id !== 'maj7' ? 'm' : ''))
  }
  const m = /^(b|#)?([ivIV]+)(°|ø|\+)?(maj7|7|9|6|sus4|sus2|add9)?$/.exec(num)
  if (!m) throw new Error(`Invalid roman numeral ${num}`)
  const upper = m[2] === m[2]!.toUpperCase()
  const deg = ROMAN.indexOf(m[2]!.toUpperCase())
  if (deg < 0) throw new Error(`Invalid roman numeral ${num}`)
  const sc = scalePitches(tonic, minorKey ? 'minor' : 'major', 1, false)
  const root = { ...sc[deg]! }
  if (minorKey && deg === 6 && m[3]) root.alter += 1 // vii° of minor uses the raised 7th
  if (m[1]) root.alter += m[1] === 'b' ? -1 : 1
  const ext = m[4] ?? ''
  let id: string
  if (m[3] === '°') id = ext === '7' ? 'dim7' : 'dim'
  else if (m[3] === 'ø') id = 'm7b5'
  else if (m[3] === '+') id = 'aug'
  else if (upper) id = ext === '' ? 'maj' : ext
  else id = ext === '' ? 'min' : ext === '7' ? 'm7' : ext === '9' ? 'm9' : ext === '6' ? 'm6' : ext
  return { root: { letter: root.letter, alter: root.alter }, id }
}

/** Closest-voicing voice leading: choose the inversion with least total motion. */
export function voiceLead(prev: Pitch[] | null, root: PitchClass, id: string, center = 60): Pitch[] {
  const base = chordPitches({ ...root, octave: 3 }, id)
  const cands: Pitch[][] = []
  for (let inv = 0; inv < base.length; inv++)
    for (const o of [0, 1, 2]) cands.push(invert(base, inv).map((p) => ({ ...p, octave: p.octave + o })))
  const cost = (c: Pitch[]) => {
    const ms = c.map(toMidi)
    if (!prev) return Math.abs(ms.reduce((a, b) => a + b, 0) / ms.length - center)
    const pm = prev.map(toMidi)
    return ms.reduce((s, m, i) => s + Math.abs(m - (pm[Math.min(i, pm.length - 1)] ?? m)), 0) + Math.abs(ms[0]! - center) * 0.05
  }
  return cands.reduce((a, b) => (cost(b) < cost(a) ? b : a))
}
