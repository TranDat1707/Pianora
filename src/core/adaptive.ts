/**
 * Transparent adaptive model. See docs/ADAPTIVE.md for the formulas in plain language.
 * ability: 0-100 on the curriculum scale (10 points is about one level), one value per competency.
 */
import { COMPETENCIES, COMPETENCY_IDS, COMPETENCY_PREREQ, competency, type CompetencyId } from './competency.ts'
import { l, type GenSpec, type L10n } from './exercise.ts'

export const DAY = 86400000
export const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const daysBetween = (a: number, b: number) => Math.round((new Date(dayKey(b)).getTime() - new Date(dayKey(a)).getTime()) / DAY)

/** How much help was on screen: 0 = none, 1 = fully guided. */
export interface Evidence { at: number; score: number; difficulty: number; assist: number; self?: boolean }
export interface SkillState { id: CompetencyId; ability: number; attempts: number; recent: Evidence[]; days: string[]; last: number | null; halfLife: number }
export type SkillStatus = 'untested' | 'learning' | 'developing' | 'stable' | 'refresh'

export const newSkill = (id: CompetencyId, ability = 0): SkillState => ({ id, ability, attempts: 0, recent: [], days: [], last: null, halfLife: 2 })
/** Chance-like expected score: 75% when ability equals difficulty. */
export const expectedScore = (ability: number, difficulty: number) => 1 / (1 + Math.exp(-(ability - difficulty) / 10 - 1.1))

export function updateSkill(s: SkillState, e: Evidence, threshold = 80): SkillState {
  const k = Math.max(3, 12 / Math.sqrt(1 + s.attempts / 3))
  const trust = (1 - 0.7 * e.assist) * (e.self ? 0.5 : 1)
  let delta = k * trust * (e.score / 100 - expectedScore(s.ability, e.difficulty))
  // very easy material can confirm a skill but cannot raise it
  if (delta > 0 && s.ability > e.difficulty + 12) delta = 0
  const day = dayKey(e.at), newDay = !s.days.includes(day)
  const ok = e.score >= threshold
  return {
    ...s,
    ability: Math.max(0, Math.min(100, Math.round((s.ability + delta) * 100) / 100)),
    attempts: s.attempts + 1,
    recent: [...s.recent, e].slice(-30),
    days: newDay ? [...s.days, day].slice(-60) : s.days,
    last: e.at,
    halfLife: newDay ? Math.max(1, Math.min(120, s.halfLife * (ok ? 1.7 : 0.75))) : s.halfLife,
  }
}
export const retention = (s: SkillState, now: number) => (s.last === null ? 0 : 2 ** (-Math.max(0, now - s.last) / DAY / s.halfLife / 2))
/** 0-1. Needs both enough attempts and several separate days. */
export const confidence = (s: SkillState) => Math.round((1 - Math.exp(-s.attempts / 8)) * (0.5 + 0.5 * Math.min(1, s.days.length / 3)) * 100) / 100
export const recentAccuracy = (s: SkillState) => { const r = s.recent.slice(-6); return r.length ? Math.round(r.reduce((a, e) => a + e.score, 0) / r.length) : null }

/** Stable mastery: 3+ unaided passes in the last 6 attempts, spread over 2+ days, at a suitable difficulty. */
export function skillStatus(s: SkillState, now: number, threshold = 80): SkillStatus {
  if (!s.attempts) return 'untested'
  const pass = s.recent.slice(-6).filter((e) => e.score >= threshold && e.assist <= 0.25 && e.difficulty >= s.ability - 15)
  const stable = pass.length >= 3 && new Set(pass.map((e) => dayKey(e.at))).size >= 2
  if (stable) return retention(s, now) < 0.6 ? 'refresh' : 'stable'
  return (recentAccuracy(s) ?? 0) >= 60 ? 'developing' : 'learning'
}
export const STATUS_LABEL: Record<SkillStatus, L10n> = {
  untested: l('Chưa đo', 'Not measured'), learning: l('Đang học', 'Learning'), developing: l('Đang tiến bộ', 'Developing'), stable: l('Vững', 'Stable'), refresh: l('Cần ôn lại', 'Needs a refresh'),
}

