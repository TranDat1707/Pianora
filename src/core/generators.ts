/**
 * Procedural exercise generators. Everything is deterministic: same gen + params + seed = same exercise.
 * Tests walk thousands of seeds to verify notation, harmony and physical reach.
 */
import {
  INTERVALS, SCALES, chordDef, chordPitches, displayPc, fromMidi, interval, invert, midiOf, parsePitch, parsePitchClass, pcName, pitchName,
  pretty, romanToChord, scaleDef, scalePitches, toMidi, transpose, type Pitch, keySignature, isBlack, chordSymbol, LETTERS, mod, voiceLead,
} from './theory.ts'
import { arpeggioFingering, scaleFingering, triadFingering } from './fingering.ts'
import { beatLength, durOf, measureLength, parseTime, r6, splitDuration, type Hand, type ScoreDef } from './score.ts'
import { rng, type Rng } from './rng.ts'
import { l, type Cue, type Exercise, type GenParams, type GenSpec, type L10n } from './exercise.ts'

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const diff = (level: number, extra = 0) => clamp(level * 10 + extra, 2, 100)
const both = (s: string): L10n => ({ vi: s, en: s })
const note2 = (p: { letter: Pitch['letter']; alter: number }): L10n => ({ vi: `${displayPc(p)} (${displayPc(p, 'vi')})`, en: displayPc(p) })
const HAND: Record<'R' | 'L' | 'B', L10n> = { R: l('tay phải', 'right hand'), L: l('tay trái', 'left hand'), B: l('hai tay', 'hands together') }
const handVoices = (h: 'R' | 'L' | 'B', rh: () => string, lh: () => string) => ({ ...(h !== 'L' ? { rh: rh() } : {}), ...(h !== 'R' ? { lh: lh() } : {}) })
const keyLabel = (k: string): L10n => k.endsWith('m') ? l(`${pretty(k.slice(0, -1))} thứ`, `${pretty(k.slice(0, -1))} minor`) : l(`${pretty(k)} trưởng`, `${pretty(k)} major`)

type Ctx = { id: string; gen: string; seed: number; p: GenParams; level: number; r: Rng }
type Gen = (c: Ctx) => Exercise
const base = (c: Ctx) => ({ id: c.id, gen: c.gen, seed: c.seed, params: c.p })

/** Put equal-length tokens into measures, padding the end with a longer final note and rests. */
function pack(tokens: { body: string; finger?: number | string }[], unit: string, mlen: number): string {
  const u = durOf(unit), per = Math.round(mlen / u)
  const bars: string[] = []
  for (let i = 0; i < tokens.length; i += per) {
    const part = tokens.slice(i, i + per)
    const text = part.map((t, j) => `${t.body}:${i + j === tokens.length - 1 ? LAST : unit}${t.finger ? `@${t.finger}` : ''}`)
    if (i + per >= tokens.length) {
      const left = r6(mlen - (part.length - 1) * u)
      const codes = splitDuration(left)!
      text[text.length - 1] = text.at(-1)!.replace(LAST, codes[0]!)
      // remaining time becomes rests, shortest first so they sit on the beat
      for (const code of codes.slice(1).reverse()) text.push(`r:${code}`)
    }
    bars.push(text.join(' '))
  }
  return bars.join(' | ')
}
const LAST = '§'

/* ---------- Keyboard and note recognition ---------- */
const NATURALS = LETTERS
function notePool(c: Ctx): Pitch[] {
  const lv = c.level
  const clef = c.p.clef ?? (lv <= 1 ? 'treble' : 'both')
  if (c.p.pool) return c.p.pool.map(parsePitch)
  const range: [string, string][] = []
  if (clef !== 'bass') range.push(lv <= 1 ? ['C4', 'G4'] : lv <= 2 ? ['C4', 'G5'] : ['A3', 'C6'])
  if (clef !== 'treble') range.push(lv <= 1 ? ['C3', 'G3'] : lv <= 2 ? ['G2', 'C4'] : ['E2', 'C4'])
  const out: Pitch[] = []
  for (const [a, b] of range) for (let m = midiOf(a); m <= midiOf(b); m++) if (!isBlack(m)) out.push(fromMidi(m))
  if (lv >= 3) out.push(...['F#4', 'Bb4', 'C#5', 'Eb5', 'G#4', 'F#3', 'Bb2', 'Eb3'].filter((n) => (clef === 'bass' ? midiOf(n) < 60 : clef === 'treble' ? midiOf(n) >= 60 : true)).map(parsePitch))
  return out
}
const staffFor = (p: Pitch, clef?: string): Partial<ScoreDef> => {
  const inTreble = clef === 'treble' || (clef !== 'bass' && toMidi(p) >= 60)
  return inTreble ? { rh: `${pitchName(p)}:w` } : { lh: `${pitchName(p)}:w` }
}
const findKey: Gen = (c) => {
  const pool = c.p.pool?.map(parsePitchClass) ?? (c.level <= 0 ? ['C', 'D', 'E', 'F', 'G', 'A', 'B'] : ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'F#', 'Bb', 'C#', 'Eb', 'Ab']).map(parsePitchClass)
  const t = c.r.pick(pool)
  const m = toMidi({ ...t, octave: 4 })
  const where: Record<string, L10n> = {
    C: l('ngay bên trái nhóm 2 phím đen', 'just left of the two black keys'), D: l('ở giữa nhóm 2 phím đen', 'between the two black keys'), E: l('ngay bên phải nhóm 2 phím đen', 'just right of the two black keys'),
    F: l('ngay bên trái nhóm 3 phím đen', 'just left of the three black keys'), G: l('giữa phím đen thứ nhất và thứ hai của nhóm 3', 'between the 1st and 2nd of the three black keys'),
    A: l('giữa phím đen thứ hai và thứ ba của nhóm 3', 'between the 2nd and 3rd of the three black keys'), B: l('ngay bên phải nhóm 3 phím đen', 'just right of the three black keys'),
  }
  const w = where[t.letter]!
  const acc = t.alter ? l(` rồi sang phím liền ${t.alter > 0 ? 'bên phải' : 'bên trái'}`, `, then the next key to the ${t.alter > 0 ? 'right' : 'left'}`) : both('')
  return { ...base(c), kind: 'keys', title: l('Tìm phím đàn', 'Find the key'), comps: ['keyboard', 'notes'], difficulty: diff(c.level, 3),
    prompt: l(`Nhấn phím ${note2(t).vi} ở bất kỳ quãng tám nào`, `Press any ${displayPc(t)}`), steps: [[m]], anyOctave: true,
    explain: l(`${displayPc({ ...t, alter: 0 })} nằm ${w.vi}${acc.vi}.`, `${t.letter} is ${w.en}${acc.en}.`) }
}
const noteId: Gen = (c) => {
  const pool = notePool(c)
  const t = c.r.pick(pool)
  const names = [...new Set(pool.map(pcName))].filter((n) => n !== pcName(t))
  const extra = NATURALS.filter((n) => n !== pcName(t) && !names.includes(n))
  const opts = c.r.shuffle([pcName(t), ...c.r.shuffle(names.length >= 3 ? names : [...names, ...extra]).slice(0, 3)])
  return { ...base(c), kind: 'choice', title: l('Đọc tên nốt', 'Name the note'), comps: ['notes', 'reading'], difficulty: diff(c.level, 4),
    prompt: l('Đây là nốt gì?', 'Which note is this?'), staff: { id: 'q', title: '', ...staffFor(t, c.p.clef) },
    options: opts.map((o) => ({ id: o, label: note2(parsePitchClass(o)) })), answer: pcName(t),
    explain: l(`Nốt này là ${note2(t).vi}, quãng tám ${t.octave}.`, `This is ${displayPc(t)} in octave ${t.octave}.`) }
}
const staffToKey: Gen = (c) => {
  const t = c.r.pick(notePool(c))
  return { ...base(c), kind: 'keys', title: l('Từ khuông nhạc đến phím đàn', 'From staff to keyboard'), comps: ['reading', 'keyboard'], difficulty: diff(c.level, 6),
    prompt: l('Nhấn đúng phím của nốt trên khuông nhạc', 'Press the key shown on the staff'), staff: { id: 'q', title: '', ...staffFor(t, c.p.clef) },
    steps: [[toMidi(t)]], anyOctave: false, explain: l(`Đó là ${note2(t).vi}, quãng tám ${t.octave}.`, `That is ${pretty(pitchName(t))}.`) }
}

