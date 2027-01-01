import { describe, expect, it } from 'vitest'
import { parseScore } from '../src/core/score.ts'
import { analyzeTimed, analyzeWait, competencyEvidence, type PerfEvent } from '../src/core/scoring.ts'
import * as A from '../src/core/adaptive.ts'

const score = parseScore({ id: 's', title: '', tempo: 60, rh: 'C4:q D4 E4 F4 | G4:q F4 E4 D4 | C4:q E4 G4:h' })
const perfect = (src: PerfEvent['source'] = 'midi'): PerfEvent[] => score.notes.map((n) => ({ midi: n.midi, t: n.start, dur: n.dur * 0.95, vel: 70, source: src }))
describe('scoring', () => {
  it('perfect playing gives 100', () => {
    const r = analyzeTimed(score, score.notes, perfect(), 60)
    expect(r.overall).toBe(100); expect(r.wrong).toEqual([]); expect(r.playedTempo).toBe(60)
  })
  it('counts a wrong note once, a missing and an extra separately', () => {
    const ev = perfect(); ev[2] = { ...ev[2]!, midi: 63 }
    const r = analyzeTimed(score, score.notes, ev, 60)
    expect(r.wrong).toMatchObject([{ midi: 63, insteadOf: score.notes[2]!.id, measure: 0 }]); expect(r.metrics.notes).toBe(91)
    expect(analyzeTimed(score, score.notes, perfect().slice(1), 60).notes[0]!.status).toBe('missing')
    const x = analyzeTimed(score, score.notes, [...perfect(), { midi: 90, t: 5, source: 'midi' }], 60)
    expect(x.metrics.notes).toBe(92); expect(x.wrong[0]!.insteadOf).toBeUndefined()
  })
  it('detects late playing on one beat and names it', () => {
    const ev = perfect().map((e, i) => (score.notes[i]!.start % 4 === 2 ? { ...e, t: e.t + 0.25 } : e))
    const r = analyzeTimed(score, score.notes, ev, 60)
    expect(r.metrics.notes).toBe(100); expect(r.metrics.rhythm!).toBeLessThan(90)
    expect(r.notes.filter((n) => n.status === 'late').length).toBe(3)
    const r2 = analyzeTimed(score, score.notes, perfect().map((e, i) => (score.notes[i]!.start % 4 === 2 ? { ...e, t: e.t + 0.38 } : e)), 60)
    expect(r2.advice[0]!.vi).toMatch(/chậm ở phách 3/)
  })
  it('reports rushing tempo', () => expect(analyzeTimed(score, score.notes, perfect().map((e) => ({ ...e, t: e.t * 0.95 })), 60).playedTempo).toBe(63))
  it('microphone: no duration metric, uncertain sounds are not mistakes', () => {
    const ev = perfect('mic').slice(0, 9); ev.push({ midi: 50, t: 9.1, source: 'mic', confidence: 0.5 })
    const r = analyzeTimed(score, score.notes, ev, 60)
    expect(r.metrics.duration).toBeNull(); expect(r.metrics.notes).toBe(100); expect(r.wrong).toEqual([]); expect(r.uncertain).toBe(3)
  })
  it('silence scores zero, never a made-up number', () => { const r = analyzeTimed(score, score.notes, [], 60); expect(r.overall).toBe(0); expect(r.advice.length).toBe(1) })
  it('chords need all notes', () => {
    const c = parseScore({ id: 'c', title: '', tempo: 60, rh: '[C4 E4 G4]:h [F4 A4 C5]:h' })
    const ev = c.notes.map((n) => ({ midi: n.midi, t: n.start, source: 'midi' as const }))
    expect(analyzeTimed(c, c.notes, ev, 60).metrics.chords).toBe(100)
    expect(analyzeTimed(c, c.notes, ev.slice(1), 60).metrics.chords).toBe(77)
  })
  it('wait mode only measures pitch', () => {
    const r = analyzeWait(score, score.notes, new Map([[3, [66]]]), 11)
    expect(r.metrics).toMatchObject({ notes: 91, rhythm: null })
    expect(competencyEvidence({ comps: ['rhythm', 'reading', 'expression'] }, r)).toEqual({ reading: 91 })
  })
})
describe('adaptive', () => {
  const t0 = new Date(2027, 0, 4, 9).getTime()
  const ev = (day: number, score: number, difficulty = 20, assist = 0): A.Evidence => ({ at: t0 + day * A.DAY, score, difficulty, assist })
  it('ability rises with success, falls with failure, assistance counts less', () => {
    const s = A.newSkill('rhythm', 20)
    expect(A.updateSkill(s, ev(0, 100)).ability).toBeGreaterThan(20)
    expect(A.updateSkill(s, ev(0, 30)).ability).toBeLessThan(20)
    expect(A.updateSkill(s, ev(0, 100, 20, 1)).ability).toBeLessThan(A.updateSkill(s, ev(0, 100)).ability)
  })
  it('easy repetition does not inflate ability', () => { let s = A.newSkill('notes', 30); for (let i = 0; i < 50; i++) s = A.updateSkill(s, ev(0, 100, 5)); expect(s.ability).toBe(30) })
  it('stable mastery needs several passes on separate days', () => {
    let s = A.newSkill('notes', 20)
    for (let i = 0; i < 5; i++) s = A.updateSkill(s, ev(0, 95))
    expect(A.skillStatus(s, t0)).toBe('developing')
    s = A.updateSkill(s, ev(1, 95)); expect(A.skillStatus(s, t0 + A.DAY)).toBe('stable')
    expect(A.skillStatus(s, t0 + 40 * A.DAY)).toBe('refresh')
  })
  it('the brief example: rhythm and left hand outrank note recognition', () => {
    const sk = A.emptySkills()
    for (const [c, v] of [['notes', 96], ['rhythm', 62], ['chords', 90], ['coordination', 55], ['keyboard', 95], ['fingers', 85], ['timing', 85]] as const) { sk[c] = A.newSkill(c, 24); for (let i = 0; i < 4; i++) sk[c] = A.updateSkill(sk[c], ev(i, v, 24)) }
    const order = A.priorities(sk, 2, ['all'], t0 + 3 * A.DAY).map((p) => p.id)
    expect(order.indexOf('rhythm')).toBeLessThan(order.indexOf('notes')); expect(order.indexOf('coordination')).toBeLessThan(order.indexOf('chords'))
    expect(order.filter((c) => sk[c].attempts).slice(0, 2).sort()).toEqual(['coordination', 'rhythm'])
  })
  it('spaced repetition expands and contracts', () => {
    let r = A.firstReview('x', t0); expect(A.daysBetween(t0, r.due)).toBe(1)
    r = A.gradeReview(r, 90, t0); r = A.gradeReview(r, 90, t0); expect(A.daysBetween(t0, r.due)).toBe(7)
    r = A.gradeReview(r, 30, t0); expect(r.step).toBe(0); expect(r.lapses).toBe(1)
  })
  const input = (o: Partial<A.PlanInput> = {}): A.PlanInput => ({ now: t0, minutes: 45, size: 'rec', level: 2, skills: A.emptySkills(), goals: ['songs'], busy: false, lastPractice: t0 - A.DAY, nextLesson: { id: 'n', title: { vi: 'N', en: 'N' }, minutes: 12 }, dueReviews: [{ id: 'r', title: { vi: 'R', en: 'R' } }], songs: [{ id: 's', title: 'S', status: 'learning' }], ...o })
  it('plans add up exactly for every duration, size and level', () => {
    for (const minutes of [5, 10, 15, 30, 45, 60, 90, 120]) for (const size of ['min', 'rec', 'max'] as const) for (const level of [0, 1, 4, 10]) for (const busy of [false, true]) for (const gapDays of [0, 1, 9]) {
      const p = A.buildPlan(input({ minutes, size, level, busy, lastPractice: t0 - gapDays * A.DAY }))
      expect(p.tasks.reduce((a, t) => a + t.minutes, 0), JSON.stringify({ minutes, size, level, busy, gapDays })).toBe(p.minutes)
      expect(p.tasks.every((t) => t.minutes > 0)).toBe(true)
    }
  })
  it('busy week has no new lesson; long gap starts with a check and is shorter', () => {
    expect(A.buildPlan(input({ busy: true })).tasks.some((t) => t.kind === 'new')).toBe(false)
    const p = A.buildPlan(input({ lastPractice: t0 - 9 * A.DAY }))
    expect(p.tasks[0]!.kind).toBe('diagnostic'); expect(p.minutes).toBeLessThan(45)
  })
  it('placement uses gates, not an average', () => {
    const sk = A.emptySkills(); for (const c of Object.values(sk)) c.ability = 60
    expect(A.startLevel(sk).level).toBe(5); sk.rhythm.ability = 10
    expect(A.startLevel(sk)).toEqual({ level: 2, blockers: ['rhythm'] })
  })
})
