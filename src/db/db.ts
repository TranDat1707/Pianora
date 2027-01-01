import Dexie, { type Table } from 'dexie'
import type { CompetencyId } from '../core/competency.ts'
import { COMPETENCY_IDS } from '../core/competency.ts'
import { emptySkills, newSkill, type GoalId, type Plan, type ReviewItem, type Skills, type SkillState } from '../core/adaptive.ts'
import type { Exercise, GenSpec } from '../core/exercise.ts'
import type { Report } from '../core/scoring.ts'
import type { ScoreDef } from '../core/score.ts'

export interface Profile {
  id: 'me'; name: string; createdAt: number; experience: string; instrument: string; keys: number; pedal: boolean; mic: boolean; midi: boolean
  goals: GoalId[]; paths: string[]; minutes: number; flexible: boolean; style: string; level: number; placed: boolean; weeklyGoalDays: number; busyUntil: number | null
}
export interface Settings {
  id: 'settings'; lang: 'vi' | 'en'; theme: 'system' | 'light' | 'dark'; naming: 'intl' | 'vi'; labels: 'all' | 'c' | 'none'; volume: number; reducedMotion: boolean; threshold: number
  latTouch: number; latKeyboard: number; latMidi: number; latMic: number; echoMidi: boolean; a4: number; noise: number; lo: number; hi: number; view: 'sheet' | 'falling' | 'both'; fingers: boolean; metronome: boolean
}
export interface Attempt { id?: number; at: number; day: string; source: 'lesson' | 'drill' | 'song' | 'ear' | 'placement' | 'theory'; refId: string; title: string; gen?: string; spec?: GenSpec; seed?: number; comps: CompetencyId[]; score: number; difficulty: number; assist: number; mode?: string; tempo?: number; report?: Report; confusion?: [string, string]; def?: ScoreDef }
export interface LessonProgress { lessonId: string; step: number; startedAt: number; updatedAt: number; completedAt: number | null; quiz: number | null; challenge: number | null; self: number | null; needsInstrument: boolean }
export interface TimeLog { id?: number; day: string; kind: string; seconds: number }
export interface SessionRow { id?: number; at: number; day: string; planned: number; seconds: number; size: string; done: number; total: number; note: string }
export interface SkillSnap { id?: number; day: string; comp: CompetencyId; ability: number }
export interface Recording { id?: number; at: number; name: string; kind: 'audio' | 'midi'; blob?: Blob; events?: { midi: number; t: number; dur: number; vel: number }[]; seconds: number; songId?: string }
export interface UserSong { id: string; at: number; def: ScoreDef | null; pdf?: Blob; title: string; composer: string; source: string; warnings: string[] }
export interface SongState { songId: string; status: 'wish' | 'learning' | 'mastered' | 'none'; favorite: boolean; bestTempo: number; best: number; updatedAt: number }
export interface Journal { id?: number; at: number; day: string; text: string; mood: number; hard: string }
export interface TutorMsg { id?: number; at: number; role: 'user' | 'tutor'; text: string; origin: 'user' | 'local' | 'ai'; links?: { to: string; label: string }[] }
export interface Achievement { id: string; at: number }
export interface CustomContent { id: string; at: number; kind: 'lesson' | 'song' | 'exam'; data: unknown }

export const SCHEMA = 1
class PianoraDB extends Dexie {
  profile!: Table<Profile, string>; settings!: Table<Settings, string>; skills!: Table<SkillState, string>; snaps!: Table<SkillSnap, number>; attempts!: Table<Attempt, number>
  lessons!: Table<LessonProgress, string>; reviews!: Table<ReviewItem, string>; time!: Table<TimeLog, number>; sessions!: Table<SessionRow, number>; plans!: Table<Plan & { id: string }, string>
  recordings!: Table<Recording, number>; songs!: Table<UserSong, string>; songState!: Table<SongState, string>; journal!: Table<Journal, number>; tutor!: Table<TutorMsg, number>
  achievements!: Table<Achievement, string>; custom!: Table<CustomContent, string>
  constructor() {
    super('pianora')
    // Add later versions below with .upgrade(); never edit a released version.
    this.version(SCHEMA).stores({
      profile: 'id', settings: 'id', skills: 'id', snaps: '++id, day, comp, &[day+comp]', attempts: '++id, at, day, source, refId, gen', lessons: 'lessonId, updatedAt, completedAt', reviews: 'lessonId, due',
      time: '++id, day, &[day+kind]', sessions: '++id, at, day', plans: 'id, date', recordings: '++id, at, songId', songs: 'id, at', songState: 'songId, status', journal: '++id, at, day', tutor: '++id, at', achievements: 'id, at', custom: 'id, kind',
    })
  }
}
export const db = new PianoraDB()

