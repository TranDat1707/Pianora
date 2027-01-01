import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Search } from 'lucide-react'
import { db } from '../db/db.ts'
import { confusionDrill, confusionPairs } from '../db/learn.ts'
import { loadTerms, loadTheory } from '../content/index.ts'
import type { Topic } from '../content/schema.ts'
import type { GenSpec } from '../core/exercise.ts'
import { GENERATORS } from '../core/generators.ts'
import { CHORDS, INTERVALS, SCALES } from '../core/theory.ts'
import { engine } from '../audio/engine.ts'
import { Drill } from '../ui/Activity.tsx'
import { toDef } from '../ui/lessonActivity.ts'
import { useScorePlayer } from './learn.tsx'
import { TOOLS } from '../ui/theoryTools.tsx'
import { useApp, usePracticeClock } from '../ui/app.tsx'
import { Empty, ListenBtn, Loading, Md, Page, Section, Segmented } from '../ui/kit.tsx'

/* ---------- 12 Theory ---------- */
const plain = (s: string) => s.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
export function Theory() {
  const { t, tl, en, profile: p } = useApp(), [top, setTop] = useState<Topic[] | null>(null), [terms, setTerms] = useState<[string, string, string][]>([]), [q, setQ] = useState(''), init = new URLSearchParams(location.hash.split('?')[1]).get('tool'), [tool, setTool] = useState(init && TOOLS[init] ? init : 'scale'), [err, setErr] = useState(false)
  useEffect(() => { Promise.all([loadTheory(), loadTerms()]).then(([a, b]) => { setTop(a); setTerms(b) }, () => setErr(true)) }, [])
  if (err) return <Page title={t('Lý thuyết', 'Theory')}><Empty title={t('Chưa tải được nội dung. Hãy kiểm tra mạng rồi mở lại.', 'Could not load. Check your connection and reopen.')} /></Page>
  if (!top) return <Loading />
  const T = TOOLS[tool]![2], hits = q.trim() ? terms.filter((x) => plain(x.join(' ')).includes(plain(q.trim()))) : terms
  return <Page title={t('Lý thuyết', 'Theory')} sub={t('Mỗi chủ đề có phần nghe, bài luyện và một việc để thử ngay trên đàn.', 'Each topic has something to hear, a drill and something to try at the piano.')}>
    <ul className="list">{top.map((x) => <li key={x.id}><Link className="row justify-between" to={`/theory/${x.id}`}><span className="font-medium">{tl(x.title)}</span><span className={`text-sm ${x.level <= (p?.level ?? 0) ? 'text-accent' : 'text-mute'}`}>Level {x.level}</span></Link></li>)}</ul>
    <Section title={t('Công cụ nhạc lý', 'Theory tools')}><div className="mb-5"><Segmented label={t('Công cụ', 'Tool')} value={tool} onChange={setTool} options={Object.entries(TOOLS).filter(([k]) => k !== 'metronome').map(([k, v]) => [k, en ? v[1] : v[0]])} /></div><T key={tool} /></Section>
    <Section title={t('Từ điển', 'Dictionary')} aside={`${hits.length} ${t('mục', 'entries')}`}><label className="relative block max-w-md"><Search size={17} className="absolute left-3 top-3.5 text-mute" /><input className="field pl-10" type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Tìm thuật ngữ', 'Search terms')} placeholder={t('Ví dụ: legato, quãng', 'For example: legato')} /></label>{hits.length ? <dl className="list mt-4 max-h-[32rem] overflow-y-auto">{hits.map(([a, b, c]) => <div key={a + b} className="py-2.5"><dt className="font-medium">{a} <span className="font-normal text-mute">{b}</span></dt><dd className="text-mute">{c}</dd></div>)}</dl> : <p className="mt-4 text-mute">{t('Không có thuật ngữ này. Thử hỏi gia sư.', 'Not found. Try asking the tutor.')}</p>}</Section>
  </Page>
}
export function TopicPage() {
  const id = useParams().id, { t, tl, en } = useApp(), [x, setX] = useState<Topic | null | undefined>(undefined), [drill, setDrill] = useState(false), [avg, setAvg] = useState<number | null>(null), [seed] = useState(() => Date.now() % 1e6), play = useScorePlayer()
  usePracticeClock('theory')
  useEffect(() => { setDrill(false); setAvg(null); loadTheory().then((a) => setX(a.find((y) => y.id === id) ?? null), () => setX(null)) }, [id])
  if (x === undefined) return <Loading />
  if (!x) return <Page title={t('Không có chủ đề này', 'No such topic')} back={['/theory', t('Lý thuyết', 'Theory')]}><Empty title={t('Hãy chọn từ danh sách.', 'Choose one from the list.')} /></Page>
  const T = x.tool ? TOOLS[x.tool] : undefined
  return <Page title={tl(x.title)} back={['/theory', t('Lý thuyết', 'Theory')]}><Md text={x.body} /><div className="mt-4"><ListenBtn onClick={() => play(toDef(x.id, x.title.vi, x.hear))}>{t('Nghe ví dụ', 'Hear an example')}</ListenBtn></div><p className="mt-5 max-w-[62ch] border-l-4 border-gold pl-3"><b className="font-medium">{t('Thử ngay', 'Try it')}:</b> {x.tryIt}</p>
    {T && <Section title={en ? T[1] : T[0]}>{(() => { const C = T[2]; return <C /> })()}</Section>}
    {x.drill && <Section title={t('Luyện tập', 'Practice')}>{avg !== null ? <p className="text-lg">{t('Kết quả', 'Result')}: <b>{avg}/100</b> <button className="btn-text" onClick={() => { setAvg(null); setDrill(false) }}>{t('Làm lại', 'Again')}</button></p> : drill ? <Drill spec={x.drill as GenSpec} seed={seed} count={x.drill.n} source="theory" onFinish={setAvg} /> : <button className="btn-main" onClick={() => { void engine.start(); setDrill(true) }}>{x.drill.n} {t('câu luyện', 'practice items')}<ArrowRight size={17} /></button>}</Section>}</Page>
}

