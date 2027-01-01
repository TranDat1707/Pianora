import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Check, Pause, Play, RefreshCw, SkipForward } from 'lucide-react'
import { db, loadSkills, type Profile as P } from '../db/db.ts'
import { experience, levelPassed, markTask, nextLesson, saveProfile, saveSettings, smallWins, streakOf, timeByDay, todaysPlan } from '../db/learn.ts'
import { dayKey, DAY, GOALS, newSkill, planMinutes, priorities, skillStatus, startLevel, TASK_LABEL, type DailyTask, type GoalId, type PlanSize } from '../core/adaptive.ts'
import { competency, type CompetencyId } from '../core/competency.ts'
import type { GenSpec } from '../core/exercise.ts'
import { LEVELS, findLesson } from '../content/index.ts'
import { fromMidi, displayPc, isBlack } from '../core/theory.ts'
import { engine } from '../audio/engine.ts'
import { Drill } from '../ui/Activity.tsx'
import { fmtMin, useApp, usePracticeClock } from '../ui/app.tsx'
import { geometry } from '../ui/Piano.tsx'
import { useSession } from '../ui/session.ts'
import { Bar, Chip, Loading, Note, Page, Section, Segmented, Toggle } from '../ui/kit.tsx'

/* ---------- 01 Welcome ---------- */
const EXP: [string, string, string, number][] = [['never', 'Chưa từng chạm vào đàn', 'I have never played', 0], ['little', 'Biết chút ít, chưa học bài bản', 'I know a little', 0], ['some', 'Đọc được nốt và chơi bài đơn giản', 'I read notes and play simple pieces', 1], ['returning', 'Từng học, nay quay lại', 'I am returning to piano', 1], ['advanced', 'Chơi hai tay vững, biết hợp âm', 'Confident with both hands and chords', 3]]
const INSTR: [string, string, string, number][] = [['none', 'Chưa có đàn, dùng đàn ảo', 'No piano, virtual keyboard', 88], ['keyboard', 'Keyboard 61 phím', '61-key keyboard', 61], ['digital', 'Piano điện 88 phím', '88-key digital piano', 88], ['acoustic', 'Piano cơ', 'Acoustic piano', 88]]
export const LO: Record<number, [number, number]> = { 88: [21, 108], 76: [28, 103], 73: [28, 100], 61: [36, 96], 49: [36, 84] }
export function Welcome() {
  const { t, settings, en, profile } = useApp(), nav = useNavigate(), [i, setI] = useState(0)
  const [name, setName] = useState(''), [exp, setExp] = useState('never'), [instr, setInstr] = useState('none'), [goals, setGoals] = useState<GoalId[]>([]), [min, setMin] = useState(30), [style, setStyle] = useState(''), [theory, setTheory] = useState('none')
  useEffect(() => { if (profile) nav('/', { replace: true }) }, []) // eslint-disable-line
  const finish = async (place: boolean) => {
    const keys = INSTR.find((x) => x[0] === instr)![3]
    const p: P = { id: 'me', name: name.trim(), createdAt: Date.now(), experience: `${exp}/${theory}`, instrument: instr, keys, pedal: instr === 'digital' || instr === 'acoustic', mic: false, midi: instr === 'digital' || instr === 'keyboard', goals: goals.length ? goals : ['all'], paths: [], minutes: min, flexible: min === 0, style, level: 0, placed: false, weeklyGoalDays: 4, busyUntil: null }
    await db.profile.put({ ...p, minutes: min || 20 }); await saveSettings({ lo: LO[keys]![0], hi: LO[keys]![1] })
    void navigator.storage?.persist?.(); void engine.start(); nav(place ? '/placement' : '/', { replace: true })
  }
  const opt = (on: boolean) => `flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-left ${on ? 'border-accent bg-accent-soft font-medium' : 'border-line bg-panel hover:border-mute'}`
  const steps = [
    <div key="0"><h1>{t('Chào mừng đến với Pianora', 'Welcome to Pianora')}</h1><p className="mt-3 max-w-[56ch] text-mute">{t('Một lộ trình piano dành riêng cho bạn, từ phím đầu tiên đến khi tự học được. Mọi dữ liệu nằm trên máy này, không cần tài khoản.', 'A piano path made for you, from the first key to independent playing. Everything stays on this device. No account needed.')}</p><label className="mt-6 block max-w-sm"><span className="mb-1.5 block font-medium">{t('Mình nên gọi bạn là gì?', 'What should we call you?')}</span><input className="field" value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label></div>,
    <div key="1"><h1>{t('Bạn đang ở đâu với piano?', 'Where are you with piano?')}</h1><div className="mt-5 grid gap-2">{EXP.map(([k, v, e]) => <button key={k} className={opt(exp === k)} aria-pressed={exp === k} onClick={() => setExp(k)}>{en ? e : v}{exp === k && <Check size={18} className="text-accent" />}</button>)}</div><p className="mb-2 mt-5 font-medium">{t('Nhạc lý của bạn?', 'Your theory knowledge?')}</p><Segmented label="theory" value={theory} onChange={setTheory} options={[['none', t('Chưa biết', 'None')], ['basic', t('Cơ bản', 'Basic')], ['good', t('Khá vững', 'Solid')]]} /></div>,
    <div key="2"><h1>{t('Bạn có nhạc cụ nào?', 'What instrument do you have?')}</h1><p className="mt-2 text-mute">{t('Chưa có đàn vẫn bắt đầu được. Ứng dụng sẽ ghi rõ bài nào cần đàn thật.', 'You can start without one. The app marks exercises that need a real piano.')}</p><div className="mt-5 grid gap-2">{INSTR.map(([k, v, e]) => <button key={k} className={opt(instr === k)} aria-pressed={instr === k} onClick={() => setInstr(k)}>{en ? e : v}{instr === k && <Check size={18} className="text-accent" />}</button>)}</div></div>,
    <div key="3"><h1>{t('Bạn muốn piano mang lại điều gì?', 'What do you want from piano?')}</h1><p className="mt-2 text-mute">{t('Chọn bao nhiêu cũng được, đổi lúc nào cũng được.', 'Choose any number. You can change this later.')}</p><div className="mt-5 flex flex-wrap gap-2">{GOALS.map((g) => <button key={g.id} aria-pressed={goals.includes(g.id)} className={`btn border ${goals.includes(g.id) ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-panel'}`} onClick={() => setGoals((x) => (x.includes(g.id) ? x.filter((y) => y !== g.id) : [...x, g.id]))}>{en ? g.en : g.vi}</button>)}</div><label className="mt-6 block max-w-md"><span className="mb-1.5 block font-medium">{t('Thể loại hoặc nghệ sĩ bạn thích (không bắt buộc)', 'Styles or artists you love (optional)')}</span><input className="field" value={style} maxLength={120} onChange={(e) => setStyle(e.target.value)} /></label></div>,
    <div key="4"><h1>{t('Mỗi ngày bạn dành được bao lâu?', 'How long can you practise each day?')}</h1><div className="mt-5 flex flex-wrap gap-2">{[10, 20, 30, 45, 60, 90].map((m) => <button key={m} aria-pressed={min === m} className={`btn border ${min === m ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-panel'}`} onClick={() => setMin(m)}>{m} {t('phút', 'min')}</button>)}<button aria-pressed={min === 0} className={`btn border ${min === 0 ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-panel'}`} onClick={() => setMin(0)}>{t('Linh hoạt', 'Flexible')}</button></div>
      <div className="mt-8 border-t border-line pt-6"><h2>{t('Bắt đầu từ đâu?', 'Where to start?')}</h2><p className="mt-1 max-w-[58ch] text-mute">{exp === 'never' ? t('Bạn mới hoàn toàn nên bắt đầu ngay từ Level 0, không cần kiểm tra.', 'As a complete beginner, start at Level 0. No test needed.') : t('Bài kiểm tra 5 đến 10 phút đo riêng từng kỹ năng để tìm đúng điểm bắt đầu. Bạn cũng có thể bỏ qua.', 'A 5 to 10 minute check measures each skill separately to find your starting point. You can skip it.')}</p>
        <div className="mt-4 flex flex-wrap gap-2">{exp === 'never' ? <button className="btn-main" onClick={() => void finish(false)}>{t('Bắt đầu từ Level 0', 'Start at Level 0')}<ArrowRight size={17} /></button> : <><button className="btn-main" onClick={() => void finish(true)}>{t('Làm bài kiểm tra', 'Take the placement check')}</button><button className="btn-line" onClick={() => void finish(false)}>{t('Bỏ qua, bắt đầu từ Level 0', 'Skip, start at Level 0')}</button></>}</div></div></div>,
  ]
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 py-8 sm:py-14">
      <div className="mb-10 flex items-center justify-between"><span className="text-xl font-semibold tracking-tight">Pianora</span><Segmented label="Language" value={settings.lang} onChange={(lang) => void saveSettings({ lang })} options={[['vi', 'Tiếng Việt'], ['en', 'English']]} /></div>
      <div className="enter flex-1" key={i}>{steps[i]}</div>
      <div className="mt-10 flex items-center justify-between gap-4 border-t border-line pt-4"><button className="btn-text" disabled={i === 0} onClick={() => setI(i - 1)}>{t('Quay lại', 'Back')}</button><span className="text-sm text-mute">{i + 1}/{steps.length}</span>{i < steps.length - 1 ? <button className="btn-main" onClick={() => setI(i + 1)}>{t('Tiếp tục', 'Continue')}</button> : <span className="w-20" />}</div>
    </div>
  )
}

