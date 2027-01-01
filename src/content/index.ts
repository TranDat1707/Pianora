import curriculum from './generated/curriculum.json'
import songs from './generated/songs.json'
import paths from './generated/paths.json'
import type { Lesson, Level, Module, Path, Song, Topic } from './schema.ts'
import type { L10n } from '../core/exercise.ts'

export interface LessonMeta { id: string; title: L10n; min: number; pre: string[]; comps: string[]; learn: string[]; real: boolean }
export type ModuleMeta = Module & { lessons: LessonMeta[]; planned: L10n[] }
export type LevelMeta = Omit<Level, 'modules'> & { modules: ModuleMeta[] }
export const LEVELS = curriculum.levels as unknown as LevelMeta[]
export const SONGS = songs as unknown as Song[]
export const PATHS = paths as unknown as Path[]
export const LESSON_ORDER = LEVELS.flatMap((l) => l.modules.flatMap((m) => m.lessons.map((x) => ({ ...x, level: l.level, module: m.id, moduleTitle: m.title }))))
const byId = new Map(LESSON_ORDER.map((x) => [x.id, x]))
export const findLesson = (id: string) => byId.get(id)
export const findModule = (id: string) => { for (const l of LEVELS) { const m = l.modules.find((x) => x.id === id); if (m) return { level: l, module: m } } return undefined }
/** Lesson text is split per level, so opening the app does not load every lesson. */
const files = import.meta.glob('./generated/L*.json') as Record<string, () => Promise<{ default: Record<string, Lesson> }>>
export async function loadLesson(id: string): Promise<Lesson | null> {
  const m = byId.get(id); if (!m) return null
  return (await files[`./generated/L${m.level}.json`]!()).default[id] ?? null
}
export const loadTheory = async () => (await import('./generated/theory.json')).default as unknown as Topic[]
export const loadTerms = async () => (await import('./generated/terms.json')).default as unknown as [string, string, string][]
