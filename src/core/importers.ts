/** MIDI and MusicXML import, MIDI export. Everything ends up in the same ScoreDef the rest of the app uses. */
import { unzipSync, strFromU8 } from 'fflate'
import { fromMidi, keySignature, midiOf, pitchName } from './theory.ts'
import { measureLength, parseScore, r6, splitDuration, type Hand, type Score, type ScoreDef } from './score.ts'

export interface RawNote { midi: number; start: number; dur: number; hand: Hand; name?: string }
export interface ImportResult { def: ScoreDef; warnings: string[] }

/** Quantise raw notes (in quarter units) and write them in the app's notation. */
export function notesToDef(notes: RawNote[], meta: { id: string; title: string; key: string; time: [number, number]; tempo: number }, grid = 0.25): ScoreDef {
  if (!notes.length) throw new Error('Tệp không chứa nốt nhạc nào / The file contains no notes')
  const mlen = measureLength(meta.time), q = (x: number) => r6(Math.round(x / grid) * grid), flats = keySignature(meta.key) < 0
  const total = Math.ceil(Math.max(...notes.map((n) => q(n.start) + Math.max(grid, q(n.dur)))) / mlen - 1e-6)
  const voice = (hand: Hand): string | undefined => {
    const hs = notes.filter((n) => n.hand === hand)
    if (!hs.length) return undefined
    const groups = new Map<number, { names: string[]; dur: number }>()
    for (const n of hs) {
      const s = q(n.start), name = n.name ?? pitchName(fromMidi(n.midi, flats)), g = groups.get(s) ?? { names: [], dur: 0 }
      if (!g.names.some((x) => midiOf(x) === n.midi)) g.names.push(name)
      g.dur = Math.max(g.dur, Math.max(grid, q(n.dur))); groups.set(s, g)
    }
    const starts = [...groups.keys()].sort((a, b) => a - b), bars: string[][] = Array.from({ length: total }, () => [])
    const put = (from: number, len: number, body: string | null) => {
      let t = from, left = len
      while (left > 1e-4) {
        const bar = Math.floor(t / mlen + 1e-6), room = r6(Math.min(left, (bar + 1) * mlen - t))
        const codes = splitDuration(room) ?? []
        codes.forEach((c, i) => bars[bar]!.push(body ? `${body}:${c}${left - room > 1e-4 || i < codes.length - 1 ? '~' : ''}` : `r:${c}`))
        t = r6(t + room); left = r6(left - room)
      }
    }
    let t = 0
    starts.forEach((s, i) => {
      if (s > t + 1e-4) put(t, r6(s - t), null)
      const g = groups.get(s)!, next = starts[i + 1] ?? total * mlen, len = r6(Math.min(g.dur, next - s))
      g.names.sort((a, b) => midiOf(a) - midiOf(b))
      put(s, len, g.names.length > 1 ? `[${g.names.join(' ')}]` : g.names[0]!)
      t = r6(s + len)
    })
    if (t < total * mlen - 1e-4) put(t, r6(total * mlen - t), null)
    return bars.map((b) => b.join(' ')).join(' | ')
  }
  const rh = voice('R'), lh = voice('L')
  const def: ScoreDef = { id: meta.id, title: meta.title, key: meta.key, time: meta.time.join('/'), tempo: Math.round(meta.tempo), ...(rh ? { rh } : {}), ...(lh ? { lh } : {}) }
  parseScore(def)
  return def
}
const MAJOR_KEYS: Record<number, string> = { 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#', '-1': 'F', '-2': 'Bb', '-3': 'Eb', '-4': 'Ab', '-5': 'Db', '-6': 'Gb', '-7': 'Cb' }
const MINOR_KEYS: Record<number, string> = { 0: 'Am', 1: 'Em', 2: 'Bm', 3: 'F#m', 4: 'C#m', 5: 'G#m', 6: 'D#m', 7: 'A#m', '-1': 'Dm', '-2': 'Gm', '-3': 'Cm', '-4': 'Fm', '-5': 'Bbm', '-6': 'Ebm', '-7': 'Abm' }

export function parseMidi(data: Uint8Array, id: string, title: string): ImportResult {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), warnings: string[] = []
  let p = 0
  const str = (n: number) => { const s = String.fromCharCode(...data.subarray(p, p + n)); p += n; return s }
  if (data.length < 14 || str(4) !== 'MThd') throw new Error('Không phải tệp MIDI hợp lệ / Not a valid MIDI file')
  const hl = v.getUint32(p); p += 4
  const ntr = v.getUint16(p + 2), div = v.getUint16(p + 4); p += hl
  if (div & 0x8000) throw new Error('MIDI dùng SMPTE chưa được hỗ trợ / SMPTE-timed MIDI is not supported')
  let tempo = 120, time: [number, number] = [4, 4], key = 'C', tempos = 0, times = 0
  const tracks: RawNote[][] = []
  for (let t = 0; t < ntr && p + 8 <= data.length; t++) {
    const tag = str(4), len = v.getUint32(p); p += 4
    const end = Math.min(data.length, p + len)
    if (tag !== 'MTrk') { p = end; continue }
    let tick = 0, status = 0
    const on = new Map<number, { at: number }[]>(), out: RawNote[] = []
    const vlq = () => { let x = 0, b; do { b = data[p++]!; x = (x << 7) | (b & 0x7f) } while (b & 0x80 && p < end); return x }
    while (p < end) {
      tick += vlq()
      if (data[p]! & 0x80) status = data[p++]!
      if (status === 0xff) {
        const type = data[p++]!, n = vlq()
        if (type === 0x51 && !tempos++) tempo = 60000000 / ((data[p]! << 16) | (data[p + 1]! << 8) | data[p + 2]!)
        if (type === 0x58 && !times++) time = [data[p]!, 2 ** data[p + 1]!]
        if (type === 0x59) { const sf = v.getInt8(p), mi = data[p + 1]; key = (mi ? MINOR_KEYS : MAJOR_KEYS)[sf] ?? 'C' }
        p += n
      } else if (status === 0xf0 || status === 0xf7) p += vlq()
      else {
        const hi = status & 0xf0, ch = status & 0x0f, a = data[p++]!, b = hi === 0xc0 || hi === 0xd0 ? 0 : data[p++]!
        if (ch === 9) continue // percussion
        if (hi === 0x90 && b > 0) on.set(a, [...(on.get(a) ?? []), { at: tick }])
        else if (hi === 0x80 || hi === 0x90) { const s = on.get(a)?.shift(); if (s) out.push({ midi: a, start: s.at / div, dur: Math.max(0.05, (tick - s.at) / div), hand: 'R' }) }
      }
    }
    p = end
    if (out.length) tracks.push(out)
  }
  if (tempos > 1) warnings.push('Tệp có nhiều tempo; ứng dụng dùng tempo đầu tiên. / Only the first tempo is used.')
  if (times > 1) warnings.push('Tệp đổi số chỉ nhịp giữa bài; ứng dụng dùng loại nhịp đầu tiên. / Only the first time signature is used.')
  const avg = (t: RawNote[]) => t.reduce((a, n) => a + n.midi, 0) / t.length
  let notes: RawNote[]
  if (tracks.length === 2) { const [a, b] = tracks as [RawNote[], RawNote[]]; const rightFirst = avg(a) >= avg(b); notes = [...a.map((n) => ({ ...n, hand: (rightFirst ? 'R' : 'L') as Hand })), ...b.map((n) => ({ ...n, hand: (rightFirst ? 'L' : 'R') as Hand }))] }
  else { notes = tracks.flat().map((n) => ({ ...n, hand: (n.midi >= 60 ? 'R' : 'L') as Hand })); warnings.push('Tay trái/phải được chia tại Đô giữa vì tệp không có đúng hai track. / Hands were split at middle C.') }
  warnings.push('Nốt được làm tròn về lưới móc kép; liên ba có thể bị lệch. / Notes are quantised to sixteenths; triplets may shift.')
  return { def: notesToDef(notes, { id, title, key, time, tempo }), warnings }
}