/* ---------- 02 Placement ---------- */
type Rung = { level: number; spec: GenSpec; n: number }
const LADDER: { comp: CompetencyId; needs?: CompetencyId; rungs: Rung[] }[] = [
  { comp: 'keyboard', rungs: [{ level: 0, spec: { gen: 'findKey', params: { level: 0 } }, n: 3 }] },
  { comp: 'rhythm', rungs: [1, 2, 3, 4].map((level) => ({ level, spec: { gen: 'rhythmTap', params: { level, measures: 2 } }, n: 1 })) },
  { comp: 'notes', needs: 'keyboard', rungs: [1, 2, 3].map((level) => ({ level, spec: { gen: 'noteId', params: { level } }, n: 3 })) },
  { comp: 'reading', needs: 'notes', rungs: [1, 2, 3, 4].map((level) => ({ level, spec: { gen: 'sightReading', params: { level } }, n: 1 })) },
  { comp: 'chords', needs: 'notes', rungs: [2, 3, 4].map((level) => ({ level, spec: { gen: level === 3 ? 'inversionId' : 'chordBuild', params: { level } }, n: 2 })) },
  { comp: 'scales', needs: 'notes', rungs: [2, 3, 4].map((level) => ({ level, spec: { gen: 'scalePlay', params: { level, hand: 'R' } }, n: 1 })) },
  { comp: 'coordination', needs: 'reading', rungs: [2, 3, 4].map((level) => ({ level, spec: { gen: 'coordination', params: { level } }, n: 1 })) },
  { comp: 'ear', rungs: [{ level: 1, spec: { gen: 'earMatch', params: { level: 1 } }, n: 2 }, { level: 2, spec: { gen: 'earChord', params: { level: 2 } }, n: 3 }, { level: 3, spec: { gen: 'earInterval', params: { level: 3 } }, n: 3 }] },
]
export function Placement() {
  const { t, en, profile } = useApp(), nav = useNavigate(), [go, setGo] = useState(false), [si, setSi] = useState(0), [ri, setRi] = useState(0), [res, setRes] = useState<Partial<Record<CompetencyId, number>>>({}), [out, setOut] = useState<{ level: number; blockers: CompetencyId[] } | null>(null)
  const seed = useRef(Math.floor(Math.random() * 1e6)), best = useRef(new Map<CompetencyId, number>())
  usePracticeClock('placement', go && !out)
  const advance = async (score: number | null) => {
    const sec = LADDER[si]!, rung = sec.rungs[ri]!, pass = score !== null && score >= 70
    if (pass) best.current.set(sec.comp, rung.level === 0 ? 12 : rung.level * 10 + 7)
    if (pass && ri + 1 < sec.rungs.length) { setRi(ri + 1); return }
    let n = si + 1
    while (n < LADDER.length && LADDER[n]!.needs && !best.current.has(LADDER[n]!.needs!)) n++
    setRes(Object.fromEntries(best.current))
    if (n < LADDER.length) { setSi(n); setRi(0); return }
    // the placement sets the starting estimate; stability still has to be shown over several days
    const skills = await loadSkills()
    for (const { comp } of LADDER) { const a = best.current.get(comp) ?? 0; skills[comp] = { ...newSkill(comp, a), attempts: skills[comp].attempts, recent: skills[comp].recent, last: skills[comp].last, days: skills[comp].days } }
    for (const [c, from] of [['timing', 'rhythm'], ['fingers', 'scales'], ['technique', 'scales'], ['theory', 'chords'], ['sight', 'reading']] as [CompetencyId, CompetencyId][]) skills[c] = { ...skills[c], ability: Math.max(skills[c].ability, Math.round(skills[from].ability * 0.8)) }
    await db.skills.bulkPut(Object.values(skills)); const r = startLevel(skills); await saveProfile({ placed: true, level: r.level }); await db.plans.clear(); setOut(r)
  }
  if (out) return <Page title={t(`Điểm bắt đầu của bạn: Level ${out.level}`, `Your starting point: Level ${out.level}`)} sub={en ? LEVELS[out.level]!.title.en : LEVELS[out.level]!.summary}>
    <ul className="list">{LADDER.map(({ comp }) => <li key={comp} className="row justify-between"><span>{en ? competency(comp).en : competency(comp).vi}</span><span className="text-mute">{res[comp] === undefined ? t('Cần học từ đầu', 'Start from the basics') : res[comp]! <= 12 ? t('Đã quen', 'Familiar') : `${t('Đạt mức', 'At')} Level ${Math.floor(res[comp]! / 10)}`}</span></li>)}</ul>
    {out.blockers.length > 0 && <p className="mt-4">{t('Để lên level tiếp theo, hãy tập trung vào: ', 'To reach the next level, focus on: ')}<b>{out.blockers.map((b) => (en ? competency(b).en : competency(b).vi.toLowerCase())).join(', ')}</b>.</p>}
    <p className="mt-3 text-mute">{t('Đây là ước lượng ban đầu. Nó sẽ tự điều chỉnh theo kết quả luyện tập, và bạn có thể đổi level trong Hồ sơ.', 'This is a first estimate. It adjusts as you practise, and you can change your level in Profile.')}</p>
    <button className="btn-main mt-6" onClick={() => nav('/')}>{t('Về trang chính', 'Go home')}<ArrowRight size={17} /></button></Page>
  if (!go) return <Page title={t('Kiểm tra xếp lớp', 'Placement check')} sub={t('Khoảng 5 đến 10 phút. Mỗi kỹ năng được đo riêng và dừng lại khi bài bắt đầu khó, nên bạn không phải làm hết mọi phần.', 'About 5 to 10 minutes. Each skill is measured separately and stops when it gets hard.')}>
    {profile?.placed && <Note>{t('Bạn đã kiểm tra trước đây. Làm lại sẽ đặt lại mức ước lượng của các kỹ năng được kiểm tra, không xóa bài đã học.', 'You did this before. Retaking resets the estimates of tested skills but keeps your lessons.')}</Note>}
    <ul className="list mt-4">{LADDER.map(({ comp }) => <li key={comp} className="row">{en ? competency(comp).en : competency(comp).vi}</li>)}</ul><p className="mt-4 text-mute">{t('Dùng đàn ảo, phím máy tính, đàn MIDI hoặc micro đều được. Nên bật loa hoặc tai nghe.', 'Use the on-screen piano, computer keys, MIDI or microphone. Turn the sound on.')}</p>
    <div className="mt-6 flex gap-2"><button className="btn-main" onClick={() => { void engine.start(); setGo(true) }}>{t('Bắt đầu', 'Start')}</button><Link className="btn-line" to="/">{t('Để sau', 'Later')}</Link></div></Page>
  const sec = LADDER[si]!, rung = sec.rungs[ri]!
  return <Page title={en ? competency(sec.comp).en : competency(sec.comp).vi} actions={<button className="btn-line" onClick={() => void advance(null)}><SkipForward size={17} />{t('Tôi chưa học phần này', 'I have not learned this')}</button>}>
    <div className="mb-6"><Bar value={si} max={LADDER.length} label={t('Tiến độ kiểm tra', 'Placement progress')} /></div>
    <Drill key={`${si}-${ri}`} spec={rung.spec} seed={seed.current + si * 1000 + ri * 100} count={rung.n} source="placement" test onFinish={(a) => void advance(a)} /></Page>
}

