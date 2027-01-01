import type { Challenge, LessonScore, Step } from '../content/schema.ts'
import type { CompetencyId } from '../core/competency.ts'
import { l, type Exercise } from '../core/exercise.ts'
import type { ScoreDef } from '../core/score.ts'
import { midiOf } from '../core/theory.ts'
export const toDef = (id: string, title: string, s: LessonScore): ScoreDef => ({ id, title, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) })
export const groups = (p: string[]) => p.map((x) => x.replace(/[[\]]/g, '').trim().split(/\s+/).map(midiOf))
/** Turn a written lesson step into an exercise; null when it is a self-check or a drill. */
export function stepExercise(id: string, title: string, s: Step | Challenge, comps: CompetencyId[], level: number): Exercise | null {
  const base = { id, gen: 'lesson', seed: 0, params: { level }, title: l(title, title), comps, difficulty: level * 10 + 5 }
  if (s.press) return { ...base, kind: 'keys', prompt: l(s.say, s.say), steps: groups(s.press), anyOctave: !!s.any, explain: l('Đúng rồi.', 'That is right.') }
  if (s.play) return { ...base, kind: 'play', def: toDef(id, title, s.play) }
  if (s.tap) return { ...base, kind: 'rhythm', def: toDef(id, title, s.tap) }
  return null
}
