// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { parseMidi, parseMusicXml, parseMxl, scoreToMidi } from '../src/core/importers.ts'
import { parseScore } from '../src/core/score.ts'
import { createTracker, rmsOf, yin } from '../src/core/pitch.ts'
import { midiToFreq } from '../src/core/theory.ts'

const XML = `<?xml version="1.0"?><score-partwise><work><work-title>Thử</work-title></work><part-list/><part id="P1">
<measure number="1"><attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff></note><note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff></note>
<note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>4</duration><tie type="start"/><staff>1</staff></note>
<backup><duration>6</duration></backup><note><pitch><step>G</step><octave>2</octave></pitch><duration>6</duration><staff>2</staff></note></measure>
<measure number="2"><note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><staff>1</staff></note><note><rest/><duration>4</duration></note></measure></part></score-partwise>`
describe('import', () => {
  it('reads MusicXML with chords, ties, two staves', () => {
    const { def } = parseMusicXml(XML, 'x', 'f'), s = parseScore(def)
    expect(def).toMatchObject({ title: 'Thử', key: 'G', time: '3/4' })
    expect(s.notes.map((n) => [n.name, n.start, n.dur, n.hand])).toEqual([['G2', 0, 3, 'L'], ['G4', 0, 1, 'R'], ['B4', 0, 1, 'R'], ['F#4', 1, 3, 'R']])
  })
  it('reads MXL', () => expect(parseMxl(zipSync({ 'META-INF/container.xml': strToU8('<rootfile full-path="a.xml"/>'), 'a.xml': strToU8(XML) }), 'x', 'f').def.title).toBe('Thử'))
  it('rejects garbage', () => { expect(() => parseMusicXml('<html/>', 'x', 'f')).toThrow(); expect(() => parseMidi(new Uint8Array(50), 'x', 'f')).toThrow(/MIDI/) })
  it('MIDI round trip', () => {
    const s = parseScore({ id: 'a', title: '', tempo: 90, rh: 'C4:q. D4:e [E4 G4]:h | C5:w', lh: 'C3:h G2 | C3:w' })
    const { def } = parseMidi(scoreToMidi(s), 'b', 'T'), b = parseScore(def)
    expect(def.tempo).toBe(90); expect(b.notes.map((n) => [n.midi, n.start, n.dur])).toEqual(s.notes.map((n) => [n.midi, n.start, n.dur]))
  })
})
const SR = 44100
/** Piano-like tone: decaying harmonics plus noise. */
const tone = (midi: number, n: number, noise = 0.002, from = 0) => Float32Array.from({ length: n }, (_, i) => { const t = (i + from) / SR, f = midiToFreq(midi); let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * h * t) / h ** 1.3; return v * 0.15 * Math.exp(-t * 1.5) + (Math.sin(i * 12.9898) * 43758.5453 % 1) * noise })
describe('pitch detection (synthetic signals, not a real piano)', () => {
  it('finds C2..C7', () => { for (let m = 36; m <= 96; m++) expect(yin(tone(m, 4096), SR)?.midi, String(m)).toBe(m) })
  it('returns null on noise and silence', () => { expect(yin(new Float32Array(2048), SR)).toBeNull(); let x = 1; expect(yin(Float32Array.from({ length: 2048 }, () => { x = (x * 16807) % 2147483647; return x / 2147483647 - 0.5 }), SR)).toBeNull() })
  it('follows A4 tuning', () => expect(yin(tone(69, 4096), SR, 442)!.cents).toBeLessThan(-5))
  it('tracker reports a repeated note twice and ignores hum', () => {
    const tr = createTracker({ noiseFloor: 0.001 }), got: number[] = []
    const feed = (b: Float32Array) => { const r = tr(yin(b, SR), rmsOf(b)); if (r) got.push(r.midi) }
    const hop = 1024
    for (const m of [60, 60, 64]) for (let i = 0; i < 20; i++) feed(tone(m, 2048, 0.001, i * hop))
    expect(got).toEqual([60, 60, 64])
  })
})