export function parseMusicXml(xml: string, id: string, fallbackTitle: string): ImportResult {
  const doc = new DOMParser().parseFromString(xml, 'application/xml'), warnings: string[] = []
  if (doc.querySelector('parsererror') || !doc.querySelector('score-partwise')) throw new Error('Không đọc được MusicXML dạng score-partwise / Not a readable score-partwise MusicXML file')
  const txt = (e: Element | Document, s: string) => e.querySelector(s)?.textContent?.trim()
  const title = txt(doc, 'work > work-title') ?? txt(doc, 'movement-title') ?? fallbackTitle
  const parts = [...doc.querySelectorAll('score-partwise > part')]
  if (parts.length > 2) warnings.push('Chỉ nhập hai bè đầu tiên. / Only the first two parts were imported.')
  let time: [number, number] = [4, 4], key = 'C', seenTime = false, seenKey = false, tempo = 90, grace = false, multi = false, triplet = false
  const notes: RawNote[] = []
  parts.slice(0, 2).forEach((part, pi) => {
    let div = 1, barStart = 0
    const ties = new Map<string, RawNote>()
    for (const m of part.querySelectorAll(':scope > measure')) {
      let t = 0, last = 0, max = 0
      for (const el of m.children) {
        if (el.tagName === 'attributes') {
          div = Number(txt(el, 'divisions') ?? div)
          const b = txt(el, 'time > beats'), bt = txt(el, 'time > beat-type')
          if (b && bt) { const nt: [number, number] = [Number(b), Number(bt)]; if (!seenTime) { time = nt; seenTime = true } else if (nt.join() !== time.join()) multi = true }
          const f = txt(el, 'key > fifths')
          if (f && !seenKey) { key = (txt(el, 'key > mode') === 'minor' ? MINOR_KEYS : MAJOR_KEYS)[Number(f)] ?? 'C'; seenKey = true }
        } else if (el.tagName === 'direction' || el.tagName === 'sound') {
          const s = el.tagName === 'sound' ? el : el.querySelector('sound'), x = Number(s?.getAttribute('tempo')); if (x && !notes.length) tempo = x
        } else if (el.tagName === 'backup') t -= Number(txt(el, 'duration')) / div
        else if (el.tagName === 'forward') t += Number(txt(el, 'duration')) / div
        else if (el.tagName === 'note') {
          if (el.querySelector('grace')) { grace = true; continue }
          if (el.querySelector('time-modification')) triplet = true
          const d = Number(txt(el, 'duration') ?? 0) / div, chord = !!el.querySelector(':scope > chord'), at = chord ? last : t
          if (!chord) { last = t; t += d }
          max = Math.max(max, t)
          const step = txt(el, 'pitch > step')
          if (!step) continue
          const alter = Number(txt(el, 'pitch > alter') ?? 0), name = step + (alter > 0 ? '#'.repeat(alter) : 'b'.repeat(-alter)) + txt(el, 'pitch > octave')
          const staff = txt(el, 'staff'), hand: Hand = staff ? (staff === '2' ? 'L' : 'R') : pi === 1 ? 'L' : 'R', k = hand + name
          const types = [...el.querySelectorAll(':scope > tie')].map((x) => x.getAttribute('type')), held = types.includes('stop') ? ties.get(k) : undefined
          let n: RawNote
          if (held) { held.dur = r6(held.dur + d); n = held } else { n = { midi: midiOf(name), name, start: barStart + at, dur: d, hand }; notes.push(n) }
          if (types.includes('start')) ties.set(k, n); else ties.delete(k)
        }
      }
      barStart += m.getAttribute('implicit') === 'yes' ? max : measureLength(time)
    }
  })
  if (doc.querySelector('repeat')) warnings.push('Dấu lặp không được chơi lại; bài chạy một lượt từ đầu đến cuối. / Repeats are not played again.')
  if (grace) warnings.push('Nốt hoa mỹ đã được bỏ qua. / Grace notes were skipped.')
  if (multi) warnings.push('Bài đổi số chỉ nhịp; ứng dụng dùng loại nhịp đầu tiên. / Only the first time signature is used.')
  if (triplet) warnings.push('Liên ba được làm tròn về lưới gần nhất. / Triplets were rounded to the nearest grid.')
  return { def: notesToDef(notes, { id, title, key, time, tempo }, 0.25), warnings }
}
export function parseMxl(data: Uint8Array, id: string, title: string): ImportResult {
  const files = unzipSync(data, { filter: (f) => /\.(xml|musicxml)$/i.test(f.name) && f.originalSize < 2e7 })
  const container = files['META-INF/container.xml'], root = container && /full-path="([^"]+)"/.exec(strFromU8(container))?.[1]
  const name = root && files[root] ? root : Object.keys(files).find((f) => !f.startsWith('META-INF'))
  if (!name) throw new Error('Tệp MXL không chứa bản nhạc / No score inside the MXL file')
  return parseMusicXml(strFromU8(files[name]!), id, title)
}