/* ---------- 03 Home ---------- */
/** Signature element: the learner's own keyboard, coloured by measured accuracy per key. */
function KeyMap() {
  const { t, settings } = useApp(), ref = useRef<HTMLDivElement>(null), [w, setW] = useState(600), [tip, setTip] = useState<number | null>(null)
  const data = useLiveQuery(async () => { const m = new Map<number, [number, number]>(); for (const a of await db.attempts.orderBy('at').reverse().limit(200).toArray()) for (const n of a.report?.notes ?? []) { if (n.status === 'uncertain') continue; const e = m.get(n.midi) ?? [0, 0]; e[1]++; if (n.status !== 'missing') e[0]++; m.set(n.midi, e) } return m })
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(e!.contentRect.width)); ro.observe(ref.current!); return () => ro.disconnect() }, [])
  const g = geometry(21, 108, w / 52), h = Math.max(44, Math.min(84, w / 11)), known = data ? [...data].filter(([, [, n]]) => n >= 3) : [], solid = known.filter(([, [a, n]]) => a / n >= 0.85).length
  const col = (m: number) => { const e = data?.get(m); if (!e || e[1] < 3) return isBlack(m) ? 'var(--key-black)' : 'var(--key-white)'; return e[0] / e[1] >= 0.85 ? 'var(--accent)' : 'var(--gold)' }
  const keys = Array.from({ length: 88 }, (_, i) => 21 + i).sort((a, b) => +isBlack(a) - +isBlack(b)), e = tip === null ? null : data?.get(tip), p = tip === null ? null : fromMidi(tip)
  return <figure className="mt-8"><div ref={ref} style={{ height: h }}><svg width={w} height={h} role="img" aria-label={t(`Bản đồ phím: ${solid} phím đã vững trên ${known.length} phím đã đo`, `Key map: ${solid} secure of ${known.length} measured keys`)} onPointerLeave={() => setTip(null)}>{keys.map((m) => <rect key={m} x={g.x(m) + 0.5} y={0} width={Math.max(1, g.w(m) - 1)} height={isBlack(m) ? h * 0.6 : h} rx={1.5} fill={col(m)} stroke="var(--key-edge)" strokeWidth={0.5} onPointerEnter={() => setTip(m)} onPointerDown={() => setTip(m)} />)}</svg></div>
    <figcaption className="mt-2 flex min-h-6 flex-wrap gap-x-5 text-sm text-mute">{p && tip !== null ? <span className="text-ink">{displayPc(p, settings.naming)}{p.octave}: {e && e[1] >= 3 ? t(`đúng ${e[0]} trên ${e[1]} lần`, `${e[0]} of ${e[1]} right`) : t('chưa đủ dữ liệu', 'not enough data')}</span> : known.length ? <><span><b className="text-accent">■</b> {t(`${solid} phím vững`, `${solid} secure keys`)}</span><span><b className="text-gold">■</b> {t(`${known.length - solid} phím cần luyện`, `${known.length - solid} to work on`)}</span></> : t('Bàn phím của bạn. Phím sẽ đổi màu theo độ chính xác khi bạn bắt đầu chơi.', 'Your keyboard. Keys take on colour as you play and your accuracy is measured.')}</figcaption></figure>
}
export function HomePage() {
  const { t, tl, en, profile: p } = useApp(), nav = useNavigate(), ses = useSession()
  const d = useLiveQuery(async () => {
    const pr = (await db.profile.get('me'))!, [time, wins, next, skills, xp, done, last, plan] = await Promise.all([timeByDay(), smallWins(), nextLesson(pr), loadSkills(), experience(), db.lessons.filter((x) => !!x.completedAt).toArray(), db.lessons.orderBy('updatedAt').last(), db.plans.get(`${dayKey(Date.now())}-rec`)])
    const lv = LEVELS[pr.level]!, ids = lv.modules.flatMap((m) => m.lessons.map((l) => l.id)), n = ids.filter((i) => done.some((x) => x.lessonId === i)).length
    return { time, wins, next, skills, xp, lv, n, total: ids.length, last: last && !last.completedAt ? last.lessonId : null, plan, passed: await levelPassed(pr.level), lessons: done.length }
  }, [p?.level, p?.minutes])
  if (!d || !p) return <Loading />
  const now = Date.now(), today = d.time.get(dayKey(now)) ?? 0, streak = streakOf(d.time), busy = !!p.busyUntil && p.busyUntil > now, mins = planMinutes(p.minutes, 'rec', busy, 0), doneToday = d.plan?.tasks.every((x) => x.done || x.kind === 'break')
  const focus = priorities(d.skills, p.level, p.goals, now).slice(0, 2), nl = d.next ? findLesson(d.next) : null, resume = d.last ? findLesson(d.last) : null, hour = new Date().getHours()
  const week = Array.from({ length: 7 }, (_, i) => now - (6 - i) * DAY), running = ses.date === dayKey(now)
  const go = (size: PlanSize) => { void engine.start(); nav(`/today?size=${size}`) }
  return <Page>
    <p className="text-mute">{hour < 11 ? t('Chào buổi sáng', 'Good morning') : hour < 18 ? t('Chào buổi chiều', 'Good afternoon') : t('Chào buổi tối', 'Good evening')}{p.name && `, ${p.name}`}</p>
    <h1 className="mt-1">{doneToday ? t('Buổi tập hôm nay đã xong', 'Today’s practice is done') : running ? t('Buổi tập của bạn đang chờ', 'Your session is waiting') : t(`Hôm nay: khoảng ${mins} phút`, `Today: about ${mins} minutes`)}</h1>
    <p className="mt-2 max-w-[60ch] text-mute">{doneToday ? t('Nghỉ ngơi cũng là một phần của luyện tập. Nếu còn hứng, hãy chơi tự do.', 'Rest is part of practice. If you still feel like it, play freely.') : <>{nl && !busy ? <>{t('Bài mới', 'New lesson')}: <span className="text-ink">{tl(nl.title)}</span>. </> : null}{focus.length > 0 && <>{t('Trọng tâm', 'Focus')}: <span className="text-ink">{focus.map((f) => (en ? competency(f.id).en : competency(f.id).vi.toLowerCase())).join(', ')}</span>.</>}</>}</p>
    <div className="mt-5 flex flex-wrap gap-2"><button className="btn-main px-6" onClick={() => go(running ? ses.size : 'rec')}><Play size={18} fill="currentColor" />{running ? t('Tiếp tục buổi tập', 'Continue session') : t('Bắt đầu buổi tập', 'Start practice')}</button><button className="btn-line" onClick={() => go('min')}>{t('Tôi chỉ có 10 phút', 'I only have 10 minutes')}</button></div>
    <KeyMap />
    <nav aria-label={t('Lối tắt', 'Shortcuts')} className="mt-5 flex flex-wrap gap-x-6 gap-y-1 border-y border-line py-1.5">{([...(resume ? [[`/lesson/${resume.id}`, t('Tiếp tục bài học trước', 'Continue last lesson')]] : []), ['/curriculum?due=1', t('Ôn lại kiến thức', 'Review')], ['/piano', t('Chơi tự do', 'Free play')], ['/curriculum', t('Xem lộ trình', 'See the roadmap')], ['/tutor', t('Hỏi gia sư', 'Ask the tutor')]] as [string, string][]).map(([to, x]) => <Link key={to} to={to} className="inline-flex min-h-11 items-center font-medium text-accent hover:underline">{x}</Link>)}</nav>
    <div className="mt-9 grid gap-x-12 gap-y-9 md:grid-cols-2">
      <section><h2>{t('Bạn đang ở đâu', 'Where you are')}</h2><p className="mt-2 text-lg font-medium"><Link className="hover:underline" to={`/level/${p.level}`}>Level {p.level}: {tl(d.lv.title)}</Link></p>{d.total ? <><p className="mb-2 mt-1 text-sm text-mute">{d.n}/{d.total} {t('bài học', 'lessons')}</p><Bar value={d.n} max={d.total} label={t('Tiến độ level', 'Level progress')} /></> : <p className="mt-1 text-sm text-mute">{t('Level này chưa có bài học chi tiết. Bạn vẫn luyện được kỹ thuật, tai, thị tấu và tác phẩm ở mức này.', 'This level has no written lessons yet. Technique, ear, sight-reading and pieces are available.')}</p>}
        <p className="mt-4 text-mute">{t('Cột mốc kế tiếp', 'Next milestone')}: <span className="text-ink">{nl && d.n < d.total ? tl(nl.title) : d.passed ? t(`Khám phá Level ${Math.min(10, p.level + 1)}`, `Explore Level ${Math.min(10, p.level + 1)}`) : <Link className="text-accent underline" to={`/exam/${p.level}`}>{t(`Bài kiểm tra cuối Level ${p.level}`, `Level ${p.level} final assessment`)}</Link>}</span></p></section>
      <section><h2>{t('Tuần này', 'This week')}</h2><div className="mt-3 flex gap-2" role="img" aria-label={week.map((x) => `${dayKey(x)}: ${fmtMin(d.time.get(dayKey(x)) ?? 0, en)}`).join('; ')}>{week.map((x) => { const s = d.time.get(dayKey(x)) ?? 0; return <div key={x} className="flex-1 text-center" title={fmtMin(s, en)}><div className="flex h-16 items-end rounded bg-sunk"><div className="w-full rounded bg-accent" style={{ height: `${Math.min(100, (s / 60 / Math.max(10, p.minutes)) * 100)}%` }} /></div><span className="text-xs text-mute">{new Intl.DateTimeFormat(en ? 'en-GB' : 'vi-VN', { weekday: 'narrow' }).format(x)}</span></div> })}</div><p className="mt-2 text-sm text-mute">{t('Hôm nay', 'Today')} {fmtMin(today, en)}{streak > 1 && ` · ${t(`${streak} ngày liên tiếp`, `${streak} days in a row`)}`} · {d.xp} XP</p></section>
      <section><h2>{t('Điều đã tiến bộ', 'What improved')}</h2>{d.wins.length ? <ul className="mt-2 space-y-1.5">{d.wins.slice(0, 3).map((w, i) => <li key={i} className="border-l-4 border-accent pl-3">{tl(w)}</li>)}</ul> : <p className="mt-2 text-mute">{t('Sau vài buổi tập, tiến bộ so với chính bạn trước đây sẽ hiện ở đây.', 'After a few sessions, progress against your own past appears here.')}</p>}</section>
      <section><h2>{t('Vì sao chọn trọng tâm này', 'Why this focus')}</h2><ul className="mt-2 space-y-1.5">{focus.map((f) => <li key={f.id} className="flex flex-wrap items-center gap-2"><span>{tl(f.reason)}</span>{skillStatus(d.skills[f.id], now) === 'refresh' && <Chip tone="gold">{t('Cần ôn', 'Refresh')}</Chip>}</li>)}</ul></section>
    </div>
  </Page>
}

