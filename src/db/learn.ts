/** Everything that changes learning state goes through this file. */
import { db, DEFAULT_SETTINGS, loadSkills, type Attempt, type Profile, type Settings } from './db.ts'
import { DAY, buildPlan, dayKey, daysBetween, firstReview, gradeReview, recentAccuracy, skillStatus, updateSkill, type Plan, type PlanSize, type Skills } from '../core/adaptive.ts'
import { COMPETENCY_IDS, competency, type CompetencyId } from '../core/competency.ts'
import { l, type Exercise, type GenSpec, type L10n } from '../core/exercise.ts'
import type { Report } from '../core/scoring.ts'
import type { ScoreDef } from '../core/score.ts'
import { competencyEvidence } from '../core/scoring.ts'
import { LESSON_ORDER, LEVELS, SONGS, findLesson } from '../content/index.ts'

export const getSettings = async (): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await db.settings.get('settings')) })
export const saveSettings = (p: Partial<Settings>) => db.transaction('rw', db.settings, async () => { await db.settings.put({ ...(await getSettings()), ...p, id: 'settings' }) })
export const saveProfile = (p: Partial<Profile>) => db.profile.update('me', p)

export interface AttemptInput {
  source: Attempt['source']; refId: string; title: string; exercise?: Pick<Exercise, 'comps' | 'difficulty' | 'gen' | 'params' | 'seed'>; comps?: CompetencyId[]; difficulty?: number
  score: number; assist: number; report?: Report; mode?: string; tempo?: number; confusion?: [string, string]; self?: boolean; at?: number; def?: ScoreDef
}
export interface AttemptResult { id: number; deltas: { id: CompetencyId; before: number; after: number }[]; achievements: string[] }
export async function recordAttempt(a: AttemptInput): Promise<AttemptResult> {
  const at = a.at ?? Date.now(), day = dayKey(at), comps = a.comps ?? a.exercise?.comps ?? [], difficulty = a.difficulty ?? a.exercise?.difficulty ?? 10
  const evidence: Partial<Record<CompetencyId, number>> = a.report ? competencyEvidence({ comps }, a.report) : Object.fromEntries(comps.map((c) => [c, a.score]))
  const threshold = (await getSettings()).threshold
  return db.transaction('rw', [db.attempts, db.skills, db.snaps, db.achievements, db.lessons, db.time, db.songState, db.recordings, db.journal], async () => {
    const id = await db.attempts.add({ at, day, source: a.source, refId: a.refId, title: a.title, comps, score: a.score, difficulty, assist: a.assist, ...(a.exercise ? { gen: a.exercise.gen, spec: { gen: a.exercise.gen, params: a.exercise.params }, seed: a.exercise.seed } : {}), ...(a.report ? { report: a.report } : {}), ...(a.def ? { def: a.def } : {}), ...(a.mode ? { mode: a.mode } : {}), ...(a.tempo ? { tempo: a.tempo } : {}), ...(a.confusion ? { confusion: a.confusion } : {}) })
    const skills = await loadSkills(), deltas: AttemptResult['deltas'] = []
    for (const [c, score] of Object.entries(evidence) as [CompetencyId, number][]) {
      const before = skills[c].ability, next = updateSkill(skills[c], { at, score, difficulty, assist: a.assist, ...(a.self ? { self: true } : {}) }, threshold)
      skills[c] = next; await db.skills.put(next)
      const snap = await db.snaps.get({ day, comp: c }); await db.snaps.put({ ...(snap ?? { day, comp: c }), ability: next.ability })
      deltas.push({ id: c, before: Math.round(before * 10) / 10, after: Math.round(next.ability * 10) / 10 })
    }
    return { id: id!, deltas, achievements: await checkAchievements(skills) }
  })
}

