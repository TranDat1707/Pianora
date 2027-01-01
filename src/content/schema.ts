import { z } from 'zod'
import { COMPETENCY_IDS, type CompetencyId } from '../core/competency.ts'
import { GENERATORS, generate } from '../core/generators.ts'
import { checkPlayable, parseScore } from '../core/score.ts'
import { parsePitch } from '../core/theory.ts'

const comp = z.enum(COMPETENCY_IDS as [CompetencyId, ...CompetencyId[]])
const text = z.string().trim().min(3)
const l10n = z.object({ vi: z.string().min(1), en: z.string().min(1) })
const pair = z.tuple([z.string().min(1), z.string().min(1)]).transform(([vi, en]) => ({ vi, en }))
const title = z.union([pair, l10n])
export const zScore = z.object({ key: z.string().optional(), time: z.string().optional(), tempo: z.number().min(30).max(220).optional(), rh: z.string().optional(), lh: z.string().optional(), chords: z.string().optional() }).strict()
const zGen = z.object({ gen: z.string(), params: z.record(z.string(), z.unknown()).optional(), n: z.number().int().min(1).max(20).default(4) }).strict()
/** One activity. Exactly one of press / play / do / drill / tap. */
export const zStep = z.object({
  say: text, press: z.array(z.string()).optional(), any: z.boolean().optional(), play: zScore.optional(), tap: zScore.optional(), do: z.array(text).optional(), drill: zGen.optional(),
}).strict().refine((s) => [s.press, s.play, s.tap, s.do, s.drill].filter(Boolean).length === 1, 'a step needs exactly one of press/play/tap/do/drill')
const zQuiz = z.object({ q: text, o: z.array(z.string().min(1)).min(2).max(5), a: z.number().int().min(0), why: text }).strict().refine((q) => q.a < q.o.length, 'answer index out of range').refine((q) => new Set(q.o).size === q.o.length, 'duplicate options')
const zTest = z.object({ say: text, press: z.array(z.string()).optional(), any: z.boolean().optional(), play: zScore.optional(), tap: zScore.optional(), do: z.array(text).optional(), drill: zGen.optional(), pass: z.number().min(50).max(100).default(80), real: z.boolean().optional() })
  .strict().refine((s) => [s.press, s.play, s.tap, s.do, s.drill].filter(Boolean).length === 1, 'challenge needs exactly one activity')
export const zLesson = z.object({
  id: z.string().regex(/^[A-Za-z0-9-]+$/), title, min: z.number().int().min(3).max(60), pre: z.array(z.string()).default([]), comps: z.array(comp).min(1),
  learn: z.array(text).min(2), why: text, know: text, recall: z.object({ q: text, o: z.array(z.string()).min(2), a: z.number().int(), why: text, from: z.string() }).strict().refine((q) => q.a < q.o.length).optional(),
  idea: z.string().min(120), theory: z.string().min(120),
  see: z.object({ cap: text, keys: z.array(z.string()).optional(), score: zScore.optional(), fingers: z.array(z.number()).optional() }).strict(),
  hear: z.object({ cap: text, score: zScore }).strict(),
  guide: z.array(zStep).min(2), solo: z.array(zStep).min(1),
  mistakes: z.array(z.tuple([text, text])).min(2), quiz: z.array(zQuiz).min(3),
  test: zTest,
  sum: z.array(text).min(2), review: z.array(z.number()).default([1, 3, 7, 16, 35]),
}).strict()
export type Lesson = z.infer<typeof zLesson>
export type Step = z.infer<typeof zStep>
export type Challenge = z.infer<typeof zTest>
export type QuizItem = z.infer<typeof zQuiz>
export type LessonScore = z.infer<typeof zScore>