/* ---------- Goals and priorities ---------- */
export const GOALS = [
  { id: 'songs', vi: 'Chơi bài hát yêu thích', en: 'Play favorite songs', w: ['repertoire', 'chords', 'coordination'] },
  { id: 'classical', vi: 'Piano cổ điển', en: 'Classical piano', w: ['reading', 'technique', 'expression', 'scales'] },
  { id: 'pop', vi: 'Piano pop', en: 'Pop piano', w: ['chords', 'timing', 'coordination'] },
  { id: 'ballad', vi: 'Ballad', en: 'Ballads', w: ['chords', 'arpeggios', 'expression'] },
  { id: 'jazz', vi: 'Piano jazz', en: 'Jazz piano', w: ['chords', 'improv', 'rhythm', 'ear'] },
  { id: 'accomp', vi: 'Đệm hát', en: 'Accompany singing', w: ['chords', 'timing', 'ear'] },
  { id: 'improv', vi: 'Ngẫu hứng', en: 'Improvisation', w: ['improv', 'scales', 'ear'] },
  { id: 'compose', vi: 'Sáng tác', en: 'Composition', w: ['theory', 'chords', 'ear'] },
  { id: 'theory', vi: 'Nhạc lý', en: 'Music theory', w: ['theory', 'notes'] },
  { id: 'ear', vi: 'Luyện tai', en: 'Ear training', w: ['ear'] },
  { id: 'sight', vi: 'Thị tấu', en: 'Sight-reading', w: ['sight', 'reading'] },
  { id: 'exam', vi: 'Luyện thi', en: 'Music examinations', w: ['scales', 'sight', 'ear', 'repertoire'] },
  { id: 'all', vi: 'Phát triển toàn diện', en: 'Comprehensive musicianship', w: [] },
] as const
export type GoalId = (typeof GOALS)[number]['id']
export type Skills = Record<CompetencyId, SkillState>
export const emptySkills = (): Skills => Object.fromEntries(COMPETENCY_IDS.map((id) => [id, newSkill(id)])) as Skills

/** Lowest level at which a competency is taught; earlier it is not expected. */
const START: Partial<Record<CompetencyId, number>> = { scales: 2, chords: 2, arpeggios: 3, coordination: 2, memory: 2, improv: 4, expression: 2, sight: 1, repertoire: 1, reading: 1, theory: 1, technique: 1 }
export interface Priority { id: CompetencyId; value: number; reason: L10n }
export function priorities(skills: Skills, level: number, goals: GoalId[], now: number, threshold = 80): Priority[] {
  const target = Math.max(6, level * 10 + 6)
  const out: Priority[] = []
  for (const c of COMPETENCIES) {
    if ((START[c.id] ?? 0) > level) continue
    const s = skills[c.id]
    if ((COMPETENCY_PREREQ[c.id] ?? []).some((p) => skills[p].ability < Math.min(8, target * 0.4) && level < 3)) continue
    const gap = Math.max(0, target - s.ability) / target
    const acc = recentAccuracy(s), miss = acc === null ? 0.15 : Math.max(0, threshold - acc) / threshold
    const forget = s.attempts ? 1 - retention(s, now) : 0
    const goal = goals.some((g) => (GOALS.find((x) => x.id === g)!.w as readonly string[]).includes(c.id)) ? 1.25 : 1
    const value = (gap * 0.4 + miss * 1.2 + forget * 0.35) * goal
    const reason = acc !== null && miss >= Math.max(gap * 0.4, forget * 0.35) && acc < threshold
      ? l(`${c.vi} đang đạt ${acc}%, dưới mức ${threshold}%.`, `${c.en} is at ${acc}%, below ${threshold}%.`)
      : forget > 0.35 ? l(`Đã ${s.last ? daysBetween(s.last, now) : 0} ngày chưa luyện ${c.vi.toLowerCase()}.`, `${c.en} has not been practised for ${s.last ? daysBetween(s.last, now) : 0} days.`)
      : acc === null ? l(`Chưa có dữ liệu đo về ${c.vi.toLowerCase()}.`, `${c.en} has not been measured yet.`)
      : l(`${c.vi} cần nâng thêm để theo kịp Level ${level}.`, `${c.en} should grow to match Level ${level}.`)
    out.push({ id: c.id, value, reason })
  }
  return out.sort((a, b) => b.value - a.value)
}