/* ---------- Lessons ---------- */
export async function saveLessonStep(lessonId: string, step: number) {
  const now = Date.now(), p = await db.lessons.get(lessonId)
  await db.lessons.put({ quiz: null, challenge: null, self: null, needsInstrument: false, completedAt: null, startedAt: now, ...p, lessonId, step: Math.max(step, p?.completedAt ? p.step : 0), updatedAt: now })
}
export async function completeLesson(lessonId: string, r: { quiz: number; challenge: number | null; needsInstrument: boolean }) {
  const now = Date.now(), p = await db.lessons.get(lessonId)
  await db.lessons.put({ self: null, startedAt: now, step: 0, ...p, lessonId, updatedAt: now, completedAt: p?.completedAt ?? now, quiz: r.quiz, challenge: r.challenge, needsInstrument: r.needsInstrument })
  const rv = await db.reviews.get(lessonId), score = r.challenge === null ? r.quiz : Math.round((r.quiz + r.challenge) / 2)
  await db.reviews.put(rv ? gradeReview(rv, score, now) : firstReview(lessonId, now))
  await db.transaction('rw', [db.achievements, db.skills, db.lessons, db.attempts, db.time, db.songState, db.recordings, db.journal], async () => checkAchievements(await loadSkills()))
}
export async function reviewLesson(lessonId: string, score: number) { const r = await db.reviews.get(lessonId); if (r) await db.reviews.put(gradeReview(r, score, Date.now())) }
export type LessonState = 'done' | 'active' | 'open' | 'locked'
export function lessonState(id: string, pre: string[], progress: Map<string, { completedAt: number | null }>, startLevel: number): LessonState {
  const p = progress.get(id)
  if (p?.completedAt) return 'done'
  // placement lets the learner skip levels below the start, never content inside or above it
  const met = pre.every((x) => progress.get(x)?.completedAt || (findLesson(x)?.level ?? 0) < startLevel)
  return !met ? 'locked' : p ? 'active' : 'open'
}
export async function nextLesson(profile: Profile): Promise<string | null> {
  const prog = new Map((await db.lessons.toArray()).map((x) => [x.lessonId, x]))
  for (const x of LESSON_ORDER) { if (x.level < profile.level) continue; const s = lessonState(x.id, x.pre, prog, profile.level); if (s === 'open' || s === 'active') return x.id }
  return null
}
/** A level is finished by passing its final assessment, not by opening its lessons. */
export const examId = (level: number) => `exam-L${level}`
export async function levelPassed(level: number) { return !!(await db.achievements.get(`level-${level}`)) }
export async function passLevel(level: number) {
  await db.achievements.put({ id: `level-${level}`, at: Date.now() })
  const p = await db.profile.get('me'); if (p && p.level <= level && level < 10) await saveProfile({ level: level + 1 })
}

/* ---------- Time ---------- */
export const addTime = (kind: string, seconds: number) => db.transaction('rw', db.time, async () => {
  const day = dayKey(Date.now()), row = await db.time.get({ day, kind }); await db.time.put({ ...(row ?? { day, kind, seconds: 0 }), seconds: (row?.seconds ?? 0) + seconds })
})
export async function timeByDay(): Promise<Map<string, number>> { const m = new Map<string, number>(); for (const t of await db.time.toArray()) m.set(t.day, (m.get(t.day) ?? 0) + t.seconds); return m }
/** Consecutive days with at least 3 minutes; today may still be open. */
export function streakOf(days: Map<string, number>, now = Date.now()): number {
  const ok = (t: number) => (days.get(dayKey(t)) ?? 0) >= 180
  let n = 0, t = now
  if (!ok(t)) t -= DAY
  while (ok(t)) { n++; t -= DAY }
  return n
}

/* ---------- Plan ---------- */
/** Turn repeated confusions into a targeted drill, e.g. major third against perfect fourth. */
export async function confusionPairs(sinceDays = 30) {
  const rows = await db.attempts.where('at').above(Date.now() - sinceDays * DAY).filter((a) => !!a.confusion).toArray(), m = new Map<string, { gen: string; a: string; b: string; n: number }>()
  for (const r of rows) { const [x, y] = [...r.confusion!].sort() as [string, string], k = `${r.gen}|${x}|${y}`, e = m.get(k) ?? { gen: r.gen!, a: x, b: y, n: 0 }; e.n++; m.set(k, e) }
  return [...m.values()].sort((a, b) => b.n - a.n)
}
const TARGETABLE = ['earInterval', 'earChord', 'earScale', 'intervalId', 'chordId', 'keySigId', 'earProgression']
export function confusionDrill(c: { gen: string; a: string; b: string }, level: number): GenSpec | null { return TARGETABLE.includes(c.gen) ? { gen: c.gen, params: { level, pool: [c.a, c.b] } } : null }