/* ---------- 04 Today ---------- */
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`
export function Today() {
  const { t, tl, profile: p } = useApp(), ses = useSession(), nav = useNavigate(), today = dayKey(Date.now())
  const q = new URLSearchParams(location.hash.split('?')[1]).get('size') as PlanSize | null, active = ses.date === today
  const [size, setSize] = useState<PlanSize>(active ? ses.size : q ?? 'rec'), [taskTime, setTaskTime] = useState(0), [sum, setSum] = useState(false)
  useEffect(() => { void todaysPlan(size) }, [size, p?.minutes, p?.busyUntil, p?.level])
  const plan = useLiveQuery(() => db.plans.get(`${today}-${size}`), [size, today])
  const cur = active && plan ? plan.tasks[ses.index] : undefined
  useEffect(() => { if (!active || !ses.running) return; const id = setInterval(() => { ses.tick(); setTaskTime((x) => x + 1) }, 1000); return () => clearInterval(id) }, [active, ses.running]) // eslint-disable-line
  useEffect(() => setTaskTime(0), [ses.index])
  usePracticeClock(cur?.kind ?? 'session', !!cur && ses.running && cur.kind !== 'break' && cur.target.type !== 'lesson' && cur.target.type !== 'song')
  const done = useLiveQuery(async () => (cur?.target.type === 'lesson' ? (await db.lessons.get(cur.target.id)) : undefined), [cur])
  if (!plan || !p) return <Loading />
  const finish = async () => { const n = plan.tasks.filter((x) => x.done && x.kind !== 'break').length; await db.sessions.add({ at: Date.now(), day: today, planned: plan.minutes, seconds: ses.elapsed, size, done: n, total: plan.tasks.filter((x) => x.kind !== 'break').length, note: '' }); ses.set({ running: false }); setSum(true) }
  const next = async (complete: boolean) => { if (!cur) return; if (complete) await markTask(size, cur.id); if (ses.index + 1 >= plan.tasks.length) { if (complete) plan.tasks[ses.index]!.done = true; await finish() } else ses.set({ index: ses.index + 1 }) }
  if (sum) return <Summary onClose={() => { ses.clear(); setSum(false); nav('/') }} seconds={ses.elapsed} />
  if (!active) return <Page title={t('Kế hoạch hôm nay', 'Today’s plan')} sub={tl(plan.note)} actions={<button className="btn-text" onClick={() => void todaysPlan(size, true)}><RefreshCw size={16} />{t('Lập lại', 'Rebuild')}</button>}>
    <div className="flex flex-wrap items-center gap-3"><Segmented label={t('Độ dài', 'Length')} value={size} onChange={setSize} options={[['min', t('Tối thiểu', 'Minimum')], ['rec', t('Đề xuất', 'Recommended')], ['max', t('Chuyên sâu', 'Intensive')]]} /><span className="text-lg font-semibold">{plan.minutes} {t('phút', 'min')}</span></div>
    <ol className="list mt-5">{plan.tasks.map((x) => <li key={x.id} className="flex gap-4 py-3.5"><span className="w-14 shrink-0 pt-0.5 text-right tabular-nums text-mute">{x.minutes} {t('ph', 'min')}</span><div className="min-w-0 flex-1"><p className={x.done ? 'text-mute line-through' : ''}><span className="text-sm text-mute">{tl(TASK_LABEL[x.kind])}</span><br /><span className="font-medium">{tl(x.title)}</span></p><p className="text-sm text-mute">{tl(x.reason)}</p></div>{x.done && <Check className="shrink-0 text-accent" aria-label={t('Xong', 'Done')} />}</li>)}</ol>
    <div className="mt-6 flex flex-wrap items-center gap-4"><button className="btn-main px-6" onClick={() => { void engine.start(); ses.start(today, size); const k = plan.tasks.findIndex((x) => !x.done && x.kind !== 'break'); if (k > 0) ses.set({ index: k }) }}><Play size={18} fill="currentColor" />{t('Bắt đầu', 'Start')}</button><Toggle checked={!!p.busyUntil && p.busyUntil > Date.now()} onChange={(v) => void saveProfile({ busyUntil: v ? Date.now() + 7 * DAY : null }).then(() => todaysPlan(size, true))} label={t('Tuần bận hoặc mùa thi', 'Busy or exam week')} hint={t('Giảm còn khoảng 40% thời lượng, chỉ ôn bài cũ trong 7 ngày.', 'About 40% of the time, review only, for 7 days.')} /></div></Page>
  if (!cur) { ses.clear(); return <Loading /> }
  const left = cur.minutes * 60 - taskTime, nx = plan.tasks[ses.index + 1]
  return <Page wide>
    <header className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2"><div className="min-w-0 flex-1"><p className="text-sm text-mute">{tl(TASK_LABEL[cur.kind])} · {ses.index + 1}/{plan.tasks.length}</p><h1 className="text-2xl sm:text-2xl">{tl(cur.title)}</h1></div>
      <div className="flex items-center gap-2"><span className="min-w-16 text-right text-xl font-semibold tabular-nums" aria-label={t('Thời gian còn lại của phần này', 'Time left in this part')}>{left >= 0 ? clock(left) : `+${clock(-left)}`}</span><button className="btn-icon" onClick={() => ses.set({ running: !ses.running })} aria-label={ses.running ? t('Tạm dừng', 'Pause') : t('Tiếp tục', 'Resume')}>{ses.running ? <Pause size={18} /> : <Play size={18} />}</button></div></header>
    <div className="mb-5"><Bar value={ses.index} max={plan.tasks.length} label={t('Tiến độ buổi tập', 'Session progress')} /></div>
    {!ses.running && <Note>{t('Đang tạm dừng. Cứ nghỉ thoải mái, bấm tiếp tục khi sẵn sàng.', 'Paused. Take your time and resume when ready.')}</Note>}
    {left < 0 && cur.kind !== 'break' && <p className="mb-3 text-sm text-mute" role="status">{t('Đã hết thời gian dự kiến. Bạn có thể làm nốt hoặc sang phần sau.', 'Planned time is up. Finish this, or move on.')}</p>}
    <TaskBody key={cur.id} task={cur} onDone={() => void next(true)} lessonDone={!!done?.completedAt && done.updatedAt > Date.now() - DAY} />
    <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-4"><button className="btn-main" onClick={() => void next(true)}><Check size={17} />{nx ? t('Xong phần này', 'Done, next') : t('Kết thúc buổi tập', 'Finish session')}</button>{nx && <button className="btn-line" onClick={() => void next(false)}>{t('Bỏ qua', 'Skip')}</button>}<button className="btn-text" onClick={() => void finish()}>{t('Dừng buổi tập tại đây', 'End session here')}</button>{nx && <span className="text-sm text-mute">{t('Tiếp theo', 'Next')}: {tl(nx.title)}</span>}</div>
  </Page>
}
function TaskBody({ task, onDone, lessonDone }: { task: DailyTask; onDone: () => void; lessonDone: boolean }) {
  const { t, tl } = useApp(), g = task.target, [avg, setAvg] = useState<number | null>(null), [round, setRound] = useState(0)
  if (g.type === 'rest') return <div className="max-w-[60ch] text-lg"><p>{t('Đứng dậy, thả hai vai, xoay nhẹ cổ tay và nhìn ra xa 20 giây.', 'Stand up, drop your shoulders, roll your wrists and look into the distance for 20 seconds.')}</p><p className="mt-2 text-base text-mute">{t('Nếu thấy đau hoặc tê, hãy dừng tập hôm nay.', 'If anything hurts or feels numb, stop for today.')}</p></div>
  if (g.type === 'lesson') return <div><p>{tl(task.reason)}</p>{lessonDone && !g.review && <p className="mt-2 text-accent">{t('Bài học này đã hoàn thành.', 'This lesson is complete.')}</p>}<Link className="btn-main mt-4" to={`/lesson/${g.id}${g.review ? '?review=1' : ''}`}>{g.review ? t('Mở bài ôn', 'Open review') : t('Mở bài học', 'Open lesson')}<ArrowRight size={17} /></Link></div>
  if (g.type === 'song') return <div><p>{tl(task.reason)} {t('Chọn một đoạn khó, tập chậm, rồi chơi lại cả bài.', 'Pick a hard section, practise it slowly, then play the whole piece.')}</p><Link className="btn-main mt-4" to={`/songs/${g.id}`}>{t('Mở bài', 'Open piece')}<ArrowRight size={17} /></Link></div>
  if (g.type === 'journal') return <JournalForm onSaved={onDone} />
  if (avg !== null) return <div><p className="text-lg">{t('Trung bình', 'Average')}: <b>{avg}</b>/100</p><p className="mt-1 text-mute">{avg >= 85 ? t('Chắc rồi. Có thể sang phần sau.', 'Secure. Move on when ready.') : t('Nếu còn thời gian, làm thêm một lượt sẽ có ích.', 'If there is time, another round will help.')}</p><button className="btn-line mt-3" onClick={() => { setAvg(null); setRound(round + 1) }}>{t('Làm thêm một lượt', 'Another round')}</button></div>
  return <Drill key={round} spec={g.spec} seed={g.seed + round * 977} count={g.count} source={g.spec.gen.startsWith('ear') ? 'ear' : 'drill'} onFinish={setAvg} />
}
export function JournalForm({ onSaved }: { onSaved: () => void }) {
  const { t } = useApp(), [text, setText] = useState(''), [hard, setHard] = useState(''), [mood, setMood] = useState(3)
  const save = async () => { await db.journal.add({ at: Date.now(), day: dayKey(Date.now()), text: text.trim(), hard: hard.trim(), mood }); setText(''); setHard(''); onSaved() }
  return <form className="grid max-w-xl gap-4" onSubmit={(e) => { e.preventDefault(); void save() }}><label><span className="mb-1 block font-medium">{t('Hôm nay điều gì khó nhất?', 'What was hardest today?')}</span><input className="field" value={hard} onChange={(e) => setHard(e.target.value)} maxLength={200} /></label><label><span className="mb-1 block font-medium">{t('Ghi chú cho chính mình', 'A note to yourself')}</span><textarea className="field min-h-24" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} /></label><div><p className="mb-1.5 font-medium">{t('Cảm giác khi tập', 'How did it feel?')}</p><Segmented label={t('Cảm giác', 'Mood')} value={mood} onChange={setMood} options={[[1, t('Rất mệt', 'Draining')], [2, t('Hơi khó', 'Tough')], [3, t('Ổn', 'Fine')], [4, t('Vui', 'Good')], [5, t('Rất hứng', 'Great')]]} /></div><button className="btn-main justify-self-start" disabled={!text.trim() && !hard.trim()}>{t('Lưu', 'Save')}</button></form>
}
function Summary({ seconds, onClose }: { seconds: number; onClose: () => void }) {
  const { t, tl, en, profile: p } = useApp(), since = useMemo(() => Date.now() - Math.max(seconds + 60, 300) * 1000 * 1.5, [seconds])
  const d = useLiveQuery(async () => { const a = await db.attempts.where('at').above(since).toArray(), sk = await loadSkills(), nl = await nextLesson((await db.profile.get('me'))!); return { a, sk, nl } }, [since])
  if (!d || !p) return <Loading />
  const best = [...d.a].sort((x, y) => y.score - x.score)[0], low = [...d.a].sort((x, y) => x.score - y.score)[0], pr = priorities(d.sk, p.level, p.goals, Date.now() + DAY)[0], nl = d.nl ? findLesson(d.nl) : null
  return <Page title={t('Xong buổi tập', 'Session complete')} sub={`${fmtMin(seconds, en)}, ${d.a.length} ${t('bài tập đã chấm', 'scored exercises')}`}>
    {best ? <ul className="list"><li className="row justify-between gap-4"><span>{t('Tốt nhất', 'Strongest')}: {best.title}</span><b className="tabular-nums">{best.score}</b></li>{low && low.score < 80 && <li className="row justify-between gap-4"><span>{t('Nên luyện thêm', 'Worth another look')}: {low.title}</span><b className="tabular-nums">{low.score}</b></li>}</ul> : <p className="text-mute">{t('Buổi này không có bài chấm điểm.', 'Nothing was scored this time.')}</p>}
    <Section title={t('Ngày mai', 'Tomorrow')}><ul className="space-y-1.5">{pr && <li>{tl(pr.reason)}</li>}{nl && <li>{t('Bài học kế tiếp', 'Next lesson')}: {tl(nl.title)}</li>}</ul></Section>
    <button className="btn-main mt-8" onClick={onClose}>{t('Về trang chính', 'Home')}</button></Page>
}