/** Which generator trains which competency. */
export function drillFor(id: CompetencyId, level: number): GenSpec | null {
  const p = { level: Math.max(0, level) }
  const g: Record<CompetencyId, [string, number][]> = {
    keyboard: [['findKey', 0]], notes: [['noteId', 1], ['findKey', 0]], reading: [['staffToKey', 1]], rhythm: [['rhythmTap', 0]], timing: [['rhythmTap', 0]],
    fingers: [['fingerPattern', 1]], coordination: [['coordination', 2]], scales: [['scalePlay', 2]], chords: [['chordBuild', 2]], arpeggios: [['arpeggioPlay', 3]], technique: [['scalePlay', 2], ['fingerPattern', 1]],
    theory: [['keySigId', 3], ['intervalId', 2], ['noteId', 1]], ear: [['earChord', 2], ['earMatch', 1], ['earHighLow', 0]], sight: [['sightReading', 1]], memory: [], improv: [], expression: [], repertoire: [],
  }
  const hit = g[id].find(([, min]) => level >= min)
  return hit ? { gen: hit[0], params: p } : null
}

/* ---------- Spaced repetition of lessons ---------- */
export const REVIEW_DAYS = [1, 3, 7, 16, 35, 75]
export interface ReviewItem { lessonId: string; step: number; due: number; last: number; lapses: number }
export const firstReview = (lessonId: string, now: number): ReviewItem => ({ lessonId, step: 0, due: now + REVIEW_DAYS[0]! * DAY, last: now, lapses: 0 })
export function gradeReview(r: ReviewItem, score: number, now: number): ReviewItem {
  const step = score >= 80 ? Math.min(REVIEW_DAYS.length - 1, r.step + 1) : score >= 60 ? r.step : Math.max(0, r.step - 2)
  return { ...r, step, last: now, lapses: r.lapses + (score < 60 ? 1 : 0), due: now + REVIEW_DAYS[step]! * DAY }
}