export const DEFAULT_SETTINGS: Settings = { id: 'settings', lang: 'vi', theme: 'system', naming: 'intl', labels: 'all', volume: 0.8, reducedMotion: false, threshold: 80, latTouch: 0, latKeyboard: 0, latMidi: 0, latMic: 60, echoMidi: true, a4: 440, noise: 0.002, lo: 21, hi: 108, view: 'both', fingers: true, metronome: true }
export async function loadSkills(): Promise<Skills> {
  const s = emptySkills()
  for (const r of await db.skills.toArray()) if (COMPETENCY_IDS.includes(r.id)) s[r.id] = { ...newSkill(r.id), ...r }
  return s
}

/* ---------- Backup ---------- */
export interface Backup { app: 'pianora'; schema: number; exportedAt: string; tables: Record<string, unknown[]> }
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b) })
const unb64 = (s: string) => { const m = /^data:([^,]*?)(?:;base64)?,(.*)$/s.exec(s); if (!m) throw new Error('blob'); const bin = atob(m[2]!); return new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: m[1]! }) }
export async function exportAll(withMedia: boolean): Promise<Backup> {
  const tables: Record<string, unknown[]> = {}
  for (const t of db.tables) {
    const rows = await t.toArray() as Record<string, unknown>[]
    tables[t.name] = await Promise.all(rows.filter((r) => withMedia || !(r.blob instanceof Blob)).map(async (r) => {
      const o = { ...r }
      for (const k of ['blob', 'pdf']) if (o[k] instanceof Blob) { if (withMedia) o[k] = { $blob: await b64(o[k] as Blob) }; else delete o[k] }
      return o
    }))
  }
  return { app: 'pianora', schema: SCHEMA, exportedAt: new Date().toISOString(), tables }
}
/** Validates everything before touching existing data; the whole import is one transaction. */
export async function importAll(raw: unknown): Promise<number> {
  const b = raw as Backup
  if (!b || b.app !== 'pianora' || typeof b.tables !== 'object' || !b.tables) throw new Error('Tệp này không phải bản sao lưu Pianora / Not a Pianora backup')
  if (b.schema > SCHEMA) throw new Error('Bản sao lưu đến từ phiên bản mới hơn, hãy cập nhật ứng dụng / Backup is from a newer version')
  const rows: Record<string, unknown[]> = {}
  for (const t of db.tables) {
    const list = b.tables[t.name] ?? []
    if (!Array.isArray(list)) throw new Error(`Bảng "${t.name}" bị hỏng / Table "${t.name}" is damaged`)
    const pk = t.schema.primKey
    rows[t.name] = list.map((r) => {
      if (!r || typeof r !== 'object') throw new Error(`Bảng "${t.name}" có dòng hỏng / Damaged row in "${t.name}"`)
      const o = { ...(r as Record<string, unknown>) }
      if (!pk.auto && typeof o[pk.keyPath as string] !== 'string') throw new Error(`Bảng "${t.name}" thiếu khóa / Missing key in "${t.name}"`)
      for (const k of ['blob', 'pdf']) { const x = o[k] as { $blob?: string } | undefined; if (x?.$blob) o[k] = unb64(x.$blob) }
      return o
    })
  }
  if (!rows.profile!.length) throw new Error('Bản sao lưu không có hồ sơ người học / Backup has no learner profile')
  let n = 0
  await db.transaction('rw', db.tables, async () => { for (const t of db.tables) { await t.clear(); await t.bulkPut(rows[t.name]!); n += rows[t.name]!.length } })
  return n
}
export type { Exercise }