const zExam = z.object({ title, real: z.boolean().optional(), pass: z.number().default(80), drill: zGen.optional(), play: zScore.optional(), self: z.array(text).optional(), comps: z.array(comp).min(1) }).strict().refine((x) => [x.drill, x.play, x.self].filter(Boolean).length === 1)
export const zModule = z.object({ id: z.string(), title, goal: text, path: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']).optional(), comps: z.array(comp).min(1), planned: z.array(title).optional() }).strict()
export const zLevel = z.object({
  level: z.number().int().min(0).max(10), title, summary: text, benchmark: z.string().optional(), hours: z.tuple([z.number(), z.number()]), pre: z.array(text), objectives: z.array(text).min(3), competencies: z.partialRecord(comp, z.number()),
  theory: z.array(text), technique: z.array(text), repertoire: z.array(text), ear: z.array(text), sight: z.array(text), mistakes: z.array(text).min(2), remedial: z.array(text).min(2), criteria: z.array(text).min(2), exam: z.array(zExam).min(3), modules: z.array(zModule).min(3),
}).strict()
export type Level = z.infer<typeof zLevel>
export type Module = z.infer<typeof zModule>
export type ExamPart = z.infer<typeof zExam>
export const zSong = z.object({
  id: z.string(), title: z.string(), composer: z.string(), genre: z.string(), period: z.string(), difficulty: z.number().min(0).max(10), need: z.partialRecord(comp, z.number()), techniques: z.array(z.string()), goals: z.array(text), why: text, strategy: z.array(text).min(2), hard: text,
  sections: z.array(z.object({ name: z.string(), from: z.number().int().min(1), to: z.number().int() }).strict()).min(1), tempos: z.array(z.number()).min(2), source: text, license: z.string().min(2), score: zScore,
}).strict()
export type Song = z.infer<typeof zSong>
export const zTopic = z.object({ id: z.string(), title, level: z.number(), body: z.string().min(200), hear: zScore, drill: zGen.optional(), tool: z.string().optional(), tryIt: text }).strict()
export type Topic = z.infer<typeof zTopic>
export const zTerm = z.tuple([z.string(), z.string(), z.string().min(8)])
export const zPath = z.object({ id: z.string(), title, summary: text, from: z.number(), modules: z.array(z.string()).min(1), boost: z.array(comp), projects: z.array(z.object({ title: z.string(), what: text, level: z.number() }).strict()).min(3), exercises: z.array(zGen).min(2) }).strict()
export type Path = z.infer<typeof zPath>

/** Musical checks that a type schema cannot express. Returns readable problems. */
export function checkScore(where: string, s: LessonScore | undefined, maxSpan: number): string[] {
  if (!s) return []
  try { return checkPlayable(parseScore({ id: where, title: '', ...s }), maxSpan).map((i) => `${where}: measure ${i.measure} ${i.problem}`) } catch (e) { return [String((e as Error).message)] }
}
export function checkDrill(where: string, d: { gen: string; params?: Record<string, unknown> } | undefined): string[] {
  if (!d) return []
  if (!GENERATORS[d.gen]) return [`${where}: unknown generator ${d.gen}`]
  try { for (let i = 0; i < 12; i++) { const e = generate(d as never, i); if (e.kind === 'play' || e.kind === 'rhythm') parseScore(e.def) } return [] } catch (e) { return [`${where}: ${(e as Error).message}`] }
}
export function checkStep(where: string, s: Partial<Step>, span: number): string[] {
  const out = [...checkScore(where, s.play, span), ...checkScore(where, s.tap, 24), ...checkDrill(where, s.drill as never)]
  for (const p of s.press ?? []) for (const n of p.replace(/[[\]]/g, '').trim().split(/\s+/)) try { parsePitch(n) } catch (e) { out.push(`${where}: ${(e as Error).message}`) }
  return out
}
export function checkLesson(x: Lesson, span = 9): string[] {
  return [
    ...checkScore(`${x.id}/see`, x.see.score, 12), ...checkScore(`${x.id}/hear`, x.hear.score, 12), ...(x.see.keys || x.see.score ? [] : [`${x.id}: nothing to see`]), ...checkStep(`${x.id}/see`, { press: x.see.keys ?? [] }, span),
    ...x.guide.flatMap((s, i) => checkStep(`${x.id}/guide${i + 1}`, s, span)), ...x.solo.flatMap((s, i) => checkStep(`${x.id}/solo${i + 1}`, s, span)), ...checkStep(`${x.id}/test`, x.test, span),
  ]
}