/* ---------- Daily plan ---------- */
export type PlanSize = 'min' | 'rec' | 'max'
export type TaskKind = 'diagnostic' | 'warmup' | 'technique' | 'review' | 'new' | 'repertoire' | 'ear' | 'sight' | 'break' | 'reflect'
export type TaskTarget = { type: 'drill'; spec: GenSpec; seed: number; count: number } | { type: 'lesson'; id: string; review?: boolean } | { type: 'song'; id: string } | { type: 'journal' } | { type: 'rest' }
export interface DailyTask { id: string; kind: TaskKind; minutes: number; title: L10n; reason: L10n; target: TaskTarget; done?: boolean }
export interface PlanInput {
  now: number; minutes: number; size: PlanSize; level: number; skills: Skills; goals: GoalId[]; busy: boolean
  lastPractice: number | null; nextLesson: { id: string; title: L10n; minutes: number } | null
  dueReviews: { id: string; title: L10n }[]; songs: { id: string; title: string; status: string }[]; threshold?: number; extraDrills?: GenSpec[]
}
export interface Plan { date: string; size: PlanSize; minutes: number; tasks: DailyTask[]; note: L10n; focus: CompetencyId[] }
export const TASK_LABEL: Record<TaskKind, L10n> = {
  diagnostic: l('Kiểm tra nhanh', 'Quick check'), warmup: l('Khởi động', 'Warm-up'), technique: l('Kỹ thuật', 'Technique'), review: l('Ôn bài cũ', 'Review'), new: l('Kiến thức mới', 'New concept'),
  repertoire: l('Tập tác phẩm', 'Repertoire'), ear: l('Luyện tai', 'Ear training'), sight: l('Thị tấu', 'Sight-reading'), break: l('Nghỉ', 'Rest'), reflect: l('Nhìn lại', 'Reflection'),
}
export const planMinutes = (base: number, size: PlanSize, busy: boolean, gap: number) => {
  let m = size === 'min' ? Math.min(10, base) : size === 'max' ? Math.round((base * 1.6) / 5) * 5 : base
  if (busy && size !== 'max') m = Math.min(m, Math.max(5, Math.round(base * 0.4)))
  if (gap >= 4 && size === 'rec') m = Math.max(10, Math.round(m * 0.7))
  return Math.min(180, m)
}
export function buildPlan(i: PlanInput): Plan {
  const gap = i.lastPractice === null ? 0 : daysBetween(i.lastPractice, i.now)
  const total = planMinutes(i.minutes, i.size, i.busy, gap)
  const prio = priorities(i.skills, i.level, i.goals, i.now, i.threshold)
  const date = dayKey(i.now), seed = [...date].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000
  const returning = gap >= 4
  const drillable = prio.map((p) => ({ p, spec: drillFor(p.id, i.level) })).filter((x): x is { p: Priority; spec: GenSpec } => !!x.spec)
  const nonEar = drillable.filter((x) => !['ear', 'sight'].includes(x.p.id))
  const tech = nonEar[0], second = nonEar.find((x) => x.spec.gen !== tech?.spec.gen)
  type W = { w: number; min: number; t: Omit<DailyTask, 'id' | 'minutes'> }
  const blocks: W[] = []
  const drill = (kind: TaskKind, x: { p: Priority; spec: GenSpec }, w: number, min: number, off: number, count: number): W => ({ w, min, t: { kind, title: l(competency(x.p.id).vi, competency(x.p.id).en), reason: x.p.reason, target: { type: 'drill', spec: x.spec, seed: seed + off, count } } })
  const warm: GenSpec = i.level <= 0 ? { gen: 'findKey', params: { level: 0 } } : { gen: 'fingerPattern', params: { level: Math.min(i.level, 4), hand: i.level >= 3 ? 'B' : 'R' } }
  blocks.push(returning
    ? { w: 6, min: 3, t: { kind: 'diagnostic', title: l('Kiểm tra lại phong độ', 'See where you are'), reason: l(`Bạn nghỉ ${gap} ngày. Vài câu ngắn giúp chọn đúng điểm bắt đầu lại, không cần học bù.`, `You were away ${gap} days. A short check finds the right restart point; nothing to catch up on.`), target: { type: 'drill', spec: (nonEar.at(-1) ?? { spec: warm }).spec, seed, count: 5 } } }
    : { w: 5, min: 2, t: { kind: 'warmup', title: i.level <= 0 ? l('Tìm phím trên đàn', 'Find keys') : l('Mẫu năm ngón nhẹ nhàng', 'Gentle five-finger pattern'), reason: l('Làm nóng ngón tay và tai trước khi vào bài chính.', 'Wake up fingers and ears first.'), target: { type: 'drill', spec: warm, seed, count: i.level <= 0 ? 5 : 2 } } })
  const review = i.dueReviews[0]
  if (review) blocks.push({ w: 6, min: 3, t: { kind: 'review', title: review.title, reason: l('Đến lịch ôn theo phương pháp lặp lại ngắt quãng.', 'Due by spaced repetition.'), target: { type: 'lesson', id: review.id, review: true } } })
  if (tech) blocks.push(drill('technique', tech, 8, 3, 1, 4))
  const allowNew = i.nextLesson && !i.busy && !returning
  if (allowNew) blocks.push({ w: 9, min: 5, t: { kind: 'new', title: i.nextLesson!.title, reason: l('Bài tiếp theo trên lộ trình của bạn.', 'The next lesson on your path.'), target: { type: 'lesson', id: i.nextLesson!.id } } })
  const song = i.songs.find((s) => s.status === 'learning') ?? i.songs[0]
  if (song && i.level >= 1) blocks.push({ w: 12, min: 5, t: { kind: 'repertoire', title: l(song.title, song.title), reason: song.status === 'learning' ? l('Bài bạn đang tập.', 'You are learning this piece.') : l('Bài vừa sức để áp dụng kỹ năng hiện tại.', 'A piece that fits your current skills.'), target: { type: 'song', id: song.id } } })
  const ear = drillFor('ear', i.level)!
  const earP = prio.find((p) => p.id === 'ear')
  blocks.push({ w: 5, min: 3, t: { kind: 'ear', title: l('Luyện tai', 'Ear training'), reason: earP?.reason ?? l('Nghe tốt giúp tự sửa lỗi khi chơi.', 'A good ear corrects your playing.'), target: { type: 'drill', spec: i.extraDrills?.[0] ?? ear, seed: seed + 2, count: 5 } } })
  if (i.level >= 1) { const s = drillFor('sight', i.level)!; blocks.push({ w: 4, min: 3, t: { kind: 'sight', title: l('Đọc một đoạn chưa từng gặp', 'Read something new'), reason: l('Mỗi ngày một đoạn ngắn hiệu quả hơn dồn một buổi dài.', 'A little every day beats one long session.'), target: { type: 'drill', spec: s, seed: seed + 3, count: 1 } } }) }
  if (second) blocks.push(drill('technique', second, 4, 3, 4, 4))
  if (total >= 15) blocks.push({ w: 3, min: 2, t: { kind: 'reflect', title: l('Ghi lại cảm nhận', 'Note how it went'), reason: l('Một câu về điều khó nhất hôm nay giúp chọn bài cho ngày mai.', 'One line on today’s hardest spot helps pick tomorrow’s work.'), target: { type: 'journal' } } })
  // keep the most important blocks that fit; order of importance differs from playing order
  const rank: TaskKind[] = returning ? ['diagnostic', 'review', 'technique', 'repertoire', 'ear', 'sight', 'reflect', 'warmup', 'new', 'break'] : i.busy ? ['review', 'technique', 'warmup', 'repertoire', 'ear', 'sight', 'reflect', 'new', 'diagnostic', 'break'] : ['new', 'technique', 'warmup', 'review', 'repertoire', 'ear', 'reflect', 'sight', 'diagnostic', 'break']
  const chosen = new Set<W>()
  let used = 0
  for (const b of [...blocks].sort((a, b) => rank.indexOf(a.t.kind) - rank.indexOf(b.t.kind))) if (used + b.min <= total) { chosen.add(b); used += b.min }
  const list = blocks.filter((b) => chosen.has(b))
  const rests = Math.max(0, Math.ceil(total / 30) - 1), restMin = i.size === 'max' || total >= 60 ? rests * 2 : 0
  const avail = total - restMin, wsum = list.reduce((a, b) => a + b.w, 0)
  const mins = list.map((b) => Math.max(b.min, Math.round((b.w / wsum) * avail)))
  let d = avail - mins.reduce((a, b) => a + b, 0)
  for (let guard = 0; d !== 0 && guard < 500; guard++) { const order = list.map((b, k) => k).sort((a, b) => list[b]!.w - list[a]!.w); const k = order[guard % order.length]!; if (d > 0) { mins[k]!++; d-- } else if (mins[k]! > list[k]!.min) { mins[k]!--; d++ } }
  const tasks: DailyTask[] = []
  let acc = 0, placed = 0
  list.forEach((b, k) => {
    tasks.push({ ...b.t, id: `${date}-${i.size}-${k}`, minutes: mins[k]! })
    acc += mins[k]!
    if (restMin && placed < rests && acc >= 25 && k < list.length - 1) { placed++; acc = 0; tasks.push({ id: `${date}-${i.size}-r${placed}`, kind: 'break', minutes: 2, title: l('Nghỉ ngắn', 'Short break'), reason: l('Thả lỏng vai, cổ tay và mắt.', 'Release shoulders, wrists and eyes.'), target: { type: 'rest' } }) }
  })
  const missing = restMin - placed * 2
  if (missing > 0) tasks.find((t) => t.kind !== 'break' && t.kind !== 'reflect')!.minutes += missing
  const note = returning ? l('Chào mừng bạn quay lại. Kế hoạch hôm nay nhẹ hơn và không dồn bài đã lỡ.', 'Welcome back. Today is lighter, and nothing missed is added on top.')
    : i.busy ? l('Chế độ tuần bận: chỉ giữ phong độ, chưa học bài mới.', 'Busy week: maintenance only, no new lessons.')
    : tech ? l(`Trọng tâm: ${competency(tech.p.id).vi.toLowerCase()}. ${tech.p.reason.vi}`, `Focus: ${competency(tech.p.id).en.toLowerCase()}. ${tech.p.reason.en}`) : l('Bắt đầu thật nhẹ nhàng.', 'Start gently.')
  return { date, size: i.size, minutes: total, tasks, note, focus: [...new Set([tech, second].filter((x) => !!x).map((x) => x!.p.id))] }
}