/* ---------- Intervals, chords, theory ---------- */
const IV_BY_LEVEL = (lv: number) => lv <= 1 ? ['M2', 'M3', 'P5'] : lv <= 2 ? ['m2', 'M2', 'm3', 'M3', 'P5', 'P8'] : lv <= 4 ? ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'P8'] : INTERVALS.map((i) => i.id).filter((i) => !['P1', 'A5', 'd7', 'd5'].includes(i))
const IV_ROOTS = ['C4', 'D4', 'E4', 'F4', 'G4', 'A3', 'B3']
function goodInterval(c: Ctx): { root: Pitch; id: string; top: Pitch } {
  const pool = c.p.pool ?? IV_BY_LEVEL(c.level)
  for (;;) {
    const id = c.r.pick(pool), root = parsePitch(c.r.pick(IV_ROOTS)), top = transpose(root, id)
    if (Math.abs(top.alter) <= 1) return { root, id, top }
  }
}
const ivLabel = (id: string): L10n => ({ vi: interval(id).vi, en: interval(id).en })
const fillOptions = (c: Ctx, ans: string, pool: string[], all: string[], n = 4) =>
  c.r.shuffle([ans, ...[...c.r.shuffle(pool.filter((x) => x !== ans)), ...c.r.shuffle(all.filter((x) => x !== ans && !pool.includes(x)))].slice(0, n - 1)])
