import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, ArrowRight, Check, Circle, CircleDot, Lock, X } from 'lucide-react'
import { db, loadSkills } from '../db/db.ts'
import { completeLesson, lessonState, levelPassed, passLevel, recordAttempt, reviewLesson, saveLessonStep, saveProfile, type AttemptResult, type LessonState } from '../db/learn.ts'
import { competency } from '../core/competency.ts'
import type { GenSpec, L10n } from '../core/exercise.ts'
import { parseScore, type ScoreDef } from '../core/score.ts'
import { LEVELS, PATHS, findLesson, findModule, loadLesson, type LessonMeta, type LevelMeta } from '../content/index.ts'
import type { ExamPart, Lesson, QuizItem, Step } from '../content/schema.ts'
import { engine } from '../audio/engine.ts'
import { Deltas, Drill, ExerciseView, type Outcome } from '../ui/Activity.tsx'
import { groups, stepExercise, toDef } from '../ui/lessonActivity.ts'
import { Piano, type KeyMark } from '../ui/Piano.tsx'
import { Sheet } from '../ui/Sheet.tsx'
import { useApp, usePracticeClock } from '../ui/app.tsx'
import { Bar, Chip, Empty, ListenBtn, Loading, Md, Note, Page, Section } from '../ui/kit.tsx'

const progressMap = async () => new Map((await db.lessons.toArray()).map((x) => [x.lessonId, x]))
export function useScorePlayer() {
  return (def: ScoreDef, tempo?: number) => { const s = parseScore(def), q = 60 / (tempo ?? s.tempo); void engine.cue(s.notes.map((n) => ({ midis: [n.midi], at: n.start * q, dur: n.dur * q * (n.staccato ? 0.45 : 0.96), vel: n.hand === 'R' ? 80 : 64 }))) }
}

