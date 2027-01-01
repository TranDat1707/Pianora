import { describe, expect, it } from 'vitest'
import * as T from '../src/core/theory.ts'
import { accidentals, checkPlayable, parseScore, stepsOf, transposeDef } from '../src/core/score.ts'
import { GENERATORS, generate, techniqueCatalogue } from '../src/core/generators.ts'
import { scaleFingering } from '../src/core/fingering.ts'
import { fitsRange } from '../src/core/exercise.ts'

const names = (ps: T.Pitch[]) => ps.map(T.pcName).join(' ')
describe('theory', () => {
  it.each([
    ['C4', 'major', 'C D E F G A B C'], ['G4', 'major', 'G A B C D E F# G'], ['F4', 'major', 'F G A Bb C D E F'], ['F#4', 'major', 'F# G# A# B C# D# E# F#'], ['Db4', 'major', 'Db Eb F Gb Ab Bb C Db'],
    ['A3', 'minor', 'A B C D E F G A'], ['A3', 'harmonic', 'A B C D E F G# A'], ['C4', 'melodic', 'C D Eb F G A B C'], ['D4', 'dorian', 'D E F G A B C D'], ['F4', 'lydian', 'F G A B C D E F'], ['A3', 'blues', 'A C D Eb E G A'],
  ])('%s %s', (t, s, want) => expect(names(T.scalePitches(T.parsePitch(t), s))).toBe(want))
  it.each([['C4', 'maj', 'C E G'], ['A3', 'min', 'A C E'], ['B3', 'dim', 'B D F'], ['G3', '7', 'G B D F'], ['B3', 'dim7', 'B D F Ab'], ['Eb4', 'maj7', 'Eb G Bb D'], ['C4', '13', 'C E G Bb D A'], ['G3', '7b9', 'G B D F Ab']])(
    'chord %s%s', (r, id, want) => expect(names(T.chordPitches(T.parsePitch(r), id))).toBe(want))
  it('inverts', () => {
    const c = T.chordPitches(T.parsePitch('C4'), 'maj')
    expect(T.invert(c, 1).map(T.pitchName)).toEqual(['E4', 'G4', 'C5'])
    expect(T.invert(c, 2).map(T.pitchName)).toEqual(['G4', 'C5', 'E5'])
  })
  it('handles B/C octave boundaries', () => {
    expect(T.midiOf('B3')).toBe(59); expect(T.midiOf('Cb4')).toBe(59); expect(T.midiOf('B#3')).toBe(60)
    expect(T.pitchName(T.transpose(T.parsePitch('B3'), 'm2'))).toBe('C4')
    expect(T.pitchName(T.transpose(T.parsePitch('C4'), 'm2', -1))).toBe('B3')
  })
  it('key signatures', () => expect(['C', 'G', 'A', 'F', 'Eb', 'Am', 'F#m', 'Cm', 'Db', 'F#'].map(T.keySignature)).toEqual([0, 1, 3, -1, -3, 0, 3, -3, -5, 6]))
  it('roman numerals', () => {
    const f = (n: string, k: string) => { const c = T.romanToChord(n, k); return T.chordSymbol(c.root, c.id) }
    expect(['I', 'ii', 'iii', 'IV', 'V7', 'vi', 'vii°', 'V/V', 'V7/vi', 'bVII'].map((n) => f(n, 'C'))).toEqual(['C', 'Dm', 'Em', 'F', 'G7', 'Am', 'Bdim', 'D', 'E7', 'Bb'])
    expect(['i', 'iv', 'V', 'VI', 'vii°'].map((n) => f(n, 'Am'))).toEqual(['Am', 'Dm', 'E', 'F', 'G#dim'])
  })
  it('identifies chords with inversion', () => {
    expect(T.identifyChord([64, 67, 72])[0]).toMatchObject({ symbol: 'C/E', inversion: 1 })
    expect(T.identifyChord([57, 60, 64, 67]).map((x) => x.symbol)).toEqual(['Am7', 'C6/A'])
    expect(T.identifyChord([60, 61, 62])).toEqual([])
  })
  it('interval naming', () => {
    const n = (a: string, b: string) => T.intervalBetween(T.parsePitch(a), T.parsePitch(b)).def?.id
    expect([n('C4', 'E4'), n('C4', 'Eb4'), n('E4', 'F4'), n('F4', 'B4'), n('B3', 'F4'), n('C4', 'C5')]).toEqual(['M3', 'm3', 'm2', 'A4', 'd5', 'P8'])
  })
  it('display names', () => expect([T.displayPc(T.parsePitchClass('Bb')), T.displayPc(T.parsePitchClass('F#'), 'vi'), T.displayPc(T.parsePitchClass('B'), 'vi')]).toEqual(['B♭', 'Fa thăng', 'Si']))
})
describe('score', () => {
  it('parses notes, chords, fingers, ties', () => {
    const s = parseScore({ id: 't', title: '', rh: "C4:q@1 D4@2' E4:h~ | E4:h [C4 E4]:h@1,3", lh: 'C3:w | r:w' })
    expect(s.notes.length).toBe(6)
    expect(s.notes.find((n) => n.name === 'E4')!.dur).toBe(4)
    expect(stepsOf(s.notes)[0]!.notes.map((n) => n.midi)).toEqual([48, 60])
  })
  it('rejects wrong measure lengths and unknown notes', () => {
    expect(() => parseScore({ id: 't', title: '', rh: 'C4:q D4' })).toThrow(/expected 4/)
    expect(() => parseScore({ id: 't', title: '', rh: 'H4:w' })).toThrow(/cannot read/)
    expect(() => parseScore({ id: 't', title: '', rh: 'C4:w', lh: 'C3:w | C3:w' })).toThrow(/hands/)
  })
  it('triplets add up', () => expect(parseScore({ id: 't', title: '', rh: 'C4:e3 D4 E4 F4:h.' }).length).toBe(4))
  it('accidentals follow key and measure', () => {
    const s = parseScore({ id: 't', title: '', key: 'G', rh: 'F#4:q F4 F4 F#4' })
    expect(accidentals(s.voices.R[0]!, 'G').flat()).toEqual([null, 'n', null, '#'])
  })
  it('transposes with spelling', () => expect(transposeDef({ id: 'a', title: '', rh: 'C4:q E4 G4 B4' }, 1, 2, 'D').rh).toBe('D4:q F#4 A4 C#5'))
})
describe('fingering', () => {
  it('matches standard tables', () => {
    expect(scaleFingering('C', 'major', 'R', 2)).toEqual([1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5])
    expect(scaleFingering('C', 'major', 'L', 1)).toEqual([5, 4, 3, 2, 1, 3, 2, 1])
    expect(scaleFingering('F', 'major', 'R', 1)).toEqual([1, 2, 3, 4, 1, 2, 3, 4])
    expect(scaleFingering('Bb', 'major', 'R', 1)).toEqual([4, 1, 2, 3, 1, 2, 3, 4])
  })
  it('never puts the thumb on a black key', () => {
    for (const sp of techniqueCatalogue().filter((s) => s.gen === 'scalePlay')) {
      const e = generate(sp, 1); if (e.kind !== 'play') continue
      for (const n of parseScore(e.def).notes) if (n.finger === 1) expect(T.isBlack(n.midi), `${JSON.stringify(sp.params)} ${n.name}`).toBe(false)
    }
  })
})
describe('generators', () => {
  const check = (spec: Parameters<typeof generate>[0], seed: number) => {
    const e = generate(spec, seed), where = `${spec.gen} ${JSON.stringify(spec.params)} #${seed}`
    expect(generate(spec, seed), where).toEqual(e)
    expect(e.comps.length, where).toBeGreaterThan(0)
    const lv = spec.params?.level ?? 1
    if (e.kind === 'play' || e.kind === 'rhythm') {
      const s = parseScore(e.def)
      expect(s.notes.length, where).toBeGreaterThan(0)
      expect(checkPlayable(s, lv <= 3 ? 9 : 12), where).toEqual([])
    } else if (e.kind === 'choice') {
      const ids = e.options.map((o) => o.id)
      expect(new Set(ids).size, where).toBe(ids.length)
      expect(ids.length, where).toBeGreaterThan(1)
      expect(ids, where).toContain(e.answer)
      if (e.staff) parseScore(e.staff)
    } else {
      expect(e.steps.every((s) => s.length > 0), where).toBe(true)
      if (e.staff) parseScore(e.staff)
    }
    return e
  }
  it.each(Object.keys(GENERATORS))('%s is valid over levels and seeds', (gen) => {
    for (let lv = GENERATORS[gen]!.minLevel; lv <= 10; lv++) for (let s = 0; s < 40; s++) check({ gen, params: { level: lv } }, s)
  })
  it('technique catalogue: unique, valid, within 88 keys', () => {
    const cat = techniqueCatalogue()
    expect(new Set(cat.map((c) => JSON.stringify(c))).size).toBe(cat.length)
    for (const c of cat) check(c, 1)
    expect(cat.length).toBeGreaterThan(700)
  })
  it('beginner sight-reading stays in one hand position and on 49 keys', () => {
    for (let s = 0; s < 100; s++) {
      const e = check({ gen: 'sightReading', params: { level: 1 } }, s)
      if (e.kind !== 'play') throw new Error()
      const ms = parseScore(e.def).notes.map((n) => n.midi)
      expect(Math.max(...ms) - Math.min(...ms)).toBeLessThanOrEqual(7)
      expect(fitsRange(e, 36, 84)).toBe(true)
    }
  })
})