export async function makePlan(size: PlanSize, now = Date.now()): Promise<Plan> {
  const profile = (await db.profile.get('me'))!, settings = await getSettings(), skills = await loadSkills()
  const [last, due, states, next, conf] = await Promise.all([db.attempts.where('at').below(new Date(dayKey(now) + 'T00:00').getTime()).last(), db.reviews.where('due').belowOrEqual(now + DAY / 2).sortBy('due'), db.songState.toArray(), nextLesson(profile), confusionPairs()])
  const learning = states.filter((s) => s.status === 'learning').sort((a, b) => b.updatedAt - a.updatedAt)
  const user = await db.songs.toArray(), title = (id: string) => SONGS.find((s) => s.id === id)?.title ?? user.find((s) => s.id === id)?.title
  const fit = SONGS.filter((s) => s.difficulty <= profile.level + 0.8 && states.find((x) => x.songId === s.id)?.status !== 'mastered').sort((a, b) => b.difficulty - a.difficulty)[0]
  const songs = [...learning.filter((s) => title(s.songId)).map((s) => ({ id: s.songId, title: title(s.songId)!, status: 'learning' })), ...(fit ? [{ id: fit.id, title: fit.title, status: 'suggested' }] : [])]
  const n = next ? findLesson(next) : undefined
  const ear = conf.filter((c) => c.n >= 3 && c.gen.startsWith('ear')).map((c) => confusionDrill(c, profile.level)).find(Boolean)
  const base = profile.flexible ? Math.max(15, profile.minutes) : profile.minutes
  return buildPlan({ now, minutes: base, size, level: profile.level, skills, goals: profile.goals, busy: !!profile.busyUntil && profile.busyUntil > now, lastPractice: last?.at ?? null, nextLesson: n ? { id: n.id, title: n.title, minutes: n.min } : null, dueReviews: due.map((d) => ({ id: d.lessonId, title: findLesson(d.lessonId)?.title ?? l(d.lessonId, d.lessonId) })), songs, threshold: settings.threshold, ...(ear ? { extraDrills: [ear] } : {}) })
}
/** Today's plan is stored so that progress survives a reload; it is rebuilt when the settings behind it change. */
export async function todaysPlan(size: PlanSize, rebuild = false): Promise<Plan> {
  const date = dayKey(Date.now()), id = `${date}-${size}`
  const old = await db.plans.get(id)
  if (old && !rebuild) return old
  const plan = await makePlan(size)
  if (old) for (const t of plan.tasks) if (old.tasks.find((o) => o.done && o.kind === t.kind)) t.done = true
  await db.plans.put({ ...plan, id })
  return plan
}
export const markTask = (size: PlanSize, taskId: string, done = true) => db.transaction('rw', db.plans, async () => { const id = `${dayKey(Date.now())}-${size}`, p = await db.plans.get(id); if (p) await db.plans.put({ ...p, tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, done } : t)) }) })