/* ---------- 13 Ear ---------- */
const EAR = ['earHighLow', 'earMatch', 'earRhythm', 'earMelody', 'earChord', 'earInterval', 'earScale', 'earInversion', 'earProgression']
const nameOf = (id: string, en: boolean) => { const a = INTERVALS.find((x) => x.id === id) ?? CHORDS.find((x) => x.id === id) ?? SCALES.find((x) => x.id === id); return a ? (en ? a.en : a.vi) : id }
export function EarPage() {
  const { t, tl, en, profile: p } = useApp(), [run, setRun] = useState<GenSpec | null>(null), [avg, setAvg] = useState<number | null>(null), [seed, setSeed] = useState(() => Date.now() % 1e6), [lv, setLv] = useState(Math.max(1, p!.level))
  usePracticeClock('ear', !!run)
  const d = useLiveQuery(async () => { const a = await db.attempts.filter((x) => !!x.gen?.startsWith('ear')).toArray(), m = new Map<string, number[]>(); for (const x of a) m.set(x.gen!, [...(m.get(x.gen!) ?? []), x.score]); return { m, conf: (await confusionPairs(60)).filter((c) => c.gen.startsWith('ear')).slice(0, 5) } })
  const stats = useMemo(() => new Map([...(d?.m ?? [])].map(([k, v]) => { const r = v.slice(-20); return [k, { n: v.length, acc: Math.round(r.reduce((a, b) => a + b, 0) / r.length) }] })), [d])
  if (!d) return <Loading />
  if (run) return <Page title={tl(GENERATORS[run.gen]!.title)} actions={<button className="btn-line" onClick={() => { setRun(null); setAvg(null) }}>{t('Chọn bài khác', 'Choose another')}</button>}>{avg === null ? <Drill key={seed} spec={run} seed={seed} count={run.gen === 'earRhythm' ? 3 : 8} source="ear" onFinish={setAvg} /> : <div><p className="text-2xl font-semibold">{avg}/100</p><p className="mt-1 text-mute">{avg >= 85 ? t('Tai bạn đã quen. Thử tăng mức.', 'Your ear knows these. Try the next level.') : t('Hát lại âm vừa nghe trước khi chọn sẽ giúp rất nhiều.', 'Singing what you hear before answering helps a lot.')}</p><button className="btn-main mt-4" onClick={() => { setSeed(seed + 1013); setAvg(null) }}>{t('Thêm một lượt', 'Another round')}</button></div>}</Page>
  return <Page title={t('Luyện tai', 'Ear training')} sub={t('Năm đến mười phút mỗi ngày. Nên đeo tai nghe.', 'Five to ten minutes a day. Headphones help.')}>
    <div className="mb-4 flex flex-wrap items-center gap-3"><span>{t('Mức', 'Level')}</span><Segmented label={t('Mức', 'Level')} value={lv} onChange={setLv} options={[1, 2, 3, 4, 5, 6].map((x) => [x, String(x)])} /></div>
    <ul className="list">{EAR.map((g) => { const s = stats.get(g), G = GENERATORS[g]!, ok = G.minLevel <= lv; return <li key={g} className="row justify-between gap-4"><span><span className="block font-medium">{tl(G.title)}</span><span className="text-sm text-mute">{!ok ? `${t('Từ mức', 'From level')} ${G.minLevel}` : s ? `${s.acc}% ${t('trong các câu gần đây', 'recently')}, ${s.n} ${t('câu', 'items')}` : t('Chưa luyện', 'Not tried yet')}</span></span><button className="btn-line" disabled={!ok} onClick={() => { void engine.start(); setAvg(null); setRun({ gen: g, params: { level: lv } }) }}>{t('Luyện', 'Practise')}</button></li> })}</ul>
    <Section title={t('Những cặp bạn hay nhầm', 'Pairs you mix up')}>{d.conf.length ? <ul className="list">{d.conf.map((c) => { const sp = confusionDrill(c, lv); return <li key={c.gen + c.a + c.b} className="row justify-between gap-4"><span>{nameOf(c.a, en)} {t('và', 'and')} {nameOf(c.b, en)}<span className="block text-sm text-mute">{c.n} {t('lần', 'times')}, {tl(GENERATORS[c.gen]!.title)}</span></span>{sp && <button className="btn-line" onClick={() => { void engine.start(); setAvg(null); setRun(sp) }}>{t('Luyện riêng cặp này', 'Practise this pair')}</button>}</li> })}</ul> : <p className="text-mute">{t('Khi bạn nhầm hai âm với nhau, chúng sẽ hiện ở đây để luyện riêng.', 'When you confuse two sounds, they appear here for targeted practice.')}</p>}</Section>
  </Page>
}