/* ---------- 05 Roadmap ---------- */
export function Curriculum() {
  const { t, tl, profile: p } = useApp(), dueOnly = location.hash.includes('due=1')
  const d = useLiveQuery(async () => ({ prog: await progressMap(), due: await db.reviews.where('due').belowOrEqual(Date.now()).sortBy('due'), passed: new Set((await db.achievements.toArray()).map((a) => a.id)) }))
  if (!d || !p) return <Loading />
  const due = <Section title={t('Đến lịch ôn', 'Due for review')}>{d.due.length ? <ul className="list">{d.due.map((r) => { const l = findLesson(r.lessonId); return l && <li key={r.lessonId}><Link className="row justify-between" to={`/lesson/${l.id}?review=1`}><span>{tl(l.title)}</span><ArrowRight size={17} className="text-mute" /></Link></li> })}</ul> : <p className="text-mute">{t('Chưa có bài nào đến lịch ôn. Bài học xong sẽ quay lại sau 1, 3, 7, 16 rồi 35 ngày.', 'Nothing is due. Finished lessons return after 1, 3, 7, 16 and 35 days.')}</p>}</Section>
  return <Page title={t('Lộ trình', 'Roadmap')} sub={t('Nền tảng chung từ Level 0 đến 10, rồi tám hướng chuyên sâu. Level 0 đến 7 đã có bài học đầy đủ. Các level sau hiện có mục tiêu, bài kỹ thuật, luyện tai và bài kiểm tra; bài học chi tiết đang được viết.', 'A shared foundation from Level 0 to 10, then eight paths. Levels 0 to 7 have full lessons. Later levels have objectives, technique, ear work and assessments; their lessons are still being written.')}>
    {dueOnly && due}
    <ol className="mt-6">{LEVELS.map((lv) => { const ls = lv.modules.flatMap((m) => m.lessons), n = ls.filter((x) => d.prog.get(x.id)?.completedAt).length, here = p.level === lv.level, pass = d.passed.has(`level-${lv.level}`)
      return <li key={lv.level} className="relative flex gap-5 pb-2"><div className="flex flex-col items-center"><span className={`grid size-11 shrink-0 place-items-center rounded-full border-2 font-semibold ${pass ? 'border-accent bg-accent text-accent-ink' : here ? 'border-accent text-accent' : 'border-line text-mute'}`}>{pass ? <Check size={19} /> : lv.level}</span><span className="w-0.5 flex-1 bg-line" /></div>
        <div className="min-w-0 flex-1 pb-6"><Link to={`/level/${lv.level}`} className="text-lg font-semibold hover:underline">{tl(lv.title)}</Link> {here && <Chip tone="accent">{t('Bạn ở đây', 'You are here')}</Chip>}<p className="max-w-[62ch] text-mute">{lv.summary}</p>{ls.length > 0 ? <div className="mt-2 max-w-xs"><Bar value={n} max={ls.length} label={`Level ${lv.level}`} /><p className="mt-1 text-sm text-mute">{n}/{ls.length} {t('bài học', 'lessons')}</p></div> : <p className="mt-1 text-sm text-gold">{t('Chưa có bài học chi tiết', 'No written lessons yet')}</p>}</div></li> })}</ol>
    {!dueOnly && due}
    <Section title={t('Tám hướng chuyên sâu', 'Eight paths')}><p className="mb-3 max-w-[62ch] text-mute">{t('Chọn một hoặc nhiều hướng. Đổi hướng không làm mất tiến độ, vì mọi hướng dùng chung kỹ năng nền.', 'Choose one or more. Switching never loses progress, since all paths share the same skills.')}</p><ul className="list">{PATHS.map((x) => { const on = p.paths.includes(x.id); return <li key={x.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1 basis-72"><h3>{tl(x.title)}</h3><p className="text-mute">{x.summary}</p><p className="mt-1 text-sm text-mute">{t('Nên bắt đầu từ', 'Best from')} Level {x.from}</p></div><button className={on ? 'btn-main' : 'btn-line'} aria-pressed={on} onClick={() => void saveProfile({ paths: on ? p.paths.filter((y) => y !== x.id) : [...p.paths, x.id] })}>{on ? <><Check size={17} />{t('Đang theo', 'Following')}</> : t('Theo hướng này', 'Follow')}</button></div>
      <details className="mt-2"><summary className="min-h-9 cursor-pointer text-accent">{t('Học phần và dự án', 'Modules and projects')}</summary><ul className="mt-1 space-y-1">{x.modules.map((id) => { const m = findModule(id); return m && <li key={id}><Link className="text-accent underline underline-offset-4" to={`/module/${id}`}>{tl(m.module.title)}</Link> <span className="text-sm text-mute">Level {m.level.level}</span></li> })}</ul><ul className="mt-3 list-disc space-y-1 pl-5">{x.projects.map((pr) => <li key={pr.title}><b className="font-medium">{pr.title}</b> (Level {pr.level}): {pr.what}</li>)}</ul></details></li> })}</ul></Section>
  </Page>
}

/* ---------- 06 Level ---------- */
const List = ({ title, items }: { title: string; items: string[] }) => items.length ? <div><h3 className="mb-1">{title}</h3><ul className="list-disc space-y-1 pl-5 text-[0.96rem]">{items.map((x) => <li key={x}>{x}</li>)}</ul></div> : null
export function LevelPage() {
  const { t, tl, en, profile: p } = useApp(), id = Number(useParams().id), lv: LevelMeta | undefined = LEVELS[id]
  const d = useLiveQuery(async () => ({ prog: await progressMap(), skills: await loadSkills(), passed: await levelPassed(id) }), [id])
  if (!lv) return <Page title={t('Không có level này', 'No such level')} back={['/curriculum', t('Lộ trình', 'Roadmap')]}><Empty title={t('Lộ trình có Level 0 đến 10.', 'Levels run from 0 to 10.')} /></Page>
  if (!d || !p) return <Loading />
  return <Page title={`Level ${id}: ${tl(lv.title)}`} sub={lv.summary} back={['/curriculum', t('Lộ trình', 'Roadmap')]}>
    <p className="text-sm text-mute">{t('Thường mất', 'Usually takes')} {lv.hours[0]}–{lv.hours[1]} {t('giờ luyện tập', 'hours')}. {lv.benchmark}</p>
    <Section title={t('Học phần', 'Modules')}><ul className="list">{lv.modules.map((m) => { const n = m.lessons.filter((x) => d.prog.get(x.id)?.completedAt).length; return <li key={m.id}><Link to={`/module/${m.id}`} className="row justify-between gap-4"><span><span className="block font-medium">{tl(m.title)}{m.path && <span className="text-sm font-normal text-mute"> · {t('hướng', 'path')} {m.path}</span>}</span><span className="text-sm text-mute">{m.goal}</span></span><span className="shrink-0 text-sm text-mute">{m.lessons.length ? `${n}/${m.lessons.length}` : t('đang viết', 'planned')}</span></Link></li> })}</ul></Section>
    <Section title={t('Năng lực cần đạt', 'Target skills')}><ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2">{(Object.entries(lv.competencies) as [Parameters<typeof competency>[0], number][]).map(([c, v]) => <li key={c}><div className="flex justify-between text-[0.95rem]"><span>{en ? competency(c).en : competency(c).vi}</span><span className="tabular-nums text-mute">{Math.round(d.skills[c].ability)}/{v}</span></div><Bar value={Math.min(v, d.skills[c].ability)} max={v} label={competency(c).vi} /></li>)}</ul></Section>
    <Section title={t('Chi tiết', 'Details')}><div className="grid gap-x-10 gap-y-6 sm:grid-cols-2"><List title={t('Mục tiêu', 'Objectives')} items={lv.objectives} /><List title={t('Cần biết trước', 'Before you start')} items={lv.pre} /><List title={t('Lý thuyết', 'Theory')} items={lv.theory} /><List title={t('Kỹ thuật', 'Technique')} items={lv.technique} /><List title={t('Tác phẩm', 'Repertoire')} items={lv.repertoire} /><List title={t('Luyện tai', 'Ear')} items={lv.ear} /><List title={t('Thị tấu', 'Sight-reading')} items={lv.sight} /><List title={t('Lỗi thường gặp', 'Common mistakes')} items={lv.mistakes} /><List title={t('Khi bị kẹt', 'If you get stuck')} items={lv.remedial} /><List title={t('Tiêu chí hoàn thành', 'Completion criteria')} items={lv.criteria} /></div></Section>
    <Section title={t('Bài kiểm tra cuối level', 'Final assessment')}><p className="text-mute">{lv.exam.length} {t('phần. Xem bài học không tính là hoàn thành level; bài kiểm tra này mới quyết định.', 'parts. Reading lessons does not complete a level; this assessment does.')}</p><div className="mt-3 flex flex-wrap items-center gap-3"><Link className={d.passed ? 'btn-line' : 'btn-main'} to={`/exam/${id}`}>{d.passed ? t('Làm lại', 'Retake') : t('Vào bài kiểm tra', 'Open assessment')}</Link>{d.passed && <span className="text-accent">{t('Đã vượt qua', 'Passed')}</span>}{p.level !== id && <button className="btn-text" onClick={() => void saveProfile({ level: id })}>{t('Đặt làm level hiện tại', 'Make this my level')}</button>}</div></Section>
  </Page>
}

/* ---------- 07 Module ---------- */
const STATE: Record<LessonState, [typeof Check, string, string]> = { done: [Check, 'Đã xong', 'Done'], active: [CircleDot, 'Đang học', 'In progress'], open: [Circle, 'Sẵn sàng', 'Ready'], locked: [Lock, 'Cần học bài trước', 'Needs earlier lessons'] }
function LessonRow({ x, state }: { x: LessonMeta; state: LessonState }) {
  const { t, tl } = useApp(), [I, vi, en] = STATE[state]
  const body = <><I size={18} className={`shrink-0 ${state === 'done' ? 'text-accent' : 'text-mute'}`} /><span className="min-w-0 flex-1"><span className="block font-medium">{tl(x.title)}</span><span className="text-sm text-mute">{x.min} {t('phút', 'min')} · {t(vi, en)}{x.real && ` · ${t('nên có đàn thật', 'best on a real piano')}`}</span>{state === 'locked' && <span className="block text-sm text-mute">{t('Học trước', 'First')}: {x.pre.map((q) => { const l = findLesson(q); return l ? tl(l.title) : q }).join('; ')}</span>}</span></>
  return state === 'locked' ? <li className="row opacity-75">{body}</li> : <li><Link className="row" to={`/lesson/${x.id}`}>{body}<ArrowRight size={17} className="text-mute" /></Link></li>
}
export function ModulePage() {
  const { t, tl, en, profile: p } = useApp(), f = findModule(useParams().id ?? ''), prog = useLiveQuery(progressMap)
  if (!f) return <Page title={t('Không có học phần này', 'No such module')} back={['/curriculum', t('Lộ trình', 'Roadmap')]}><Empty title={t('Hãy chọn từ lộ trình.', 'Choose one from the roadmap.')} /></Page>
  if (!prog || !p) return <Loading />
  const { level, module: m } = f, practice: Record<string, string> = { ear: '/ear', theory: '/theory' }
  return <Page title={tl(m.title)} sub={m.goal} back={[`/level/${level.level}`, `Level ${level.level}`]}>
    <p className="text-sm text-mute">{t('Rèn', 'Trains')}: {m.comps.map((c) => (en ? competency(c).en : competency(c).vi.toLowerCase())).join(', ')}</p>
    {m.lessons.length > 0 && <ul className="list mt-5">{m.lessons.map((x) => <LessonRow key={x.id} x={x} state={lessonState(x.id, x.pre, prog, p.level)} />)}</ul>}
    {m.planned.length > 0 && <Section title={t('Đang được viết', 'Planned lessons')}><p className="mb-3 max-w-[62ch] text-mute">{t('Những bài này nằm trong lộ trình nhưng chưa có nội dung, nên chưa mở được.', 'These are on the roadmap but not written yet, so they cannot be opened.')}</p><ul className="list-disc space-y-1 pl-5">{m.planned.map((x: L10n) => <li key={x.vi}>{tl(x)}</li>)}</ul><div className="mt-4 flex flex-wrap gap-2"><Link className="btn-line" to={`/practice?comp=${m.comps.find((c) => !practice[c]) ?? m.comps[0]}`}>{t('Luyện kỹ năng liên quan', 'Practise related skills')}</Link>{m.comps.filter((c) => practice[c]).map((c) => <Link key={c} className="btn-line" to={practice[c]!}>{en ? competency(c).en : competency(c).vi}</Link>)}</div></Section>}
  </Page>
}

/* ---------- 08 Lesson player ---------- */
function Quiz({ items, onDone }: { items: QuizItem[]; onDone: (pct: number) => void }) {
  const { t } = useApp(), [i, setI] = useState(0), [pick, setPick] = useState<number | null>(null), right = useRef(0), q = items[i]!
  const order = useMemo(() => q.o.map((_, k) => k).sort((a, b) => ((a * 7 + i * 3 + q.q.length) % 5) - ((b * 7 + i * 3 + q.q.length) % 5)), [q, i])
  return <div><p className="mb-1 text-sm text-mute">{t('Câu', 'Question')} {i + 1}/{items.length}</p><p className="mb-4 text-lg font-medium">{q.q}</p><div className="grid gap-2">{order.map((k) => { const ok = pick !== null && k === q.a, bad = pick === k && k !== q.a; return <button key={k} className={`btn-line justify-between text-left ${ok ? 'border-accent bg-accent-soft' : bad ? 'border-bad' : ''}`} aria-disabled={pick !== null} onClick={() => { if (pick !== null) return; setPick(k); if (k === q.a) right.current++ }}>{q.o[k]}{ok ? <Check size={18} className="text-accent" /> : bad ? <X size={18} className="text-bad" /> : null}</button> })}</div>
    {pick !== null && <div className="enter mt-4" role="status"><p className="border-l-4 border-gold pl-3"><b className="font-medium">{pick === q.a ? t('Đúng.', 'Correct.') : t('Chưa đúng.', 'Not quite.')}</b> {q.why}</p><button className="btn-main mt-4" onClick={() => { if (i + 1 < items.length) { setI(i + 1); setPick(null) } else onDone(Math.round((right.current / items.length) * 100)) }}>{t('Tiếp', 'Next')}<ArrowRight size={17} /></button></div>}</div>
}
function SelfCheck({ items, onDone, label }: { items: string[]; onDone: (pct: number) => void; label?: string }) {
  const { t } = useApp(), [on, setOn] = useState<Set<number>>(new Set())
  return <div><ul className="grid gap-1">{items.map((x, i) => <li key={x}><label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" checked={on.has(i)} onChange={() => setOn((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n })} />{x}</label></li>)}</ul><p className="my-3 text-sm text-mute">{t('Ứng dụng không nhìn thấy bạn, nên phần này dựa vào sự thành thật của bạn.', 'The app cannot see you, so this part relies on your honesty.')}</p><button className="btn-main" onClick={() => onDone(Math.round((on.size / items.length) * 100))}>{label ?? t('Xong', 'Done')}</button></div>
}
function StepView({ x, step, idx, onDone }: { x: Lesson; step: Step; idx: string; onDone: (score: number) => void }) {
  const { tl } = useApp(), ex = useMemo(() => stepExercise(`${x.id}/${idx}`, x.title.vi, step, x.comps, findLesson(x.id)?.level ?? 0), [x, step, idx]), [res, setRes] = useState<AttemptResult | null>(null)
  const done = async (o: Outcome) => { setRes(await recordAttempt({ source: 'lesson', refId: `${x.id}/${idx}`, title: tl(x.title), comps: x.comps, difficulty: (findLesson(x.id)?.level ?? 0) * 10 + 4, score: o.score, assist: Math.max(o.assist, 0.3), ...(o.report ? { report: o.report } : {}), ...(o.mode ? { mode: o.mode } : {}), ...(o.tempo ? { tempo: o.tempo } : {}), ...(o.def ? { def: o.def } : {}) })); onDone(o.score) }
  return <div><p className="mb-4 max-w-[62ch] text-lg">{step.say}</p>{ex ? <ExerciseView ex={ex.kind === 'keys' ? { ...ex, prompt: { vi: step.press!.join('  '), en: step.press!.join('  ') } } : ex} onDone={(o) => void done(o)} /> : step.do ? <SelfCheck items={step.do} onDone={onDone} /> : step.drill ? <Drill spec={step.drill as GenSpec} seed={[...x.id + idx].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 1e5} count={step.drill.n} source="drill" onFinish={onDone} /> : null}{res && <div className="mt-3"><Deltas r={res} /></div>}</div>
}
type Part = { id: string; title: [string, string]; step?: Step; gate?: boolean }
export function LessonPage() {
  const id = useParams().id ?? '', { t, tl, profile: p } = useApp(), meta = findLesson(id), [x, setX] = useState<Lesson | null | 'error'>(null), [at, setAt] = useState<number | null>(null), review = location.hash.includes('review=1')
  useEffect(() => { let on = true; setX(null); setAt(null); loadLesson(id).then((l) => on && setX(l ?? 'error'), () => on && setX('error')); void db.lessons.get(id).then((r) => on && setAt(r && !r.completedAt && !review ? r.step : 0)); return () => { on = false; engine.stopAll() } }, [id, review])
  const prog = useLiveQuery(progressMap)
  if (x === 'error' || !meta) return <Page title={t('Không mở được bài học', 'Lesson unavailable')} back={['/curriculum', t('Lộ trình', 'Roadmap')]}><Empty title={t('Bài này không tồn tại hoặc chưa tải về khi có mạng.', 'It does not exist, or has not been downloaded yet.')} /></Page>
  if (!x || at === null || !prog || !p) return <Loading />
  if (lessonState(id, meta.pre, prog, p.level) === 'locked') return <Page title={tl(meta.title)} back={[`/module/${meta.module}`, tl(meta.moduleTitle)]}><Note>{t('Bài này cần kiến thức từ các bài trước:', 'This lesson builds on:')} <ul className="mt-2 list-disc pl-5">{meta.pre.filter((q) => !prog.get(q)?.completedAt).map((q) => <li key={q}><Link className="text-accent underline" to={`/lesson/${q}`}>{tl(findLesson(q)!.title)}</Link></li>)}</ul></Note></Page>
  return review ? <ReviewPlayer x={x} key={id} /> : <Player x={x} start={at} key={id} moduleId={meta.module} moduleTitle={tl(meta.moduleTitle)} />
}
function Player({ x, start, moduleId, moduleTitle }: { x: Lesson; start: number; moduleId: string; moduleTitle: string }) {
  const { t, tl } = useApp(), nav = useNavigate(), play = useScorePlayer()
  const parts = useMemo<Part[]>(() => [
    { id: 'goal', title: ['Mục tiêu', 'Goal'] }, ...(x.recall ? [{ id: 'recall', title: ['Nhớ lại', 'Recall'] as [string, string] }] : []), { id: 'idea', title: ['Ý tưởng chính', 'The idea'] }, { id: 'theory', title: ['Giải thích', 'Explanation'] }, { id: 'see', title: ['Nhìn', 'See'] }, { id: 'hear', title: ['Nghe', 'Hear'] },
    ...x.guide.map((step, i) => ({ id: `guide${i + 1}`, title: [`Làm cùng nhau ${i + 1}/${x.guide.length}`, `Together ${i + 1}/${x.guide.length}`] as [string, string], step })), ...x.solo.map((step, i) => ({ id: `solo${i + 1}`, title: [`Tự làm ${i + 1}/${x.solo.length}`, `On your own ${i + 1}/${x.solo.length}`] as [string, string], step })),
    { id: 'mistakes', title: ['Lỗi thường gặp', 'Common mistakes'] }, { id: 'quiz', title: ['Kiểm tra hiểu bài', 'Check'], gate: true }, { id: 'test', title: ['Thử thách', 'Challenge'], gate: true }, { id: 'end', title: ['Tổng kết', 'Summary'] },
  ], [x])
  const [i, setI] = useState(Math.min(start, parts.length - 2)), [quiz, setQuiz] = useState<number | null>(null), [test, setTest] = useState<number | null>(null), [skipReal, setSkipReal] = useState(false), [self, setSelf] = useState<number | null>(null), part = parts[i]!
  usePracticeClock('lesson')
  useEffect(() => { void saveLessonStep(x.id, i); engine.stopAll(); scrollTo(0, 0) }, [i, x.id])
  const see = x.see.score ? toDef(`${x.id}-see`, tl(x.title), x.see.score) : null, seeScore = useMemo(() => (see ? parseScore(see) : null), [x]), hearDef = toDef(`${x.id}-hear`, tl(x.title), x.hear.score), hearScore = useMemo(() => parseScore(hearDef), [x]) // eslint-disable-line
  const seeKeys = useMemo(() => { const g = x.see.keys ? groups(x.see.keys).flat() : []; return { midis: g, marks: new Map<number, KeyMark>(g.map((m, k) => [m, { tone: 'rh', ...(x.see.fingers?.[k] ? { finger: x.see.fingers[k] } : {}) }])) } }, [x])
  const pass = x.test.pass, tOk = (test !== null && test >= pass) || skipReal, qOk = quiz !== null && quiz >= 60
  const finish = async () => { await completeLesson(x.id, { quiz: quiz ?? 0, challenge: test, needsInstrument: skipReal && !(test !== null && test >= pass) }); setI(parts.length - 1) }
  const blocked = (part.id === 'quiz' && !qOk) || (part.id === 'test' && !tOk)
  const nx = (() => { const m = findModule(moduleId)!.module.lessons, k = m.findIndex((l) => l.id === x.id); return m[k + 1] })()
  return <Page back={[`/module/${moduleId}`, moduleTitle]}>
    <header className="mb-6"><h1 className="text-2xl sm:text-2xl">{tl(x.title)}</h1><div className="mt-3 flex items-center gap-3"><Bar value={i} max={parts.length - 1} label={t('Tiến độ bài học', 'Lesson progress')} /><span className="shrink-0 text-sm text-mute">{i + 1}/{parts.length}</span></div></header>
    <section key={part.id} className="enter"><h2 className="mb-3">{t(...part.title)}</h2>
      {part.id === 'goal' && <><ul className="list-disc space-y-1.5 pl-5 text-lg">{x.learn.map((g) => <li key={g}>{g}</li>)}</ul><p className="mt-5 max-w-[62ch]">{x.why}</p><p className="mt-3 max-w-[62ch] text-mute">{x.know} {t('Khoảng', 'About')} {x.min} {t('phút', 'minutes')}.</p>{x.test.real && <p className="mt-3 text-mute">{t('Phần thử thách của bài này nên làm trên đàn thật.', 'The challenge is best done on a real piano.')}</p>}</>}
      {part.id === 'recall' && x.recall && <Quiz items={[x.recall]} onDone={() => setI(i + 1)} />}
      {part.id === 'idea' && <div className="text-lg"><Md text={x.idea} /></div>}{part.id === 'theory' && <Md text={x.theory} />}
      {part.id === 'see' && <><p className="mb-4 max-w-[62ch] text-lg">{x.see.cap}</p>{seeScore && <div className="mb-5 rounded-lg bg-panel px-2"><Sheet score={seeScore} maxScale={1.2} label={x.see.cap} /></div>}{seeKeys.midis.length > 0 && <Piano lo={Math.max(21, Math.floor(Math.min(...seeKeys.midis) / 12) * 12)} hi={Math.min(108, Math.max(Math.floor(Math.max(...seeKeys.midis) / 12) * 12 + 12, Math.floor(Math.min(...seeKeys.midis) / 12) * 12 + 24))} marks={seeKeys.marks} />}</>}
      {part.id === 'hear' && <><p className="mb-4 max-w-[62ch] text-lg">{x.hear.cap}</p><ListenBtn onClick={() => play(hearDef)}>{t('Nghe', 'Listen')}</ListenBtn><div className="mt-4 rounded-lg bg-panel px-2"><Sheet score={hearScore} label={x.hear.cap} /></div></>}
      {part.step && <StepView x={x} step={part.step} idx={part.id} onDone={() => {}} />}
      {part.id === 'mistakes' && <ul className="list">{x.mistakes.map(([a, b]) => <li key={a} className="py-3"><p className="font-medium">{a}</p><p className="text-mute">{b}</p></li>)}</ul>}
      {part.id === 'quiz' && (quiz === null ? <Quiz items={x.quiz} onDone={(s) => { setQuiz(s); void recordAttempt({ source: 'lesson', refId: `${x.id}/quiz`, title: `${tl(x.title)}: ${t('kiểm tra', 'quiz')}`, comps: ['theory'], difficulty: (findLesson(x.id)?.level ?? 0) * 10 + 4, score: s, assist: 0 }) }} /> : <div><p className="text-lg">{t('Kết quả', 'Result')}: <b>{quiz}%</b></p><p className="mt-1 text-mute">{qOk ? t('Bạn đã nắm ý chính. Giờ thử áp dụng trên phím đàn.', 'You have the main idea. Now use it at the keyboard.') : t('Cần ít nhất 60% để đi tiếp. Đọc lại phần giải thích rồi thử lại.', 'You need 60% to continue. Reread the explanation and try again.')}</p>{!qOk && <div className="mt-4 flex gap-2"><button className="btn-main" onClick={() => setQuiz(null)}>{t('Làm lại', 'Try again')}</button><button className="btn-line" onClick={() => setI(parts.findIndex((q) => q.id === 'theory'))}>{t('Đọc lại', 'Reread')}</button></div>}</div>)}
      {part.id === 'test' && <><p className="mb-4 text-mute">{t('Cần đạt', 'Pass mark')}: {pass}{x.test.do ? '%' : ''}. {t('Làm lại bao nhiêu lần cũng được.', 'Retry as often as you like.')}</p><StepView x={x} step={x.test as Step} idx="test" onDone={(s) => setTest((o) => Math.max(o ?? 0, s))} />{test !== null && <p className={`mt-4 font-medium ${test >= pass ? 'text-accent' : ''}`} role="status">{test >= pass ? t(`Đạt: ${test}`, `Passed: ${test}`) : t(`Cao nhất: ${test}. Cần ${pass}. Thử chậm lại một chút.`, `Best: ${test}. You need ${pass}. Try a little slower.`)}</p>}{x.test.real && !tOk && <label className="mt-4 flex min-h-11 items-center gap-3"><input type="checkbox" checked={skipReal} onChange={(e) => setSkipReal(e.target.checked)} />{t('Tôi chưa có đàn thật. Cho đi tiếp và đánh dấu “cần làm lại trên đàn thật”.', 'I have no real piano yet. Continue and mark this “to redo on a real piano”.')}</label>}</>}
      {part.id === 'end' && <><p className="text-lg text-accent">{t('Hoàn thành bài học', 'Lesson complete')}</p><ul className="mt-3 list-disc space-y-1.5 pl-5">{x.sum.map((s) => <li key={s}>{s}</li>)}</ul><div className="mt-6"><p className="font-medium">{t('Bạn thấy chắc đến đâu?', 'How sure do you feel?')}</p><div className="mt-2 flex flex-wrap gap-2">{([[1, 'Còn lơ mơ', 'Unsure'], [2, 'Tạm ổn', 'Okay'], [3, 'Chắc', 'Confident']] as [number, string, string][]).map(([v, a, b]) => <button key={v} aria-pressed={self === v} className={`btn border ${self === v ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-panel'}`} onClick={() => { setSelf(v); void db.lessons.update(x.id, { self: v }); if (v === 1) void db.reviews.update(x.id, { due: Date.now() + 43200000 }) }}>{t(a, b)}</button>)}</div><p className="mt-3 text-sm text-mute">{self === 1 ? t('Bài này sẽ quay lại sớm hơn, vào buổi tới.', 'This will come back sooner, in your next session.') : t('Bài này sẽ quay lại để ôn vào ngày mai.', 'This returns for review tomorrow.')}</p></div></>}
    </section>
    <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">{part.id === 'end' ? <><Link className="btn-line" to={`/module/${moduleId}`}>{t('Về học phần', 'Back to module')}</Link>{nx ? <button className="btn-main" onClick={() => nav(`/lesson/${nx.id}`)}>{t('Bài tiếp', 'Next')}: {tl(nx.title)}<ArrowRight size={17} /></button> : <Link className="btn-main" to="/">{t('Trang chính', 'Home')}</Link>}</> : <><button className="btn-line" disabled={i === 0} onClick={() => setI(i - 1)}><ArrowLeft size={17} />{t('Trước', 'Back')}</button><button className="btn-main" disabled={blocked} onClick={() => (part.id === 'test' ? void finish() : setI(i + 1))}>{part.id === 'test' ? t('Hoàn thành', 'Complete') : t('Tiếp tục', 'Continue')}<ArrowRight size={17} /></button></>}</footer>
  </Page>
}
function ReviewPlayer({ x }: { x: Lesson }) {
  const { t, tl } = useApp(), [st, setSt] = useState<'quiz' | 'test' | 'end'>('quiz'), q = useRef(0), [score, setScore] = useState(0), [got, setGot] = useState<number | null>(null)
  usePracticeClock('review')
  const end = async (c: number | null) => { const s = c === null ? q.current : Math.round((q.current + c) / 2); setScore(s); await reviewLesson(x.id, s); setSt('end') }
  return <Page title={tl(x.title)} sub={t('Ôn nhanh: nhớ lại trước, rồi chơi.', 'Quick review: recall first, then play.')} back={['/curriculum?due=1', t('Danh sách ôn', 'Reviews')]}>
    {st === 'quiz' && <Quiz items={x.quiz} onDone={(s) => { q.current = s; if (x.test.real && x.test.do) void end(null); else setSt('test') }} />}
    {st === 'test' && <><StepView x={x} step={x.test as Step} idx="review" onDone={(s) => setGot((o) => Math.max(o ?? 0, s))} /><div className="mt-6 flex gap-2 border-t border-line pt-4"><button className="btn-main" disabled={got === null} onClick={() => void end(got)}>{t('Hoàn thành ôn', 'Finish review')}</button></div></>}
    {st === 'end' && <div><p className="text-lg">{t('Kết quả ôn', 'Review score')}: <b>{score}</b></p><p className="mt-1 text-mute">{score >= 80 ? t('Nhớ tốt. Lần ôn sau sẽ cách xa hơn.', 'Well remembered. The next review moves further away.') : score >= 60 ? t('Khá ổn. Khoảng cách ôn giữ nguyên.', 'Fair. The interval stays the same.') : t('Phần này đã phai. Bài sẽ quay lại sớm, và bạn nên mở lại bài học.', 'This has faded. It will return soon, and rereading the lesson will help.')}</p><div className="mt-5 flex gap-2"><Link className="btn-main" to="/curriculum?due=1">{t('Bài ôn khác', 'More reviews')}</Link><Link className="btn-line" to={`/lesson/${x.id}`}>{t('Mở lại bài học', 'Open lesson')}</Link></div></div>}
  </Page>
}

/* ---------- Level assessment ---------- */
export function ExamPage() {
  const id = Number(useParams().id), { t, tl } = useApp(), lv = LEVELS[id], key = `exam-L${id}`, [i, setI] = useState<number | null>(null), res = (useLiveQuery(async () => (await db.custom.get(key))?.data, [key]) ?? {}) as Record<number, number>, [seed, setSeed] = useState(() => Date.now() % 1e6), [play, setPlay] = useState<number | null>(null)
  usePracticeClock('exam', i !== null)
  if (!lv) return <Page title={t('Không có bài kiểm tra này', 'No such assessment')}><Empty title={t('Hãy chọn từ lộ trình.', 'Choose one from the roadmap.')} /></Page>
  const ok = (e: ExamPart, k: number) => (res[k] ?? -1) >= e.pass, all = lv.exam.every(ok)
  const save = async (k: number, s: number) => { const n = { ...res, [k]: Math.max(res[k] ?? 0, s) }; await db.custom.put({ id: key, kind: 'exam', at: Date.now(), data: n }); if (lv.exam.every((e, j) => (n[j] ?? -1) >= e.pass)) await passLevel(id) }
  const part = i === null ? null : lv.exam[i]!
  if (part && i !== null) return <Page title={tl(part.title)} sub={`${t('Cần đạt', 'Pass mark')} ${part.pass}`} actions={<button className="btn-line" onClick={() => { setI(null); setPlay(null) }}>{t('Về danh sách', 'Back to list')}</button>}>
    {part.drill && <Drill key={seed} spec={part.drill as GenSpec} seed={seed + i * 500} count={part.drill.n} source="drill" test onFinish={(s) => { void save(i, s); setSeed(seed + 1); setI(null) }} />}
    {part.play && <><ExerciseView test ex={stepExercise(`exam-L${id}/${i}`, tl(part.title), { say: '', play: part.play }, part.comps, id)!} onDone={(o) => { setPlay(o.score); void recordAttempt({ source: 'lesson', refId: `exam-L${id}/${i}`, title: tl(part.title), comps: part.comps, difficulty: id * 10 + 8, score: o.score, assist: 0, ...(o.report ? { report: o.report } : {}), ...(o.def ? { def: o.def } : {}) }); void save(i, o.score) }} />{play !== null && <button className="btn-main mt-4" onClick={() => { setI(null); setPlay(null) }}>{t('Tiếp', 'Continue')}</button>}</>}
    {part.self && <SelfCheck items={part.self} onDone={(s) => { void recordAttempt({ source: 'lesson', refId: `exam-L${id}/${i}`, title: tl(part.title), comps: part.comps, difficulty: id * 10 + 5, score: s, assist: 0, self: true }); void save(i, s); setI(null) }} />}
  </Page>
  return <Page title={t(`Bài kiểm tra cuối Level ${id}`, `Level ${id} final assessment`)} sub={t('Làm từng phần theo thứ tự bạn muốn, trong nhiều ngày cũng được. Điểm cao nhất của mỗi phần được giữ.', 'Do the parts in any order, over several days if you like. Your best score counts.')} back={[`/level/${id}`, `Level ${id}`]}>
    {all && <Note tone="good"><b className="font-semibold">{t(`Bạn đã hoàn thành Level ${id}.`, `You have passed Level ${id}.`)}</b> <Link className="text-accent underline" to="/achievements">{t('Xem chứng nhận cá nhân', 'See your personal certificate')}</Link></Note>}
    <ul className="list mt-4">{lv.exam.map((e, k) => <li key={k} className="row justify-between gap-4"><span><span className="block font-medium">{tl(e.title)}</span><span className="text-sm text-mute">{t('Cần', 'Needs')} {e.pass}{e.self ? `, ${t('tự đánh giá', 'self-assessed')}` : ''}{e.real ? `, ${t('nên dùng đàn thật', 'real piano advised')}` : ''}</span></span><span className="flex items-center gap-3">{res[k] !== undefined && <span className={`tabular-nums ${ok(e, k) ? 'text-accent' : ''}`}>{ok(e, k) && <Check size={16} className="mr-1 inline" />}{res[k]}</span>}<button className="btn-line" onClick={() => { void engine.start(); setI(k) }}>{res[k] === undefined ? t('Làm', 'Start') : t('Làm lại', 'Retry')}</button></span></li>)}</ul></Page>
}