/* ---------- Placement ---------- */
/** Start level from separate gates, never from one average. Each gate names the skills that level depends on. */
const GATES: [number, Partial<Record<CompetencyId, number>>][] = [
  [1, { keyboard: 6 }], [2, { keyboard: 10, notes: 12, rhythm: 8 }], [3, { notes: 20, reading: 18, rhythm: 18, chords: 18 }],
  [4, { reading: 28, rhythm: 28, scales: 28, chords: 28, coordination: 26 }], [5, { reading: 38, rhythm: 38, scales: 38, chords: 38, coordination: 38, ear: 25 }],
]
export function startLevel(skills: Skills): { level: number; blockers: CompetencyId[] } {
  let level = 0
  for (const [lv, req] of GATES) {
    const fail = (Object.entries(req) as [CompetencyId, number][]).filter(([c, v]) => skills[c].ability < v).map(([c]) => c)
    if (fail.length) return { level, blockers: fail }
    level = lv
  }
  return { level, blockers: [] }
}

/** Gap between a piece's demands and the learner's measured skills. */
export function pieceGap(need: Partial<Record<CompetencyId, number>>, skills: Skills) {
  return (Object.entries(need) as [CompetencyId, number][]).map(([id, n]) => ({ id, need: n, have: Math.round(skills[id].ability), gap: Math.max(0, Math.round(n - skills[id].ability)) })).sort((a, b) => b.gap - a.gap)
}
