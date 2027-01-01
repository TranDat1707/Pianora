import type { CompetencyId } from './competency.ts'
import type { ScoreDef, Hand } from './score.ts'
import { parseScore } from './score.ts'
export interface L10n { vi: string; en: string }
export const l = (vi: string, en: string): L10n => ({ vi, en })
/** Simple audio cue: groups of notes at a time (seconds). */
export interface Cue { midis: number[]; at: number; dur: number; vel?: number }

interface Base {
  id: string
  gen: string
  seed: number
  params: GenParams
  title: L10n
  comps: CompetencyId[]
  /** 0-100, compared with the learner's proficiency. */
  difficulty: number
}
export interface PlayExercise extends Base { kind: 'play'; def: ScoreDef }
export interface RhythmExercise extends Base { kind: 'rhythm'; def: ScoreDef; hideNotation?: boolean }
export interface ChoiceExercise extends Base {
  kind: 'choice'; prompt: L10n; cue?: Cue[]; staff?: ScoreDef; keys?: number[]
  options: { id: string; label: L10n }[]; answer: string; explain: L10n
}
export interface KeysExercise extends Base {
  kind: 'keys'; prompt: L10n; cue?: Cue[]; staff?: ScoreDef
  steps: number[][]; anyOctave: boolean; explain: L10n
}
export type Exercise = PlayExercise | RhythmExercise | ChoiceExercise | KeysExercise
export interface GenParams {
  level?: number
  key?: string
  scale?: string
  hand?: Hand | 'B'
  octaves?: number
  chord?: string
  inversion?: number
  pool?: string[]
  pattern?: string
  time?: string
  measures?: number
  tempo?: number
  clef?: 'treble' | 'bass' | 'both'
  descending?: boolean
  listen?: boolean
}
export interface GenSpec { gen: string; params?: GenParams }

/** All MIDI notes the learner must physically press. */
export function requiredMidis(ex: Exercise): number[] {
  if (ex.kind === 'play') return parseScore(ex.def).notes.map((n) => n.midi)
  if (ex.kind === 'keys' && !ex.anyOctave) return ex.steps.flat()
  return []
}
export const fitsRange = (ex: Exercise, lo: number, hi: number) => requiredMidis(ex).every((m) => m >= lo && m <= hi)
