import { engine } from './engine.ts'
import { onNote } from './input.ts'
import { db, type Recording } from '../db/db.ts'
/** Records played notes, and optionally sound. Everything stays in this browser's database. */
export type RecKind = 'notes' | 'app' | 'mic'
export const audioSupported = () => typeof MediaRecorder !== 'undefined'
let cur: { stop: () => Promise<Omit<Recording, 'id' | 'name' | 'at'>> } | null = null
export const recording = () => !!cur
export async function startRecording(kind: RecKind): Promise<void> {
  if (cur) return
  await engine.start()
  const t0 = engine.now, wall = Date.now(), ev: { midi: number; t: number; dur: number; vel: number }[] = [], open = new Map<number, number>()
  const off = onNote((e) => { if (e.type === 'on') { open.set(e.midi, ev.length); ev.push({ midi: e.midi, t: Math.max(0, e.at - t0), dur: 0.4, vel: e.vel }) } else { const i = open.get(e.midi); if (i !== undefined) { ev[i]!.dur = Math.max(0.05, e.at - t0 - ev[i]!.t); open.delete(e.midi) } } })
  let mr: MediaRecorder | null = null, stream: MediaStream | null = null; const chunks: Blob[] = []
  if (kind !== 'notes') {
    try { stream = kind === 'mic' ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }) : engine.tapStream() } catch (e) { off(); throw e }
    mr = new MediaRecorder(stream); mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }; mr.start(1000)
  }
  cur = { stop: async () => {
    off(); const seconds = Math.round((Date.now() - wall) / 1000); let blob: Blob | undefined
    if (mr) { await new Promise<void>((ok) => { mr!.onstop = () => ok(); mr!.stop() }); blob = new Blob(chunks, { type: mr.mimeType }); if (kind === 'mic') stream!.getTracks().forEach((t) => t.stop()) }
    return { kind: blob ? 'audio' : 'midi', seconds, events: ev, ...(blob ? { blob } : {}) }
  } }
}
export async function stopRecording(name: string, songId?: string): Promise<number | null> {
  const c = cur; cur = null; if (!c) return null
  const r = await c.stop()
  if (!r.blob && !r.events?.length) return null
  return (await db.recordings.add({ ...r, name, at: Date.now(), ...(songId ? { songId } : {}) })) ?? null
}
export async function playEvents(ev: NonNullable<Recording['events']>): Promise<number> { return engine.cue(ev.map((e) => ({ midis: [e.midi], at: e.t, dur: e.dur, vel: e.vel }))) }
export function download(data: BlobPart, name: string, type: string) { const u = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000) }