/* ---------- Achievements: each one states a real, checkable fact ---------- */
export const ACHIEVEMENTS: { id: string; title: L10n; how: L10n }[] = [
  { id: 'first-note', title: l('Nốt đầu tiên', 'First notes'), how: l('Hoàn thành bài tập đầu tiên', 'Finish your first exercise') },
  { id: 'first-lesson', title: l('Bài học đầu tiên', 'First lesson'), how: l('Hoàn thành một bài học', 'Complete a lesson') },
  { id: 'lessons-10', title: l('Mười bài vững vàng', 'Ten lessons'), how: l('Hoàn thành 10 bài học', 'Complete 10 lessons') },
  { id: 'lessons-30', title: l('Ba mươi bài', 'Thirty lessons'), how: l('Hoàn thành 30 bài học', 'Complete 30 lessons') },
  { id: 'clean-run', title: l('Sạch nốt', 'Clean run'), how: l('Đạt 100% nốt đúng khi chơi theo nhịp, không trợ giúp', '100% notes in tempo without help') },
  { id: 'steady', title: l('Nhịp vững', 'Steady beat'), how: l('Đạt 95% tiết tấu trở lên ở một bài chơi theo nhịp', '95% rhythm in a timed performance') },
  { id: 'stable-1', title: l('Kỹ năng vững đầu tiên', 'First stable skill'), how: l('Một năng lực đạt mức vững qua ít nhất hai ngày', 'One competency stable across two days') },
  { id: 'stable-5', title: l('Năm kỹ năng vững', 'Five stable skills'), how: l('Năm năng lực cùng ở mức vững', 'Five competencies stable') },
  { id: 'week-3', title: l('Ba ngày trong tuần', 'Three days in a week'), how: l('Tập ít nhất 3 ngày trong 7 ngày', 'Practise on 3 of 7 days') },
  { id: 'hours-10', title: l('Mười giờ bên đàn', 'Ten hours'), how: l('Tổng cộng 10 giờ luyện tập', '10 hours of practice in total') },
  { id: 'hours-100', title: l('Một trăm giờ', 'One hundred hours'), how: l('Tổng cộng 100 giờ luyện tập', '100 hours in total') },
  { id: 'song-1', title: l('Tác phẩm đầu tiên', 'First piece'), how: l('Đưa một tác phẩm đến mức hoàn thành', 'Bring one piece to completion') },
  { id: 'recorded', title: l('Nghe lại chính mình', 'Hear yourself'), how: l('Lưu một bản ghi', 'Save a recording') },
  { id: 'reflect-5', title: l('Người học biết nhìn lại', 'Reflective learner'), how: l('Viết 5 dòng nhật ký', 'Write 5 journal entries') },
  ...LEVELS.map((x) => ({ id: `level-${x.level}`, title: l(`Hoàn thành Level ${x.level}: ${x.title.vi}`, `Level ${x.level} passed: ${x.title.en}`), how: l('Vượt qua bài kiểm tra cuối level', 'Pass the final assessment') })),
]
async function checkAchievements(skills: Skills): Promise<string[]> {
  const have = new Set((await db.achievements.toArray()).map((a) => a.id)), out: string[] = [], now = Date.now()
  const give = async (id: string, ok: boolean | Promise<boolean>) => { if (!have.has(id) && (await ok)) { await db.achievements.put({ id, at: now }); out.push(id) } }
  const lessons = await db.lessons.filter((x) => !!x.completedAt).count(), stable = COMPETENCY_IDS.filter((c) => skillStatus(skills[c], now) === 'stable').length
  const time = await db.time.toArray(), total = time.reduce((a, t) => a + t.seconds, 0), week = new Set(time.filter((t) => daysBetween(new Date(t.day + 'T12:00').getTime(), now) < 7 && t.seconds >= 180).map((t) => t.day)).size
  const lastA = await db.attempts.orderBy('id').last(), m = lastA?.report?.kind === 'timed' ? lastA.report.metrics : null
  await give('first-note', !!lastA); await give('first-lesson', lessons >= 1); await give('lessons-10', lessons >= 10); await give('lessons-30', lessons >= 30)
  await give('clean-run', !!m && m.notes === 100 && lastA!.assist === 0 && lastA!.report!.notes.length >= 8 && !lastA!.report!.uncertain); await give('steady', !!m && (m.rhythm ?? 0) >= 95 && lastA!.report!.notes.length >= 8 && !lastA!.report!.uncertain)
  await give('stable-1', stable >= 1); await give('stable-5', stable >= 5); await give('week-3', week >= 3); await give('hours-10', total >= 36000); await give('hours-100', total >= 360000)
  await give('song-1', (await db.songState.where('status').equals('mastered').count()) > 0); await give('recorded', (await db.recordings.count()) > 0); await give('reflect-5', (await db.journal.count()) >= 5)
  return out
}
/** Experience rewards learning events once, so repeating easy material earns nothing extra. */
export async function experience(): Promise<number> {
  const lessons = await db.lessons.filter((x) => !!x.completedAt).count(), best = new Map<string, number>()
  await db.attempts.each((a) => { const k = a.source === 'drill' || a.source === 'ear' ? `${a.gen}|${JSON.stringify(a.spec?.params)}|${a.day}` : a.refId; best.set(k, Math.max(best.get(k) ?? 0, a.score)) })
  return lessons * 50 + [...best.values()].filter((s) => s >= 70).length * 10 + (await db.achievements.count()) * 30
}