const intervalId: Gen = (c) => {
  const { root, id, top } = goodInterval(c)
  const opts = fillOptions(c, id, c.p.pool ?? IV_BY_LEVEL(c.level), [])
  return { ...base(c), kind: 'choice', title: l('Nhận biết quãng', 'Identify the interval'), comps: ['theory', 'reading'], difficulty: diff(c.level, 5),
    prompt: l('Khoảng cách giữa hai nốt là quãng gì?', 'Which interval is this?'), staff: { id: 'q', title: '', rh: `[${pitchName(root)} ${pitchName(top)}]:w` },
    options: opts.map((o) => ({ id: o, label: ivLabel(o) })), answer: id,
    explain: l(`Từ ${pretty(pcName(root))} đến ${pretty(pcName(top))} đếm được ${interval(id).steps + 1} bậc và ${interval(id).semitones} nửa cung: ${interval(id).vi.toLowerCase()}.`, `${interval(id).steps + 1} letter names and ${interval(id).semitones} semitones: ${interval(id).en}.`) }
}
const intervalBuild: Gen = (c) => {
  const { root, id, top } = goodInterval(c)
  return { ...base(c), kind: 'keys', title: l('Dựng quãng', 'Build an interval'), comps: ['theory', 'keyboard'], difficulty: diff(c.level, 6),
    prompt: l(`Từ ${pretty(pcName(root))}, nhấn lần lượt nốt gốc rồi nốt cao hơn một ${interval(id).vi.toLowerCase()}`, `Play ${displayPc(root)}, then the note a ${interval(id).en.toLowerCase()} above`),
    steps: [[toMidi(root)], [toMidi(top)]], anyOctave: false, explain: l(`Đi lên ${interval(id).semitones} nửa cung: ${pretty(pcName(top))}.`, `Go up ${interval(id).semitones} semitones: ${displayPc(top)}.`) }
}
const CH_BY_LEVEL = (lv: number) => lv <= 2 ? ['maj', 'min'] : lv <= 3 ? ['maj', 'min', 'dim', 'aug'] : lv <= 4 ? ['maj', 'min', 'dim', '7', 'maj7', 'm7'] : ['7', 'maj7', 'm7', 'm7b5', 'dim7', 'sus4', 'add9', '9', 'm9', 'maj9']
function goodChord(c: Ctx): { root: Pitch; id: string; ps: Pitch[] } {
  const roots = c.p.key ? [c.p.key + '4'] : c.level <= 2 ? ['C4', 'F4', 'G4', 'D4', 'A3', 'E4'] : ['C4', 'D4', 'Eb4', 'E4', 'F4', 'G4', 'Ab4', 'A3', 'Bb3', 'B3']
  for (let i = 0; ; i++) {
    const id = c.p.chord ?? c.r.pick(c.p.pool ?? CH_BY_LEVEL(c.level)), root = parsePitch(c.r.pick(roots)), ps = chordPitches(root, id)
    if (i > 40 || ps.every((p) => Math.abs(p.alter) <= 1)) return { root, id, ps }
  }
}
const chordBuild: Gen = (c) => {
  const { root, id, ps } = goodChord(c)
  const sym = pretty(chordSymbol(root, id)), d = chordDef(id)
  const names = ps.map((p) => pretty(pcName(p))).join(' – ')
  return { ...base(c), kind: 'keys', title: l('Dựng hợp âm', 'Build a chord'), comps: ['chords', 'theory'], difficulty: diff(Math.max(c.level, 2), 4),
    prompt: l(`Nhấn cùng lúc các nốt của hợp âm ${sym} (${d.vi.toLowerCase()})`, `Press the notes of ${sym} (${d.en.toLowerCase()}) together`), steps: [ps.map(toMidi)], anyOctave: true,
    explain: l(`${sym} gồm ${names}.`, `${sym} = ${names}.`) }
}
const chordId: Gen = (c) => {
  const { root, id, ps } = goodChord(c)
  const pool = c.p.pool ?? CH_BY_LEVEL(c.level)
  const opts = fillOptions(c, id, pool, ['maj', 'min', 'dim', 'aug'])
  return { ...base(c), kind: 'choice', title: l('Gọi tên hợp âm', 'Name the chord'), comps: ['chords', 'reading'], difficulty: diff(Math.max(c.level, 2), 5),
    prompt: l('Hợp âm trên khuông là loại nào?', 'Which chord is on the staff?'), staff: { id: 'q', title: '', rh: `[${ps.map(pitchName).join(' ')}]:w` },
    options: opts.map((o) => ({ id: o, label: l(`${pretty(chordSymbol(root, o))} – ${chordDef(o).vi}`, `${pretty(chordSymbol(root, o))} – ${chordDef(o).en}`) })), answer: id,
    explain: l(`Các nốt ${ps.map((p) => pretty(pcName(p))).join(' – ')} tạo thành ${pretty(chordSymbol(root, id))}.`, `Notes: ${ps.map((p) => pretty(pcName(p))).join(' – ')}.`) }
}
const INV: L10n[] = [l('Thể gốc', 'Root position'), l('Đảo 1', '1st inversion'), l('Đảo 2', '2nd inversion'), l('Đảo 3', '3rd inversion')]
const inversionId: Gen = (c) => {
  const { root, id, ps } = goodChord({ ...c, p: { ...c.p, pool: c.p.pool ?? (c.level >= 4 ? ['7', 'maj7', 'm7'] : ['maj', 'min']) } })
  const inv = c.r.int(0, ps.length - 1), v = invert(ps, inv)
  const cue: Cue[] = c.p.listen ? [...v.map((p, i) => ({ midis: [toMidi(p)], at: i * 0.5, dur: 0.5 })), { midis: v.map(toMidi), at: v.length * 0.5 + 0.1, dur: 1.6 }] : []
  return { ...base(c), kind: 'choice', title: l('Nhận biết thể đảo', 'Identify the inversion'), comps: c.p.listen ? ['ear', 'chords'] : ['chords', 'reading'], difficulty: diff(Math.max(c.level, 3), 5),
    prompt: c.p.listen ? l('Nghe và cho biết hợp âm ở thể nào', 'Listen: which inversion?') : l(`${pretty(chordSymbol(root, id))} đang ở thể nào?`, `Which inversion of ${pretty(chordSymbol(root, id))}?`),
    ...(c.p.listen ? { cue } : { staff: { id: 'q', title: '', rh: `[${v.map(pitchName).join(' ')}]:w` } }),
    options: INV.slice(0, ps.length).map((x, i) => ({ id: String(i), label: x })), answer: String(inv),
    explain: l(`Nốt thấp nhất là ${pretty(pcName(v[0]!))}, nên đây là ${INV[inv]!.vi.toLowerCase()}.`, `The lowest note is ${displayPc(v[0]!)}: ${INV[inv]!.en.toLowerCase()}.`) }
}
const KEYS_BY_LEVEL = (lv: number) => lv <= 1 ? ['C'] : lv <= 2 ? ['C', 'G', 'F'] : lv <= 3 ? ['C', 'G', 'F', 'D', 'Am', 'Em', 'Dm'] : lv <= 4 ? ['G', 'F', 'D', 'Bb', 'A', 'Eb', 'Am', 'Em', 'Dm', 'Gm'] : ['D', 'A', 'E', 'Bb', 'Eb', 'Ab', 'Bm', 'F#m', 'Cm', 'Gm', 'Fm', 'Em']
const keySigId: Gen = (c) => {
  const pool = (c.p.pool ?? (c.level <= 3 ? ['C', 'G', 'D', 'A', 'F', 'Bb', 'Eb'] : ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db']))
  const k = c.r.pick(pool), n = keySignature(k)
  const opts = fillOptions(c, k, pool, [])
  const count = n === 0 ? l('không có dấu hóa', 'no accidentals') : n > 0 ? l(`${n} dấu thăng`, `${n} sharp(s)`) : l(`${-n} dấu giáng`, `${-n} flat(s)`)
  return { ...base(c), kind: 'choice', title: l('Đọc hóa biểu', 'Read the key signature'), comps: ['theory', 'scales'], difficulty: diff(Math.max(c.level, 3), 2),
    prompt: l('Hóa biểu này thuộc giọng trưởng nào?', 'Which major key has this signature?'), staff: { id: 'q', title: '', key: k, rh: 'r:w' },
    options: opts.map((o) => ({ id: o, label: keyLabel(o) })), answer: k, explain: l(`${keyLabel(k).vi} có ${count.vi}.`, `${keyLabel(k).en} has ${count.en}.`) }
}
const scaleBuild: Gen = (c) => {
  const k = c.p.key ?? c.r.pick(KEYS_BY_LEVEL(c.level)), sc = c.p.scale ?? (k.endsWith('m') ? 'minor' : 'major')
  const tonic = parsePitch(k.replace('m', '') + (['G', 'A', 'B'].includes(k[0]!) ? '3' : '4'))
  const ps = scalePitches(tonic, sc)
  return { ...base(c), kind: 'keys', title: l('Dựng âm giai', 'Build a scale'), comps: ['scales', 'theory'], difficulty: diff(Math.max(c.level, 2), 5),
    prompt: l(`Chơi từng nốt âm giai ${pretty(pcName(tonic))} ${scaleDef(sc).vi.toLowerCase()}, đi lên từ ${pretty(pitchName(tonic))}`, `Play ${pretty(pcName(tonic))} ${scaleDef(sc).en.toLowerCase()} ascending from ${pretty(pitchName(tonic))}`),
    steps: ps.map((p) => [toMidi(p)]), anyOctave: false, explain: l(`${ps.map((p) => pretty(pcName(p))).join(' ')}. ${scaleDef(sc).note}`, ps.map((p) => pretty(pcName(p))).join(' ')) }
}

/* ---------- Played technique ---------- */
/** Choose a comfortable octave for a tonic. */
const tonicFor = (k: string, hand: Hand, octaves: number): Pitch => {
  const pc = parsePitchClass(k)
  const target = hand === 'R' ? (octaves > 2 ? 48 : 60) : octaves > 2 ? 28 : octaves > 1 ? 36 : 48
  let p: Pitch = { ...pc, octave: 4 }
  while (toMidi(p) > target + 7) p = { ...p, octave: p.octave - 1 }
  while (toMidi(p) < target - 4) p = { ...p, octave: p.octave + 1 }
  return p
}
const upDown = <T,>(a: T[], descending = true) => (descending ? [...a, ...a.slice(0, -1).reverse()] : a)
const scalePlay: Gen = (c) => {
  const lv = c.level, k = (c.p.key ?? c.r.pick(KEYS_BY_LEVEL(Math.max(2, lv)))).replace(/m$/, ''), sc = c.p.scale ?? 'major'
  const oct = c.p.octaves ?? (lv <= 3 ? 1 : 2), h = c.p.hand ?? (lv <= 2 ? c.r.pick(['R', 'L'] as const) : 'B')
  const line = (hand: Hand) => {
    const ps = scalePitches(tonicFor(k, hand, oct), sc, oct), f = scaleFingering(k, sc, hand, oct)
    return pack(upDown(ps.map((p, i) => ({ body: pitchName(p), ...(f ? { finger: f[i]! } : {}) })), c.p.descending !== false), c.p.pattern ?? (lv <= 2 ? 'q' : 'e'), 4)
  }
  const minor = ['minor', 'harmonic', 'melodic', 'dorian', 'phrygian', 'locrian', 'minorPentatonic', 'blues'].includes(sc)
  const sigKey = safeKey(k + (minor ? 'm' : ''))
  return { ...base(c), kind: 'play', title: l(`Âm giai ${pretty(k)} ${scaleDef(sc).vi.toLowerCase()}, ${oct} quãng tám, ${HAND[h].vi}`, `${pretty(k)} ${scaleDef(sc).en.toLowerCase()}, ${oct} octave(s), ${HAND[h].en}`),
    comps: h === 'B' ? ['scales', 'coordination', 'technique'] : ['scales', 'fingers'], difficulty: diff(Math.max(lv, oct + 1), h === 'B' ? 6 : 0),
    def: { id: c.id, title: '', key: sigKey, tempo: c.p.tempo ?? 60 + clamp(lv, 0, 8) * 5, ...handVoices(h, () => line('R'), () => line('L')) } }
}
function safeKey(k: string): string { try { keySignature(k); return k } catch { return 'C' } }
const arpeggioPlay: Gen = (c) => {
  const k = c.p.key ?? c.r.pick(KEYS_BY_LEVEL(Math.max(c.level, 2))), minor = k.endsWith('m'), t = k.replace(/m$/, '')
  const oct = c.p.octaves ?? (c.level <= 4 ? 1 : 2), h = c.p.hand ?? (c.level <= 3 ? c.r.pick(['R', 'L'] as const) : 'B'), chord = c.p.chord ?? (minor ? 'min' : 'maj')
  const line = (hand: Hand) => {
    const root = tonicFor(t, hand, oct), ch = chordPitches(root, chord), ps: Pitch[] = []
    for (let o = 0; o < oct; o++) ps.push(...ch.map((p) => ({ ...p, octave: p.octave + o })))
    ps.push({ ...root, octave: root.octave + oct })
    const f = ch.length === 3 ? arpeggioFingering(t, minor, hand, oct) : null
    return pack(upDown(ps.map((p, i) => ({ body: pitchName(p), ...(f ? { finger: f[i]! } : {}) }))), c.level <= 3 ? 'q' : 'e', 4)
  }
  return { ...base(c), kind: 'play', title: l(`Hợp âm rải ${pretty(chordSymbol(parsePitchClass(t), chord))}, ${oct} quãng tám, ${HAND[h].vi}`, `${pretty(chordSymbol(parsePitchClass(t), chord))} arpeggio, ${oct} octave(s), ${HAND[h].en}`),
    comps: h === 'B' ? ['arpeggios', 'coordination', 'technique'] : ['arpeggios', 'technique'], difficulty: diff(Math.max(c.level, oct + 2), h === 'B' ? 5 : 0),
    def: { id: c.id, title: '', key: safeKey(k), tempo: c.p.tempo ?? 60 + c.level * 4, ...handVoices(h, () => line('R'), () => line('L')) } }
}
const inversionPlay: Gen = (c) => {
  const k = c.p.key ?? c.r.pick(KEYS_BY_LEVEL(Math.max(3, c.level))), minor = k.endsWith('m'), t = k.replace(/m$/, ''), h = c.p.hand ?? c.r.pick(['R', 'L'] as const)
  const line = (hand: Hand) => {
    const ch = chordPitches(tonicFor(t, hand, 1), minor ? 'min' : 'maj')
    const seq = [0, 1, 2, 3, 2, 1, 0].map((i) => ({ ps: invert(ch, i), f: triadFingering(i % 3, hand) }))
    return pack(seq.map((s) => ({ body: `[${s.ps.map(pitchName).join(' ')}]`, finger: s.f.join(',') })), 'h', 4)
  }
  return { ...base(c), kind: 'play', title: l(`Các thể đảo của ${keyLabel(k).vi}, ${HAND[h].vi}`, `Inversions of ${keyLabel(k).en}, ${HAND[h].en}`), comps: ['chords', 'technique'], difficulty: diff(Math.max(c.level, 3), 2),
    def: { id: c.id, title: '', key: safeKey(k), tempo: c.p.tempo ?? 60, ...handVoices(h, () => line('R'), () => line('L')) } }
}
const FP: Record<string, number[]> = {
  walk: [0, 1, 2, 3, 4, 3, 2, 1], skip: [0, 2, 1, 3, 2, 4, 3, 1], weak: [2, 3, 2, 4, 3, 4, 2, 3], wide: [0, 4, 1, 3, 2, 4, 1, 3], turn: [0, 1, 0, 2, 1, 2, 3, 2],
}
const fingerPattern: Gen = (c) => {
  const name = c.p.pattern ?? c.r.pick(Object.keys(FP)), pat = FP[name]!, k = (c.p.key ?? 'C').replace(/m$/, ''), h = c.p.hand ?? c.r.pick(['R', 'L'] as const)
  const unit = c.level <= 1 ? 'q' : c.level <= 4 ? 'e' : 's'
  const line = (hand: Hand) => {
    const sc = scalePitches(tonicFor(k, hand, 1), 'major').slice(0, 5)
    // the left hand mirrors the contour so that both hands use matching fingers in contrary motion
    const idx = (i: number) => (hand === 'R' ? i : c.p.hand === 'B' ? 4 - i : i)
    const seq = [...pat, ...pat, 0].map(idx)
    return pack(seq.map((i) => ({ body: pitchName(sc[i]!), finger: hand === 'R' ? i + 1 : 5 - i })), unit, 4)
  }
  return { ...base(c), kind: 'play', title: l(`Mẫu năm ngón “${name}”, ${pretty(k)}, ${HAND[h].vi}`, `Five-finger pattern “${name}”, ${pretty(k)}, ${HAND[h].en}`), comps: h === 'B' ? ['fingers', 'coordination'] : ['fingers', 'technique'], difficulty: diff(Math.max(1, c.level), h === 'B' ? 6 : 0),
    def: { id: c.id, title: '', key: safeKey(k), tempo: c.p.tempo ?? 60 + c.level * 4, ...handVoices(h, () => line('R'), () => line('L')) } }
}

/* ---------- Rhythm ---------- */
const SIMPLE: [string, number, number][] = [ // cell, min level, weight
  ['q', 0, 6], ['h', 0, 4], ['rq', 1, 1], ['e e', 1, 5], ['h.', 1, 2], ['q. e', 2, 3], ['s s s s', 3, 3], ['e s s', 3, 2], ['s s e', 3, 2], ['e. s', 4, 2], ['e q e', 3, 2], ['e3 e3 e3', 4, 3], ['re e', 4, 2], ['s e s', 5, 2],
]
const COMPOUND: [string, number, number][] = [['q.', 0, 4], ['e e e', 0, 6], ['q e', 0, 4], ['h.', 0, 1], ['e q', 5, 2], ['e s s e', 5, 2]]
const cellLen = (s: string) => r6(s.split(' ').reduce((a, x) => a + durOf(x.replace(/^r/, '')), 0))
function rhythmBar(r: Rng, level: number, time: [number, number], final = false): string[] {
  const mlen = measureLength(time), bl = beatLength(time)
  const cells = (bl === 1.5 ? COMPOUND : SIMPLE).filter((x) => x[1] <= level)
  const out: string[] = []
  let left = mlen
  if (final) { const long = splitDuration(Math.min(2, mlen) >= mlen ? mlen : bl === 1.5 ? 1.5 : 2)!; left = r6(mlen - durOf(long[0]!)); const head = left > 0 ? fill(left) : []; return [...head, long[0]!] }
  function fill(n: number): string[] {
    const acc: string[] = []; let rem = n
    while (rem > 1e-4) { const ok = cells.filter((x) => cellLen(x[0]) <= rem + 1e-4); const cell = r.weighted(ok.map((x) => [x[0], x[2] + (x[1] === level ? 3 : 0)] as const)); acc.push(...cell.split(' ')); rem = r6(rem - cellLen(cell)) }
    return acc
  }
  out.push(...fill(left))
  return out
}
const timeFor = (c: Ctx) => c.p.time ?? (c.level <= 1 ? '4/4' : c.level <= 3 ? c.r.pick(['4/4', '3/4', '2/4']) : c.r.pick(['4/4', '3/4', '6/8']))
const rhythmTap: Gen = (c) => {
  const time = timeFor(c), ts = parseTime(time), n = c.p.measures ?? (c.level <= 1 ? 2 : 4)
  const bars = Array.from({ length: n }, (_, i) => rhythmBar(c.r, c.level, ts, i === n - 1).map((x) => (x.startsWith('r') ? `r:${x.slice(1)}` : `B4:${x}`)).join(' '))
  return { ...base(c), kind: 'rhythm', title: c.p.listen ? l('Nghe và gõ lại tiết tấu', 'Echo the rhythm') : l(`Gõ tiết tấu nhịp ${time}`, `Tap the rhythm in ${time}`), comps: c.p.listen ? ['ear', 'rhythm'] : ['rhythm', 'timing'], difficulty: diff(c.level, 5),
    hideNotation: !!c.p.listen, def: { id: c.id, title: '', time, tempo: c.p.tempo ?? (time === '6/8' ? 84 : 66 + c.level * 3), rh: bars.join(' | ') } }
}

/* ---------- Sight-reading ---------- */
const PROG_MAJ = [['I', 'V', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['I', 'vi', 'V', 'I'], ['I', 'IV', 'I', 'V', 'I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V', 'I', 'IV', 'V', 'I']]
const PROG_MIN = [['i', 'V', 'V', 'i'], ['i', 'iv', 'V', 'i'], ['i', 'VI', 'V', 'i'], ['i', 'iv', 'i', 'V', 'i', 'VI', 'V', 'i']]
const sightReading: Gen = (c) => {
  const lv = clamp(c.level, 1, 10), k = c.p.key ?? c.r.pick(KEYS_BY_LEVEL(lv)), minor = k.endsWith('m'), time = timeFor(c), ts = parseTime(time), mlen = measureLength(ts)
  const h = c.p.hand ?? (lv <= 1 ? c.r.pick(['R', 'L'] as const) : 'B')
  const len = c.p.measures ?? (lv <= 3 ? 4 : 8)
  const prog = c.r.pick((minor ? PROG_MIN : PROG_MAJ).filter((p) => p.length === len).length ? (minor ? PROG_MIN : PROG_MAJ).filter((p) => p.length === len) : [[...Array(len - 2).fill(minor ? 'i' : 'I'), 'V', minor ? 'i' : 'I'] as string[]])
  const t = k.replace(/m$/, '')
  const melody = (hand: Hand) => {
    const span = lv <= 2 ? 4 : lv <= 4 ? 7 : 9
    const tonic = tonicFor(t, hand, 1)
    const sc = scalePitches(tonic, minor ? 'minor' : 'major', 2)
    let pos = c.r.pick([0, 2, 4])
    return prog.map((num, mi) => {
      const ch = romanToChord(num, k), tones = chordPitches({ ...ch.root, octave: 4 }, ch.id).map((p) => mod(toMidi(p), 12))
      const isLast = mi === prog.length - 1
      const rh = rhythmBar(c.r, Math.max(0, lv - 1), ts, isLast)
      let at = 0
      return rh.map((tok, ni) => {
        const strong = r6(at % beatLength(ts)) === 0 && ni === 0
        at = r6(at + durOf(tok.replace(/^r/, '')))
        if (tok.startsWith('r')) return `r:${tok.slice(1)}`
        if (isLast && ni === rh.length - 1) pos = 0
        else {
          pos = clamp(pos + (lv <= 1 ? c.r.weighted([[-1, 4], [1, 4], [0, 1], [2, 1], [-2, 1]] as const) : c.r.weighted([[-1, 4], [1, 4], [0, 1], [2, 2], [-2, 2], [3, lv > 3 ? 1 : 0], [-3, lv > 3 ? 1 : 0]] as const)), 0, span)
          if (strong) { const near = [0, 1, -1, 2, -2].map((d) => pos + d).find((q) => q >= 0 && q <= span && tones.includes(mod(toMidi(sc[q]!), 12))); if (near !== undefined) pos = near }
        }
        let p = sc[pos]!
        if (minor && num === 'V' && mod(toMidi(p) - toMidi(tonic), 12) === 10) p = { ...p, alter: p.alter + 1 }
        return `${pitchName(p)}:${tok}`
      }).join(' ')
    }).join(' | ')
  }
  const bass = () => {
    let prev: Pitch[] | null = null
    return prog.map((num, mi) => {
      const ch = romanToChord(num, k)
      const isLast = mi === prog.length - 1
      const whole = splitDuration(mlen)![0]!
      let root: Pitch = { ...ch.root, octave: 3 }
      if (toMidi(root) > 55) root = { ...root, octave: 2 }
      if (lv <= 2) return `${pitchName(root)}:${whole}`
      const v: Pitch[] = lv <= 3 ? chordPitches(root, ch.id) : voiceLead(prev, ch.root, ch.id, 52)
      prev = v
      const [a, b, d] = v.map(pitchName) as [string, string, string]
      if (lv <= 3 || isLast) return `[${a} ${b} ${d}]:${whole}`
      if (time === '6/8') return `${a}:e ${b} ${d} ${a} ${b} ${d}`
      const beats = mlen
      return lv <= 4 ? [`${a}:q`, ...Array.from({ length: beats - 1 }, (_, i) => `${i % 2 ? b : d}:q`)].join(' ') : Array.from({ length: beats }, (_, i) => (i % 2 ? `${b}:e ${d}:e` : `${a}:e ${d}:e`)).join(' ')
    }).join(' | ')
  }
  const voices = h === 'B' ? { rh: melody('R'), lh: bass() } : h === 'R' ? { rh: melody('R') } : { lh: melody('L') }
  return { ...base(c), kind: 'play', title: l(`Thị tấu ${keyLabel(k).vi}, nhịp ${time}`, `Sight-reading in ${keyLabel(k).en}, ${time}`), comps: ['sight', 'reading', 'rhythm'], difficulty: diff(lv, 4), def: { id: c.id, title: '', key: k, time, tempo: c.p.tempo ?? 54 + lv * 3, ...voices } }
}

/* ---------- Coordination and accompaniment ---------- */
const ACC: Record<string, (v: string[], root: string) => string> = {
  whole: (v) => `[${v.join(' ')}]:w`, half: (v) => `[${v.join(' ')}]:h [${v.join(' ')}]:h`, quarters: (v) => Array(4).fill(`[${v.join(' ')}]:q`).join(' '),
  broken: (v) => `${v[0]}:q ${v[1]} ${v[2]} ${v[1]}`, alberti: (v) => Array(2).fill(`${v[0]}:e ${v[2]} ${v[1]} ${v[2]}`).join(' '),
  bassChord: (v, r) => `${r}:q [${v.join(' ')}] ${r} [${v.join(' ')}]`,
}
const coordination: Gen = (c) => {
  const lv = clamp(c.level, 1, 10), k = (c.p.key ?? c.r.pick(KEYS_BY_LEVEL(Math.min(lv, 5)))), t = k.replace(/m$/, ''), minor = k.endsWith('m')
  const pat = c.p.pattern ?? (lv <= 2 ? c.r.pick(['whole', 'half']) : lv <= 3 ? c.r.pick(['quarters', 'broken']) : c.r.pick(['broken', 'alberti']))
  const prog = c.r.pick(minor ? [['i', 'VI', 'III', 'VII'], ['i', 'iv', 'V', 'i']] : [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['I', 'IV', 'V', 'I']])
  let prev: Pitch[] | null = null
  const sc = scalePitches(tonicFor(t, 'R', 1), minor ? 'minor' : 'major', 2)
  const rh: string[] = [], lh: string[] = []
  prog.forEach((num, i) => {
    const ch = romanToChord(num, k), v = lv <= 3 ? chordPitches({ ...ch.root, octave: toMidi({ ...ch.root, octave: 3 }) > 55 ? 2 : 3 }, ch.id) : voiceLead(prev, ch.root, ch.id, 52)
    prev = v
    lh.push(ACC[pat]!(v.map(pitchName), pitchName({ ...ch.root, octave: 2 })))
    const tones = chordPitches({ ...ch.root, octave: 4 }, ch.id).map((p) => mod(toMidi(p), 12))
    const cand = sc.slice(0, 8).filter((p) => tones.includes(mod(toMidi(p), 12))).map(pitchName)
    rh.push(i === prog.length - 1 ? `${cand[0]}:w` : lv <= 2 ? `${c.r.pick(cand)}:h ${c.r.pick(cand)}:h` : `${c.r.pick(cand)}:q ${c.r.pick(cand)} ${c.r.pick(cand)}:h`)
  })
  return { ...base(c), kind: 'play', title: l(`Phối hợp hai tay, ${keyLabel(k).vi}`, `Hands together in ${keyLabel(k).en}`), comps: ['coordination', 'chords', 'timing'], difficulty: diff(Math.max(2, lv), 5),
    def: { id: c.id, title: '', key: k, tempo: c.p.tempo ?? 54 + lv * 4, rh: rh.join(' | '), lh: lh.join(' | '), chords: prog.map((n) => { const x = romanToChord(n, k); return chordSymbol(x.root, x.id) }).join(' | ') } }
}
const transposeEx: Gen = (c) => {
  const motif = c.r.pick([[0, 2, 4, 2], [0, 1, 2, 0], [4, 3, 2, 0], [0, 2, 1, 4], [2, 1, 0, 4]]), to = c.r.pick(c.p.pool ?? (c.level <= 3 ? ['G', 'F'] : ['D', 'A', 'Bb', 'Eb', 'E']))
  const src = scalePitches(parsePitch('C4'), 'major'), dst = scalePitches(tonicFor(to, 'R', 1), 'major')
  return { ...base(c), kind: 'keys', title: l('Dịch giọng', 'Transpose'), comps: ['theory', 'scales'], difficulty: diff(Math.max(c.level, 4)), prompt: l(`Câu nhạc này ở Đô trưởng. Hãy chơi lại ở ${keyLabel(to).vi}, bắt đầu từ bậc ${motif[0]! + 1}`, `This motif is in C major. Play it in ${keyLabel(to).en}`),
    staff: { id: 'q', title: '', rh: motif.map((i) => `${pitchName(src[i]!)}:q`).join(' ') }, steps: motif.map((i) => [toMidi(dst[i]!)]), anyOctave: false,
    explain: l(`Giữ nguyên số bậc ${motif.map((i) => i + 1).join('–')}: ${motif.map((i) => pretty(pcName(dst[i]!))).join(' ')}.`, `Keep the degrees ${motif.map((i) => i + 1).join('–')}: ${motif.map((i) => pretty(pcName(dst[i]!))).join(' ')}.`) }
}

/* ---------- Ear training ---------- */
const earHighLow: Gen = (c) => {
  const gap = c.level <= 0 ? c.r.int(5, 12) : c.level <= 1 ? c.r.int(2, 7) : c.r.int(1, 3), a = c.r.int(55, 72), same = c.level > 0 && c.r.next() < 0.2, up = c.r.next() < 0.5, b = same ? a : up ? a + gap : a - gap
  const ans = same ? 'same' : up ? 'higher' : 'lower'
  const opt = [['higher', l('Cao hơn', 'Higher')], ['lower', l('Thấp hơn', 'Lower')], ...(c.level > 0 ? [['same', l('Bằng nhau', 'The same')]] : [])] as [string, L10n][]
  return { ...base(c), kind: 'choice', title: l('Cao hay thấp', 'Higher or lower'), comps: ['ear'], difficulty: diff(c.level, 2), prompt: l('Nốt thứ hai so với nốt thứ nhất thế nào?', 'Is the second note higher or lower?'), cue: [{ midis: [a], at: 0, dur: 0.8 }, { midis: [b], at: 1, dur: 0.8 }],
    options: opt.map(([id, label]) => ({ id, label })), answer: ans, explain: same ? l('Hai nốt giống hệt nhau.', 'The two notes are identical.') : l(`Nốt thứ hai ${up ? 'cao' : 'thấp'} hơn ${gap} nửa cung.`, `The second note is ${gap} semitone(s) ${up ? 'higher' : 'lower'}.`) }
}
const earMatch: Gen = (c) => {
  const pool = c.level <= 1 ? ['C4', 'D4', 'E4', 'F4', 'G4'] : ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'], t = parsePitch(c.r.pick(pool))
  return { ...base(c), kind: 'keys', title: l('Tìm đúng cao độ', 'Match the pitch'), comps: ['ear', 'keyboard'], difficulty: diff(c.level, 5), prompt: l('Nghe Đô giữa làm mốc, rồi nhấn phím giống nốt thứ hai', 'Middle C plays first. Press the second note you hear'),
    cue: [{ midis: [60], at: 0, dur: 0.9 }, { midis: [toMidi(t)], at: 1.1, dur: 1.2 }], steps: [[toMidi(t)]], anyOctave: false, explain: l(`Đó là ${pretty(pitchName(t))}.`, `It was ${pretty(pitchName(t))}.`) }
}
const earInterval: Gen = (c) => {
  const { root, id, top } = goodInterval({ ...c, p: { ...c.p, pool: c.p.pool ?? (c.level <= 2 ? ['M2', 'M3', 'P5', 'P8'] : c.level <= 3 ? ['M2', 'm3', 'M3', 'P4', 'P5', 'P8'] : IV_BY_LEVEL(Math.max(c.level, 5))) } })
  const pool = c.p.pool ?? (c.level <= 2 ? ['M2', 'M3', 'P5', 'P8'] : IV_BY_LEVEL(c.level)), a = toMidi(root), b = toMidi(top)
  return { ...base(c), kind: 'choice', title: l('Nghe quãng', 'Hear the interval'), comps: ['ear'], difficulty: diff(Math.max(c.level, 2), pool.length * 2), prompt: l('Bạn vừa nghe quãng nào?', 'Which interval did you hear?'), cue: [{ midis: [a], at: 0, dur: 0.8 }, { midis: [b], at: 0.9, dur: 0.8 }, { midis: [a, b], at: 2, dur: 1.3 }],
    options: fillOptions(c, id, pool, []).map((o) => ({ id: o, label: ivLabel(o) })), answer: id, explain: l(`${interval(id).vi}: ${interval(id).semitones} nửa cung.`, `${interval(id).en}: ${interval(id).semitones} semitones.`) }
}
const earChord: Gen = (c) => {
  const pool = c.p.pool ?? (c.level <= 2 ? ['maj', 'min'] : CH_BY_LEVEL(c.level)), { id, ps } = goodChord({ ...c, p: { ...c.p, pool } }), ms = ps.map(toMidi)
  return { ...base(c), kind: 'choice', title: l('Nghe màu hợp âm', 'Hear the chord quality'), comps: ['ear', 'chords'], difficulty: diff(Math.max(c.level, 2), pool.length), prompt: l('Hợp âm này thuộc loại nào?', 'Which chord quality is this?'), cue: [{ midis: ms, at: 0, dur: 1.5 }, ...ms.map((m, i) => ({ midis: [m], at: 1.8 + i * 0.45, dur: 0.5 }))],
    options: fillOptions(c, id, pool, []).map((o) => ({ id: o, label: l(chordDef(o).vi, chordDef(o).en) })), answer: id, explain: l(`${chordDef(id).vi}: ${chordDef(id).feel.toLowerCase()}.`, chordDef(id).en) }
}
const earScale: Gen = (c) => {
  const pool = c.p.pool ?? (c.level <= 3 ? ['major', 'minor'] : c.level <= 5 ? ['major', 'minor', 'harmonic', 'majorPentatonic'] : SCALES.map((s) => s.id).filter((s) => s !== 'locrian')), id = c.r.pick(pool)
  const ps = scalePitches(fromMidi(c.r.int(57, 64), true), id).map(toMidi)
  return { ...base(c), kind: 'choice', title: l('Nghe âm giai', 'Hear the scale'), comps: ['ear', 'scales'], difficulty: diff(Math.max(c.level, 3), pool.length), prompt: l('Âm giai này thuộc loại nào?', 'Which scale is this?'), cue: ps.map((m, i) => ({ midis: [m], at: i * 0.38, dur: 0.45 })),
    options: fillOptions(c, id, pool, []).map((o) => ({ id: o, label: l(scaleDef(o).vi, scaleDef(o).en) })), answer: id, explain: l(scaleDef(id).note, scaleDef(id).en) }
}
const earMelody: Gen = (c) => {
  const n = c.level <= 1 ? 3 : c.level <= 3 ? 4 : 6, sc = scalePitches(parsePitch('C4'), 'major').slice(0, c.level <= 2 ? 5 : 8)
  let pos = 0
  const idx = [0, ...Array.from({ length: n - 1 }, () => (pos = clamp(pos + c.r.pick(c.level <= 1 ? [-1, 1, 1] : [-2, -1, 1, 2, 2]), 0, sc.length - 1)))]
  const ps = idx.map((i) => sc[i]!)
  return { ...base(c), kind: 'keys', title: l('Ghi lại giai điệu', 'Melodic dictation'), comps: ['ear', 'notes'], difficulty: diff(Math.max(c.level, 1), 8), prompt: l('Nghe rồi chơi lại giai điệu. Nốt đầu là Đô giữa', 'Listen, then play the melody back. It starts on middle C'), cue: ps.map((p, i) => ({ midis: [toMidi(p)], at: i * 0.6, dur: 0.6 })),
    steps: ps.map((p) => [toMidi(p)]), anyOctave: false, explain: l(`Giai điệu: ${ps.map((p) => pretty(pcName(p))).join(' ')}.`, ps.map((p) => pretty(pcName(p))).join(' ')) }
}
const earProgression: Gen = (c) => {
  const pool = c.p.pool ?? (c.level <= 4 ? ['I–IV–V–I', 'I–V–vi–IV', 'I–vi–IV–V'] : ['I–IV–V–I', 'I–V–vi–IV', 'I–vi–IV–V', 'ii7–V7–Imaj7', 'vi–IV–I–V']), ans = c.r.pick(pool), k = c.r.pick(['C', 'D', 'F', 'G'])
  let prev: Pitch[] | null = null
  const cue = ans.split('–').map((n, i) => { const ch = romanToChord(n, k), v = voiceLead(prev, ch.root, ch.id, 62); prev = v; return { midis: [toMidi({ ...ch.root, octave: 2 }) + (toMidi({ ...ch.root, octave: 2 }) < 40 ? 12 : 0), ...v.map(toMidi)], at: i * 1.1, dur: 1.1 } })
  return { ...base(c), kind: 'choice', title: l('Nghe vòng hòa âm', 'Hear the progression'), comps: ['ear', 'chords', 'theory'], difficulty: diff(Math.max(c.level, 4), pool.length), prompt: l('Vòng hòa âm nào vừa được chơi?', 'Which progression was played?'), cue, options: fillOptions(c, ans, pool, []).map((o) => ({ id: o, label: both(o) })), answer: ans, explain: l(`Chú ý bè trầm: ${ans} ở giọng ${keyLabel(k).vi}.`, `${ans} in ${k} major. Follow the bass.`) }
}
const earRhythm: Gen = (c) => rhythmTap({ ...c, p: { ...c.p, listen: true, measures: c.p.measures ?? 1, time: c.p.time ?? '4/4' } })

export const GENERATORS: Record<string, { run: Gen; title: L10n; minLevel: number }> = {
  findKey: { run: findKey, title: l('Tìm phím đàn', 'Find the key'), minLevel: 0 },
  noteId: { run: noteId, title: l('Đọc tên nốt', 'Name the note'), minLevel: 1 },
  staffToKey: { run: staffToKey, title: l('Từ khuông nhạc đến phím', 'Staff to keyboard'), minLevel: 1 },
  intervalId: { run: intervalId, title: l('Nhận biết quãng', 'Identify intervals'), minLevel: 2 },
  intervalBuild: { run: intervalBuild, title: l('Dựng quãng', 'Build intervals'), minLevel: 2 },
  chordBuild: { run: chordBuild, title: l('Dựng hợp âm', 'Build chords'), minLevel: 2 },
  chordId: { run: chordId, title: l('Gọi tên hợp âm', 'Name chords'), minLevel: 2 },
  inversionId: { run: inversionId, title: l('Nhận biết thể đảo', 'Identify inversions'), minLevel: 3 },
  keySigId: { run: keySigId, title: l('Đọc hóa biểu', 'Key signatures'), minLevel: 3 },
  scaleBuild: { run: scaleBuild, title: l('Dựng âm giai', 'Build scales'), minLevel: 2 },
  scalePlay: { run: scalePlay, title: l('Chạy âm giai', 'Play scales'), minLevel: 2 },
  arpeggioPlay: { run: arpeggioPlay, title: l('Hợp âm rải', 'Arpeggios'), minLevel: 3 },
  inversionPlay: { run: inversionPlay, title: l('Chơi thể đảo', 'Play inversions'), minLevel: 3 },
  fingerPattern: { run: fingerPattern, title: l('Mẫu năm ngón', 'Five-finger patterns'), minLevel: 1 },
  rhythmTap: { run: rhythmTap, title: l('Gõ tiết tấu', 'Tap rhythms'), minLevel: 0 },
  sightReading: { run: sightReading, title: l('Thị tấu', 'Sight-reading'), minLevel: 1 },
  coordination: { run: coordination, title: l('Phối hợp hai tay', 'Hand coordination'), minLevel: 2 },
  transpose: { run: transposeEx, title: l('Dịch giọng', 'Transposition'), minLevel: 4 },
  earHighLow: { run: earHighLow, title: l('Cao hay thấp', 'Higher or lower'), minLevel: 0 },
  earMatch: { run: earMatch, title: l('Tìm đúng cao độ', 'Match the pitch'), minLevel: 1 },
  earInterval: { run: earInterval, title: l('Nghe quãng', 'Hear intervals'), minLevel: 2 },
  earChord: { run: earChord, title: l('Nghe màu hợp âm', 'Hear chord quality'), minLevel: 2 },
  earInversion: { run: (c) => inversionId({ ...c, p: { ...c.p, listen: true } }), title: l('Nghe thể đảo', 'Hear inversions'), minLevel: 4 },
  earScale: { run: earScale, title: l('Nghe âm giai', 'Hear scales'), minLevel: 3 },
  earRhythm: { run: earRhythm, title: l('Gõ lại tiết tấu', 'Echo rhythms'), minLevel: 1 },
  earMelody: { run: earMelody, title: l('Ghi lại giai điệu', 'Melodic dictation'), minLevel: 1 },
  earProgression: { run: earProgression, title: l('Nghe vòng hòa âm', 'Hear progressions'), minLevel: 4 },
}
/** Ear exercise for harmonic dictation is covered by earProgression. */
export function generate(spec: GenSpec, seed: number): Exercise {
  const g = GENERATORS[spec.gen]
  if (!g) throw new Error(`Unknown generator "${spec.gen}"`)
  const p = spec.params ?? {}
  return g.run({ id: `${spec.gen}:${seed}`, gen: spec.gen, seed, p, level: p.level ?? g.minLevel, r: rng(`${spec.gen}|${seed}|${JSON.stringify(p)}`) })
}

/** Fixed catalogue of technique drills: every entry is a distinct, tested parameter set. */
export function techniqueCatalogue(): GenSpec[] {
  const out: GenSpec[] = []
  const majors = ['C', 'G', 'F', 'D', 'Bb', 'A', 'Eb', 'E', 'Ab', 'B', 'Db', 'F#'], minors = ['A', 'E', 'D', 'B', 'G', 'F#', 'C', 'C#', 'F', 'G#', 'Bb', 'Eb']
  const hands = ['R', 'L', 'B'] as const
  const keyLv = (i: number) => (i < 3 ? 2 : i < 5 ? 3 : i < 7 ? 4 : 5)
  for (const hand of hands) {
    majors.forEach((key, i) => { for (const octaves of [1, 2, 4]) out.push({ gen: 'scalePlay', params: { key, scale: 'major', hand, octaves, level: keyLv(i) + (octaves === 4 ? 3 : octaves - 1) + (hand === 'B' ? 1 : 0) } }) })
    for (const scale of ['minor', 'harmonic', 'melodic']) minors.forEach((key, i) => { for (const octaves of [1, 2]) out.push({ gen: 'scalePlay', params: { key, scale, hand, octaves, level: keyLv(i) + octaves + (hand === 'B' ? 1 : 0) } }) })
    majors.forEach((key, i) => { for (const octaves of [1, 2]) out.push({ gen: 'arpeggioPlay', params: { key, hand, octaves, level: keyLv(i) + octaves } }) })
    minors.forEach((key, i) => { for (const octaves of [1, 2]) out.push({ gen: 'arpeggioPlay', params: { key: key + 'm', hand, octaves, level: keyLv(i) + octaves } }) })
    for (const chord of ['7', 'maj7', 'm7', 'dim7']) majors.slice(0, 7).forEach((key) => out.push({ gen: 'arpeggioPlay', params: { key, chord, hand, octaves: 1, level: 5 } }))
    majors.forEach((key, i) => out.push({ gen: 'inversionPlay', params: { key, hand, level: keyLv(i) + 1 } }))
    minors.forEach((key, i) => out.push({ gen: 'inversionPlay', params: { key: key + 'm', hand, level: keyLv(i) + 1 } }))
    for (const key of ['C', 'G', 'D', 'F', 'A', 'E']) for (const pattern of Object.keys(FP)) out.push({ gen: 'fingerPattern', params: { key, pattern, hand, level: key === 'C' ? 1 : 2 } })
  }
  for (const pattern of Object.keys(ACC)) for (const key of ['C', 'G', 'F', 'D', 'Am', 'Em', 'Dm', 'Bb']) out.push({ gen: 'coordination', params: { pattern, key, level: pattern === 'whole' || pattern === 'half' ? 2 : pattern === 'alberti' ? 4 : 3 } })
  return out
}