/** Format 0 MIDI file from seconds-based events. */
export function writeMidi(events: { midi: number; t: number; dur: number; vel: number }[], tempo = 120): Uint8Array {
  const div = 480, tk = (s: number) => Math.round((s * tempo * div) / 60)
  const ev = events.flatMap((e) => [{ t: tk(e.t), d: [0x90, e.midi, Math.max(1, Math.min(127, Math.round(e.vel)))] }, { t: tk(e.t + e.dur), d: [0x80, e.midi, 0] }]).sort((a, b) => a.t - b.t || a.d[0]! - b.d[0]!)
  const vlq = (n: number) => { const o = [n & 0x7f]; while ((n >>= 7)) o.unshift((n & 0x7f) | 0x80); return o }
  const us = Math.round(60000000 / tempo), body = [0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255]
  let last = 0
  for (const e of ev) { body.push(...vlq(e.t - last), ...e.d); last = e.t }
  body.push(0, 0xff, 0x2f, 0)
  const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, div >> 8, div & 255, 0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body])
}
export const scoreToMidi = (s: Score, tempo = s.tempo) => writeMidi(s.notes.map((n) => ({ midi: n.midi, t: (n.start * 60) / tempo, dur: (n.dur * 60) / tempo, vel: 75 })), tempo)