/* ---------- Weekly review ---------- */
export interface Week { from: number; to: number; seconds: number; prevSeconds: number; days: number; lessons: string[]; improved: { id: CompetencyId; d: number }[]; struggling: { id: CompetencyId; acc: number }[]; recurring: L10n[]; priority: CompetencyId[]; attempts: number }
export async function periodReview(days: number, offset = 0, now = Date.now()): Promise<Week> {
  const end = new Date(dayKey(now) + 'T00:00').getTime() + DAY - offset * days * DAY, from = end - days * DAY, k0 = dayKey(from), k1 = dayKey(end - 1), pk = dayKey(from - days * DAY)
  const [time, attempts, snaps, lessons, skills] = await Promise.all([db.time.toArray(), db.attempts.where('at').between(from, end).toArray(), db.snaps.toArray(), db.lessons.toArray(), loadSkills()])
  const inW = time.filter((t) => t.day >= k0 && t.day <= k1)
  const improved = COMPETENCY_IDS.map((id) => { const s = snaps.filter((x) => x.comp === id).sort((a, b) => (a.day < b.day ? -1 : 1)), before = s.filter((x) => x.day < k0).at(-1)?.ability, a = s.filter((x) => x.day >= k0 && x.day <= k1); return { id, d: a.length ? Math.round((a.at(-1)!.ability - (before ?? a[0]!.ability)) * 10) / 10 : 0 } }).filter((x) => x.d >= 0.5).sort((a, b) => b.d - a.d)
  const by = new Map<CompetencyId, number[]>(); for (const a of attempts) for (const c of a.comps) by.set(c, [...(by.get(c) ?? []), a.score])
  const struggling = [...by].map(([id, s]) => ({ id, acc: Math.round(s.reduce((x, y) => x + y, 0) / s.length), n: s.length })).filter((x) => x.acc < 75 && x.n >= 2).sort((a, b) => a.acc - b.acc)
  const beat = new Map<string, number>(); for (const a of attempts) for (const n of a.report?.notes ?? []) if (n.status === 'late' || n.status === 'early') { const k = `${n.status}|${n.beat + 1}`; beat.set(k, (beat.get(k) ?? 0) + 1) }
  const recurring: L10n[] = [...beat].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => { const [s, b] = k.split('|'); return s === 'late' ? l(`Vào chậm ở phách ${b} (${n} lần)`, `Late on beat ${b} (${n} times)`) : l(`Vào sớm ở phách ${b} (${n} lần)`, `Early on beat ${b} (${n} times)`) })
  const miss = attempts.flatMap((a) => a.report?.notes.filter((n) => n.status === 'missing') ?? []), left = miss.filter((n) => n.hand === 'L').length
  if (miss.length >= 6 && left / miss.length > 0.65) recurring.push(l(`Phần lớn nốt bị bỏ sót là của tay trái (${left}/${miss.length})`, `Most missed notes are in the left hand (${left}/${miss.length})`))
  return { from, to: end - 1, seconds: inW.reduce((a, t) => a + t.seconds, 0), prevSeconds: time.filter((t) => t.day >= pk && t.day < k0).reduce((a, t) => a + t.seconds, 0), days: new Set(inW.filter((t) => t.seconds >= 180).map((t) => t.day)).size, lessons: lessons.filter((x) => x.completedAt && x.completedAt >= from && x.completedAt < end).map((x) => x.lessonId), improved, struggling, recurring, attempts: attempts.length, priority: [...new Set([...struggling.map((s) => s.id), ...COMPETENCY_IDS.filter((c) => skillStatus(skills[c], now) === 'refresh')])].slice(0, 3) }
}
/** Small wins compare the learner only with their own past. */
export async function smallWins(): Promise<L10n[]> {
  const out: L10n[] = [], all = await db.attempts.orderBy('at').toArray(), since = Date.now() - 14 * DAY, g = new Map<string, Attempt[]>()
  for (const a of all) if (a.source === 'song' || a.source === 'lesson') g.set(a.refId + (a.mode ?? ''), [...(g.get(a.refId + (a.mode ?? '')) ?? []), a])
  for (const r of g.values()) { const last = r.at(-1)!, f = r[0]!; if (r.length >= 2 && last.at > since) { if (last.score - f.score >= 10) out.push(l(`“${last.title}”: từ ${f.score} lên ${last.score} điểm`, `“${last.title}”: ${f.score} → ${last.score}`)); else if ((last.tempo ?? 0) - (f.tempo ?? 0) >= 6 && last.score >= 75) out.push(l(`“${last.title}”: nhanh hơn ${last.tempo! - f.tempo!} BPM mà vẫn đạt ${last.score} điểm`, `“${last.title}”: ${last.tempo! - f.tempo!} BPM faster at ${last.score}`)) } }
  const sk = await loadSkills()
  for (const c of COMPETENCY_IDS) { const s = sk[c]; if (s.recent.length >= 6 && (s.last ?? 0) > since) { const a = s.recent.slice(0, 3).reduce((x, e) => x + e.score, 0) / 3, b = recentAccuracy(s)!; if (b - a >= 12) out.push(l(`${competency(c).vi}: độ chính xác tăng từ ${Math.round(a)}% lên ${b}%`, `${competency(c).en}: accuracy from ${Math.round(a)}% to ${b}%`)) } }
  return out.slice(0, 5)
}
