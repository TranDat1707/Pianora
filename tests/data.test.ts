import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, exportAll, importAll, loadSkills } from '../src/db/db.ts'
import { addTime, completeLesson, confusionPairs, lessonState, makePlan, markTask, nextLesson, passLevel, periodReview, recordAttempt, saveLessonStep, saveSettings, streakOf, timeByDay, todaysPlan, ACHIEVEMENTS, experience } from '../src/db/learn.ts'
import { LESSON_ORDER } from '../src/content/index.ts'
import { dayKey } from '../src/core/adaptive.ts'
import { answer, dataSummary, type TutorData } from '../src/core/tutor.ts'
const DAY = 86400000
const profile = { id: 'me' as const, name: 'Test', minutes: 30, level: 0, goals: ['all' as never], flexible: true }
beforeEach(async () => { await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear() }); await db.profile.put({ ...(profile as never as object), createdAt: Date.now() } as never) })

describe('empty account', () => {
  it('shows no progress and still plans a session', async () => {
    expect(await experience()).toBe(0); expect(streakOf(await timeByDay())).toBe(0)
    const s = await loadSkills(); expect(Object.values(s).every((x) => x.attempts === 0)).toBe(true)
    const p = await makePlan('rec'); expect(p.tasks.length).toBeGreaterThan(2); expect(p.tasks.some((t) => JSON.stringify(t).includes(LESSON_ORDER[0]!.id))).toBe(true)
    const w = await periodReview(7); expect(w.seconds).toBe(0); expect(w.improved).toEqual([])
  })
})
describe('progression', () => {
  it('locks lessons behind prerequisites, and a higher start opens lower ones only', async () => {
    const [a, b] = LESSON_ORDER as [typeof LESSON_ORDER[0], typeof LESSON_ORDER[0]]
    expect(lessonState(b.id, b.pre, new Map(), 0)).toBe('locked'); await saveLessonStep(a.id, 2); expect(await nextLesson((await db.profile.get('me'))!)).toBe(a.id)
    await completeLesson(a.id, { quiz: 100, challenge: 90, needsInstrument: false }); expect(await nextLesson((await db.profile.get('me'))!)).toBe(b.id); expect((await db.reviews.get(a.id))!.due).toBeGreaterThan(Date.now())
    const l2 = LESSON_ORDER.filter((x) => x.level === 2); expect(lessonState(l2[0]!.id, l2[0]!.pre, new Map(), 2)).toBe('open'); expect(lessonState(l2.at(-1)!.id, l2.at(-1)!.pre, new Map(), 2)).toBe('locked')
  })
  it('only moves the level up when the current level is passed', async () => {
    await passLevel(0); expect((await db.profile.get('me'))!.level).toBe(1); await passLevel(0); expect((await db.profile.get('me'))!.level).toBe(1)
  })
  it('updates only trained competencies and awards earned achievements once', async () => {
    const r = await recordAttempt({ source: 'drill', refId: 'x', title: 'x', comps: ['rhythm'], difficulty: 10, score: 100, assist: 0 }); expect(r.deltas.map((d) => d.id)).toEqual(['rhythm']); expect(r.deltas[0]!.after).toBeGreaterThan(r.deltas[0]!.before)
    const again = await recordAttempt({ source: 'drill', refId: 'x', title: 'x', comps: ['rhythm'], difficulty: 10, score: 100, assist: 0 }); expect(again.achievements.filter((x) => r.achievements.includes(x))).toEqual([])
    expect((await db.achievements.toArray()).every((x) => ACHIEVEMENTS.some((d) => d.id === x.id))).toBe(true)
  })
  it('counts repeated confusions in either direction', async () => {
    const e = { comps: ['ear'] as never, difficulty: 10, gen: 'earInterval', params: { level: 2 }, seed: 1 }
    for (const c of [['M3', 'P4'], ['P4', 'M3'], ['M3', 'P4']] as [string, string][]) await recordAttempt({ source: 'ear', refId: 'earInterval', title: 'x', exercise: e, score: 0, assist: 0, confusion: c })
    expect((await confusionPairs())[0]).toMatchObject({ n: 3, a: 'M3', b: 'P4' })
  })
})
describe('plan and time', () => {
  it('keeps finished tasks after reload and rebuild', async () => {
    const p = await todaysPlan('rec'), t = p.tasks[0]!; await markTask('rec', t.id); expect((await todaysPlan('rec')).tasks[0]!.done).toBe(true); expect((await todaysPlan('rec', true)).tasks.find((x) => x.kind === t.kind)!.done).toBe(true)
  })
  it('a missed day breaks a streak; an unfinished today does not', () => {
    const now = new Date('2026-06-10T12:00').getTime(), d = (...n: number[]) => new Map(n.map((k) => [dayKey(now - k * DAY), 600]))
    expect(streakOf(d(1, 2, 3), now)).toBe(3); expect(streakOf(d(0, 1), now)).toBe(2); expect(streakOf(d(2, 3), now)).toBe(0)
  })
  it('adds time per day and kind', async () => { await addTime('song', 60); await addTime('song', 30); expect([...(await timeByDay()).values()]).toEqual([90]); expect(await db.time.count()).toBe(1) })
})
describe('backup', () => {
  it('round-trips every table', async () => {
    await recordAttempt({ source: 'drill', refId: 'x', title: 'x', comps: ['rhythm'], difficulty: 10, score: 90, assist: 0 }); await saveSettings({ lang: 'en' }); await db.journal.add({ at: 1, day: '2026-01-01', text: 'chào', mood: 3, hard: '' })
    const a = JSON.parse(JSON.stringify(await exportAll(false))); for (const t of db.tables) await t.clear(); await importAll(a); const b = JSON.parse(JSON.stringify(await exportAll(false))); expect(b.tables).toEqual(a.tables)
  })
  it('refuses damaged files without touching data', async () => {
    const good = await exportAll(false)
    for (const bad of [null, {}, { app: 'x' }, { ...good, schema: 99 }, { ...good, tables: {} }, { ...good, tables: { ...good.tables, attempts: 'no' } }, { ...good, tables: { ...good.tables, lessons: [{}] } }]) await expect(importAll(bad)).rejects.toThrow()
    expect((await db.profile.get('me'))!.name).toBe('Test')
  })
})
describe('local tutor', () => {
  const kb = { terms: [['Legato', 'legato', 'Chơi liền tiếng']] as [string, string, string][], topics: [] }
  const data = async (): Promise<TutorData> => ({ level: 0, goals: [], skills: await loadSkills(), now: Date.now(), wins: [], recurring: [], minutesWeek: 0, daysWeek: 0, lastAdvice: null, next: null, threshold: 80 })
  it('answers music questions correctly in both languages and accents', async () => {
    const d = await data(), q = (s: string) => answer(s, d, kb).text
    expect(q('Hợp âm Cmaj7 gồm nốt nào?').vi).toContain('C, E, G, B'); expect(q('âm giai Rê trưởng').vi).toContain('D, E, F♯, G, A, B, C♯'); expect(q('G major scale').en).toContain('F♯'); expect(q('legato là gì').vi).toContain('liền tiếng')
  })
  it('puts pain first, admits missing data and unknown questions, and leaves the name out of AI data', async () => {
    const d = await data(); expect(answer('đau cổ tay khi chơi hợp âm C', d, kb).text.vi).toContain('dừng'); expect(answer('điểm yếu của tôi', d, kb).text.vi).toContain('Chưa có dữ liệu'); expect(answer('giá vàng thế nào', d, kb).basis).toBe('unknown'); expect(dataSummary(d)).not.toContain('Test')
  })
})
