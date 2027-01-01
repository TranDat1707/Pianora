import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Download, Heart, Pause, Play, Search, Trash2, Upload } from 'lucide-react'
import { db, loadSkills, type Recording, type SongState, type UserSong } from '../db/db.ts'
import { recordAttempt, saveSettings, type AttemptResult } from '../db/learn.ts'
import { GENERATORS, techniqueCatalogue } from '../core/generators.ts'
import { COMPETENCIES, competency, type CompetencyId } from '../core/competency.ts'
import { drillFor, pieceGap } from '../core/adaptive.ts'
import type { GenSpec } from '../core/exercise.ts'
import { parseMidi, parseMusicXml, parseMxl, scoreToMidi, writeMidi } from '../core/importers.ts'
import { parseScore, type ScoreDef } from '../core/score.ts'
import { displayPc, identifyChord, pretty, scaleDef } from '../core/theory.ts'
import { LEVELS, SONGS } from '../content/index.ts'
import { toDef } from '../ui/lessonActivity.ts'
import { Drill, Deltas } from '../ui/Activity.tsx'
import { Practice, type PracticeResult } from '../ui/Practice.tsx'
import { Piano } from '../ui/Piano.tsx'
import { InputBar } from '../ui/InputBar.tsx'
import { Recorder } from '../ui/Recorder.tsx'
import { engine } from '../audio/engine.ts'
import { down } from '../audio/input.ts'
import { download, playEvents } from '../audio/recorder.ts'
import { fmtDate, useApp, useKeys, usePracticeClock } from '../ui/app.tsx'
import { Chip, Dialog, Empty, Loading, Note, Page, Section, Segmented } from '../ui/kit.tsx'

/* ---------- 09 Virtual piano, free play ---------- */
export function PianoPage() {
  const { t, settings } = useApp(); useKeys(); usePracticeClock('free')
  const notes = [...down].sort((a, b) => a - b), chord = identifyChord(notes)[0]
  return <Page wide title={t('Chơi tự do', 'Free play')} sub={t('Chuột, cảm ứng nhiều ngón, phím máy tính, đàn MIDI hoặc micro. Giữ Shift trái để đạp pedal.', 'Mouse, multi-touch, computer keys, MIDI or microphone. Hold left Shift for the pedal.')} actions={<Recorder name={t('Chơi tự do', 'Free play')} />}>
    <div className="mb-4 flex min-h-16 items-end justify-between gap-4" aria-live="polite"><p className="text-3xl font-semibold">{chord ? pretty(chord.symbol) : notes.length ? notes.map((m) => `${displayPc(chordName(m), settings.naming)}${Math.floor(m / 12) - 1}`).join(' ') : <span className="text-base font-normal text-mute">{t('Nhấn vài phím để xem tên nốt và hợp âm.', 'Press keys to see notes and chords.')}</span>}</p>{chord && chord.inversion > 0 && <p className="text-mute">{t('Thể đảo', 'Inversion')} {chord.inversion}</p>}</div>
    <Piano height={220} />
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><InputBar /><div className="flex flex-wrap items-center gap-3"><Segmented label={t('Nhãn phím', 'Key labels')} value={settings.labels} onChange={(labels) => void saveSettings({ labels })} options={[['all', t('Mọi phím', 'All')], ['c', t('Chỉ Đô', 'C only')], ['none', t('Ẩn', 'None')]]} /><Segmented label={t('Tên nốt', 'Names')} value={settings.naming} onChange={(naming) => void saveSettings({ naming })} options={[['intl', 'C D E'], ['vi', 'Đô Rê Mi']]} /><label className="flex items-center gap-2 text-sm">{t('Âm lượng', 'Volume')}<input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => void saveSettings({ volume: +e.target.value })} /></label></div></div>
  </Page>
}
const chordName = (m: number) => { const n = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][m % 12]!; return { letter: n[0] as 'C', alter: n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0 } }

/* ---------- 10 Guided practice room ---------- */
const CAT: { id: string; vi: string; en: string; gens: string[] }[] = [
  { id: 'scale', vi: 'Âm giai', en: 'Scales', gens: ['scalePlay'] }, { id: 'arp', vi: 'Hợp âm rải', en: 'Arpeggios', gens: ['arpeggioPlay'] }, { id: 'inv', vi: 'Thể đảo', en: 'Inversions', gens: ['inversionPlay'] }, { id: 'five', vi: 'Mẫu năm ngón', en: 'Five fingers', gens: ['fingerPattern'] }, { id: 'co', vi: 'Phối hợp tay', en: 'Coordination', gens: ['coordination'] },
]
const HAND = { R: ['tay phải', 'right'], L: ['tay trái', 'left'], B: ['hai tay', 'both hands'] } as const
export function PracticePage() {
  const { t, tl, en, settings, profile: p } = useApp(), q = new URLSearchParams(location.hash.split('?')[1]), comp0 = q.get('comp') as CompetencyId | null, nav = useNavigate()
  const skills = useLiveQuery(loadSkills), level = p!.level, [run, setRun] = useState<{ spec: GenSpec; n: number; label: string } | null>(null), [avg, setAvg] = useState<number | null>(null), [seed, setSeed] = useState(() => Date.now() % 1e6), [cat, setCat] = useState('scale'), [hand, setHand] = useState<'R' | 'L' | 'B'>('R'), [near, setNear] = useState(true)
  const all = useMemo(techniqueCatalogue, []), bySkill = useMemo(() => COMPETENCIES.map((c) => ({ c, spec: drillFor(c.id, level) })).filter((x) => x.spec), [level])
  usePracticeClock('technique', !!run)
  const gens = CAT.find((c) => c.id === cat)!.gens, list = all.filter((s) => gens.includes(s.gen) && (cat === 'co' || s.params!.hand === hand) && (!near || Math.abs((s.params!.level ?? 0) - Math.max(2, level)) <= 1))
  const name = (s: GenSpec) => { const a = s.params!, k = pretty(String(a.key)), o = a.octaves ? `, ${a.octaves} ${t('quãng tám', a.octaves > 1 ? 'octaves' : 'octave')}` : ''; if (s.gen === 'scalePlay') { const d = scaleDef(a.scale!); return `${k} ${en ? d.en : d.vi.toLowerCase()}${o}` } if (s.gen === 'arpeggioPlay') return `${k}${a.chord ?? ''}${o}`; if (s.gen === 'inversionPlay') return k; return `${k}, ${t('mẫu', 'pattern')} ${a.pattern}` }
  if (run) return <Page wide title={run.label} back={['/practice', t('Phòng luyện', 'Practice room')]} actions={<button className="btn-line" onClick={() => { setRun(null); setAvg(null) }}>{t('Chọn bài khác', 'Choose another')}</button>}>
    {avg === null ? <Drill key={seed} spec={run.spec} seed={seed} count={run.n} source="drill" onFinish={setAvg} /> : <div><p className="text-2xl font-semibold">{avg}/100</p><p className="mt-1 text-mute">{avg >= 85 ? t('Chắc rồi. Thử bài khó hơn hoặc nhanh hơn.', 'Secure. Try something harder or faster.') : avg >= 65 ? t('Đang tiến bộ. Một lượt chậm hơn sẽ giúp chắc tay.', 'Getting there. A slower round will help.') : t('Chậm lại và dùng chế độ Hướng dẫn trước.', 'Slow down and start with Guided mode.')}</p><div className="mt-4 flex gap-2"><button className="btn-main" onClick={() => { setSeed(seed + 1009); setAvg(null) }}>{t('Thêm một lượt', 'Another round')}</button></div></div>}</Page>
  const weak = skills && bySkill.filter((x) => skills[x.c.id].attempts > 0).sort((a, b) => skills[a.c.id].ability - skills[b.c.id].ability)[0]
  const start = (spec: GenSpec, n: number, label: string) => { void engine.start(); setAvg(null); setRun({ spec, n, label }) }
  return <Page title={t('Phòng luyện', 'Practice room')} sub={t('Chọn kỹ năng để máy soạn bài vừa sức, hoặc chọn đúng bài kỹ thuật bạn muốn. Bài nào cũng có các chế độ Hướng dẫn, Chờ nốt, Giữ nhịp, Tăng tốc dần và Biểu diễn.', 'Pick a skill and get fitting exercises, or choose an exact drill. Each has Guided, Wait, In time, Tempo builder and Performance modes.')}>
    {weak && <Note><div className="flex flex-wrap items-center justify-between gap-3"><span>{t('Điểm yếu nhất hiện tại', 'Weakest skill now')}: <b className="font-semibold">{en ? weak.c.en : weak.c.vi}</b></span><button className="btn-main" onClick={() => start(weak.spec!, 5, en ? weak.c.en : weak.c.vi)}>{t('Luyện điểm yếu', 'Work on it')}</button></div></Note>}
    <Section title={t('Theo kỹ năng', 'By skill')}><div className="flex flex-wrap gap-2">{bySkill.map(({ c, spec }) => <button key={c.id} className={`btn-line ${comp0 === c.id ? 'border-accent text-accent' : ''}`} onClick={() => start(spec!, ['scalePlay', 'arpeggioPlay', 'sightReading', 'coordination', 'fingerPattern'].includes(spec!.gen) ? 2 : 5, en ? c.en : c.vi)}>{en ? c.en : c.vi}</button>)}</div></Section>
    <Section title={t('Thư viện kỹ thuật', 'Technique library')} aside={`${all.length} ${t('bài', 'drills')}`}><div className="flex flex-wrap items-center gap-3"><Segmented label={t('Loại', 'Type')} value={cat} onChange={setCat} options={CAT.map((c) => [c.id, en ? c.en : c.vi])} />{cat !== 'co' && <Segmented label={t('Tay', 'Hand')} value={hand} onChange={setHand} options={[['R', t('Phải', 'Right')], ['L', t('Trái', 'Left')], ['B', t('Hai tay', 'Both')]]} />}<label className="flex items-center gap-2"><input type="checkbox" checked={near} onChange={(e) => setNear(e.target.checked)} />{t('Chỉ bài gần trình độ của tôi', 'Only near my level')}</label></div>
      {list.length ? <ul className="list mt-4 max-h-[28rem] overflow-y-auto">{list.map((s, i) => <li key={i}><button className="row w-full justify-between text-left" onClick={() => start(s, 1, `${tl(GENERATORS[s.gen]!.title)}: ${name(s)}`)}><span>{name(s)}{s.params!.hand && <span className="text-mute"> ({HAND[s.params!.hand as 'R'][en ? 1 : 0]})</span>}</span><span className="text-sm text-mute">Level {s.params!.level}</span></button></li>)}</ul> : <p className="mt-4 text-mute">{t('Không có bài nào quanh trình độ này. Bỏ chọn bộ lọc để xem tất cả.', 'Nothing near this level. Turn off the filter to see all.')}</p>}</Section>
    <p className="mt-6 text-sm text-mute">{t('Phạm vi đàn của bạn', 'Your keyboard range')}: {settings.hi - settings.lo + 1} {t('phím', 'keys')}. <button className="text-accent underline" onClick={() => nav('/settings')}>{t('Đổi', 'Change')}</button></p></Page>
}

/* ---------- 14 Songs ---------- */
const STATUS: Record<SongState['status'], [string, string]> = { none: ['Chưa bắt đầu', 'Not started'], learning: ['Đang tập', 'Learning'], mastered: ['Đã vững', 'Mastered'], wish: ['Muốn chơi', 'Wish list'] }
export const putState = async (songId: string, p: Partial<SongState>) => { const o = await db.songState.get(songId); await db.songState.put({ status: 'none', favorite: false, bestTempo: 0, best: 0, ...o, ...p, songId, updatedAt: Date.now() }) }
export function Songs() {
  const { t, en, profile: p } = useApp(), nav = useNavigate(), [q, setQ] = useState(''), [f, setF] = useState<'all' | 'fit' | 'fav' | 'mine' | SongState['status']>('all'), [msg, setMsg] = useState<string | null>(null), [wish, setWish] = useState(false), file = useRef<HTMLInputElement>(null)
  const d = useLiveQuery(async () => ({ st: new Map((await db.songState.toArray()).map((s) => [s.songId, s])), mine: await db.songs.orderBy('at').reverse().toArray() }))
  if (!d || !p) return <Loading />
  const rows = [...SONGS.map((s) => ({ id: s.id, title: s.title, composer: s.composer, genre: s.genre, lv: s.difficulty as number | null, mine: false, pdf: false })), ...d.mine.map((s) => ({ id: s.id, title: s.title, composer: s.composer, genre: s.source, lv: null, mine: true, pdf: !s.def }))]
    .filter((r) => `${r.title} ${r.composer} ${r.genre}`.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').includes(q.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '')))
    .filter((r) => { const s = d.st.get(r.id); return f === 'all' || (f === 'fit' ? r.lv !== null && Math.abs(r.lv - p.level) <= 1 : f === 'fav' ? s?.favorite : f === 'mine' ? r.mine : (s?.status ?? 'none') === f) }).sort((a, b) => (a.lv ?? 99) - (b.lv ?? 99))
  const load = async (fl: File) => {
    setMsg(null); const id = `u-${Date.now().toString(36)}`, title = fl.name.replace(/\.[^.]+$/, ''), ext = fl.name.split('.').pop()!.toLowerCase()
    try {
      if (fl.size > 60e6) throw new Error(t('Tệp lớn hơn 60 MB.', 'File is over 60 MB.'))
      let row: UserSong
      if (ext === 'pdf') row = { id, at: Date.now(), def: null, pdf: fl, title, composer: '', source: 'PDF', warnings: [] }
      else if (fl.type.startsWith('audio/') && !['mid', 'midi'].includes(ext)) { await db.recordings.add({ at: Date.now(), name: title, kind: 'audio', blob: fl, seconds: 0 }); nav('/recordings'); return }
      else { const r = ext === 'mid' || ext === 'midi' ? parseMidi(new Uint8Array(await fl.arrayBuffer()), id, title) : ext === 'mxl' ? parseMxl(new Uint8Array(await fl.arrayBuffer()), id, title) : ext === 'xml' || ext === 'musicxml' ? parseMusicXml(await fl.text(), id, title) : null; if (!r) throw new Error(t('Chỉ nhận MIDI, MusicXML, MXL, PDF hoặc tệp âm thanh.', 'Only MIDI, MusicXML, MXL, PDF or audio files.')); parseScore(r.def); row = { id, at: Date.now(), def: r.def, title: r.def.title || title, composer: '', source: ext.startsWith('mi') ? 'MIDI' : 'MusicXML', warnings: r.warnings } }
      await db.songs.put(row); nav(`/songs/${id}`)
    } catch (e) { setMsg(`${t('Không đọc được tệp', 'Could not read the file')} “${fl.name}”. ${(e as Error).message}`) }
  }
  return <Page title={t('Bài hát', 'Songs')} sub={t('Bài có sẵn là nhạc thuộc phạm vi công cộng hoặc sáng tác gốc cho Pianora. Nhập tệp của bạn để tập bản nhạc khác.', 'Built-in pieces are public domain or original to Pianora. Import your own files for anything else.')} actions={<><button className="btn-main" onClick={() => file.current!.click()}><Upload size={17} />{t('Nhập tệp', 'Import')}</button><button className="btn-line" onClick={() => setWish(true)}>{t('Thêm bài muốn chơi', 'Add a dream song')}</button></>}>
    <input ref={file} type="file" hidden accept=".mid,.midi,.xml,.musicxml,.mxl,.pdf,audio/*" onChange={(e) => { const x = e.target.files?.[0]; if (x) void load(x); e.target.value = '' }} />
    {msg && <div className="mb-4"><Note tone="bad">{msg}</Note></div>}
    <div className="flex flex-wrap items-center gap-3"><label className="relative min-w-56 flex-1"><Search size={17} className="absolute left-3 top-3.5 text-mute" /><input className="field pl-10" type="search" aria-label={t('Tìm bài', 'Search')} placeholder={t('Tên bài, tác giả, thể loại', 'Title, composer, genre')} value={q} onChange={(e) => setQ(e.target.value)} /></label><select className="field w-auto" aria-label={t('Lọc', 'Filter')} value={f} onChange={(e) => setF(e.target.value as 'all')}><option value="all">{t('Tất cả', 'All')}</option><option value="fit">{t('Vừa sức', 'Fits my level')}</option><option value="fav">{t('Yêu thích', 'Favorites')}</option><option value="mine">{t('Tôi đã nhập', 'Imported')}</option>{(Object.keys(STATUS) as SongState['status'][]).map((s) => <option key={s} value={s}>{t(...STATUS[s])}</option>)}</select></div>
    {rows.length ? <ul className="list mt-5">{rows.map((r) => { const s = d.st.get(r.id); return <li key={r.id} className="flex items-center"><Link to={`/songs/${r.id}`} className="row min-w-0 flex-1 justify-between gap-4"><span className="min-w-0"><span className="block font-medium">{r.title}</span><span className="text-sm text-mute">{[r.composer, r.genre].filter(Boolean).join(', ')}</span></span><span className="shrink-0 text-right text-sm text-mute">{r.lv !== null && `Level ${r.lv}`}<br />{s && s.status !== 'none' && t(...STATUS[s.status])}{s?.best ? ` · ${s.best}` : ''}</span></Link><button className="ml-2 grid size-11 place-items-center" aria-pressed={!!s?.favorite} aria-label={`${t('Yêu thích', 'Favorite')}: ${r.title}`} onClick={() => void putState(r.id, { favorite: !s?.favorite })}><Heart size={18} className={s?.favorite ? 'fill-gold text-gold' : 'text-mute'} /></button></li> })}</ul> : <div className="mt-5"><Empty title={t('Không có bài phù hợp.', 'No matching piece.')}>{t('Thử bỏ bộ lọc, hoặc nhập tệp MIDI hay MusicXML của bạn.', 'Clear the filter, or import a MIDI or MusicXML file.')}</Empty></div>}
    <Dialog open={wish} onClose={() => setWish(false)} title={t('Bài bạn mơ được chơi', 'A song you dream of playing')}><WishForm onDone={(id) => { setWish(false); nav(`/songs/${id}`) }} en={en} /></Dialog></Page>
}
function WishForm({ onDone }: { onDone: (id: string) => void; en: boolean }) {
  const { t } = useApp(), [title, setT] = useState(''), [by, setBy] = useState(''), [lv, setLv] = useState(4)
  return <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); const id = `u-${Date.now().toString(36)}`; void db.songs.put({ id, at: Date.now(), def: null, title: title.trim(), composer: by.trim(), source: `wish:${lv}`, warnings: [] }).then(() => putState(id, { status: 'wish' })).then(() => onDone(id)) }}><label>{t('Tên bài', 'Title')}<input className="field mt-1" required value={title} onChange={(e) => setT(e.target.value)} /></label><label>{t('Nghệ sĩ hoặc tác giả', 'Artist or composer')}<input className="field mt-1" value={by} onChange={(e) => setBy(e.target.value)} /></label><label>{t('Độ khó bạn ước lượng', 'Your difficulty estimate')}: Level {lv}<input type="range" min={1} max={10} value={lv} onChange={(e) => setLv(+e.target.value)} className="mt-1 w-full" /></label><p className="text-sm text-mute">{t('Ứng dụng không biết bài này khó thế nào, nên dựa vào mức bạn chọn để chỉ ra kỹ năng còn thiếu.', 'The app does not know how hard this piece is; it uses your estimate to show missing skills.')}</p><button className="btn-main">{t('Lưu', 'Save')}</button></form>
}

/* ---------- 15 Song room ---------- */
function Gap({ need }: { need: Partial<Record<CompetencyId, number>> }) {
  const { t, en } = useApp(), skills = useLiveQuery(loadSkills); if (!skills) return null
  const g = pieceGap(need, skills), miss = g.filter((x) => x.gap > 0)
  return miss.length ? <ul className="list">{miss.slice(0, 6).map((x) => <li key={x.id} className="row justify-between gap-3"><span>{en ? competency(x.id).en : competency(x.id).vi}<span className="block text-sm text-mute">{t('Hiện', 'Now')} {x.have}, {t('cần khoảng', 'needs about')} {x.need}</span></span><Link className="btn-text" to={x.id === 'ear' ? '/ear' : `/practice?comp=${x.id}`}>{t('Luyện', 'Practise')}<ArrowRight size={16} /></Link></li>)}</ul> : <p className="text-accent">{t('Kỹ năng hiện tại đã đủ cho bài này.', 'Your current skills are enough for this piece.')}</p>
}
function Pdf({ blob, title }: { blob: Blob; title: string }) {
  const { t } = useApp(), [u, setU] = useState(''); useEffect(() => { const x = URL.createObjectURL(blob); setU(x); return () => URL.revokeObjectURL(x) }, [blob])
  return <><Note>{t('PDF chỉ để xem. Ứng dụng không chuyển PDF thành nốt chơi được. Muốn chấm điểm, hãy nhập MusicXML hoặc MIDI của cùng bài.', 'PDFs are for viewing only. The app does not turn them into playable notes. For scoring, import MusicXML or MIDI.')}</Note>{u && <><a className="btn-line my-4" href={u} target="_blank" rel="noreferrer">{t('Mở PDF ở thẻ mới', 'Open PDF in a new tab')}</a><iframe title={title} src={u} className="h-[75dvh] w-full rounded-lg border border-line bg-panel" /></>}</>
}
export function SongPage() {
  const id = useParams().id ?? '', { t, profile: p } = useApp(), nav = useNavigate(), song = SONGS.find((s) => s.id === id), [res, setRes] = useState<AttemptResult | null>(null), [tempo, setTempo] = useState<number | null>(null)
  const d = useLiveQuery(async () => ({ mine: await db.songs.get(id), st: await db.songState.get(id), hist: await db.attempts.where('refId').equals(id).reverse().limit(5).toArray(), rec: await db.recordings.where('songId').equals(id).toArray() }), [id])
  const def = useMemo<ScoreDef | null>(() => (song ? toDef(song.id, song.title, song.score) : d?.mine?.def ?? null), [song, d?.mine])
  usePracticeClock('repertoire')
  const onResult = async (r: PracticeResult) => {
    const diff = song ? song.difficulty * 10 + 5 : p!.level * 10 + 5, comps = [...new Set<CompetencyId>([...(song ? (Object.keys(song.need) as CompetencyId[]) : ['reading', 'timing'] as CompetencyId[]).filter((c) => c !== 'repertoire' && c !== 'expression' && (c !== 'coordination' || r.hands === 'B')), ...(r.mode === 'perform' && r.full ? ['repertoire' as const] : []), ...(r.mode === 'memory' ? ['memory' as const] : [])])]
    setRes(await recordAttempt({ source: 'song', refId: id, title: def!.title, comps, difficulty: diff, score: r.report.overall, assist: r.assist, report: r.report, mode: r.mode, def: def!, ...(r.tempo ? { tempo: r.tempo } : {}) }))
    const target = def!.tempo ?? 80, o = d?.st, s = r.report.overall, mastered = r.mode === 'perform' && r.full && s >= 85 && r.tempo >= target * 0.95
    await putState(id, { status: o?.status === 'mastered' || mastered ? 'mastered' : 'learning', ...(r.full ? { best: Math.max(o?.best ?? 0, s) } : {}), ...(r.full && s >= 80 && r.tempo ? { bestTempo: Math.max(o?.bestTempo ?? 0, r.tempo) } : {}) })
  }
  if (!d) return <Loading />
  if (!song && !d.mine) return <Page title={t('Không tìm thấy bài', 'Piece not found')} back={['/songs', t('Bài hát', 'Songs')]}><Empty title={t('Bài này đã bị xóa hoặc chưa có trên máy.', 'It was deleted or is not on this device.')} /></Page>
  const title = song?.title ?? d.mine!.title, wish = d.mine?.source.startsWith('wish:') ? +d.mine.source.slice(5) : null, st = d.st?.status ?? 'none'
  return <Page wide title={title} sub={[song?.composer ?? d.mine?.composer, song && `Level ${song.difficulty}`, song?.genre].filter(Boolean).join(', ')} back={['/songs', t('Bài hát', 'Songs')]} actions={<><button className="btn-icon" aria-pressed={!!d.st?.favorite} aria-label={t('Yêu thích', 'Favorite')} onClick={() => void putState(id, { favorite: !d.st?.favorite })}><Heart size={18} className={d.st?.favorite ? 'fill-gold text-gold' : ''} /></button><select className="field w-auto" aria-label={t('Trạng thái', 'Status')} value={st} onChange={(e) => void putState(id, { status: e.target.value as SongState['status'] })}>{(Object.keys(STATUS) as SongState['status'][]).map((s) => <option key={s} value={s}>{t(...STATUS[s])}</option>)}</select></>}>
    {d.mine?.warnings.length ? <div className="mb-4"><Note>{d.mine.warnings.map((w) => <p key={w}>{w}</p>)}</Note></div> : null}
    {song && <details className="mb-4"><summary className="min-h-11 cursor-pointer py-2 text-accent">{t('Cách tập bài này', 'How to practise this piece')}</summary><div className="grid gap-6 py-2 md:grid-cols-2"><div><p>{song.why}</p><ol className="mt-3 list-decimal space-y-1 pl-5">{song.strategy.map((s) => <li key={s}>{s}</li>)}</ol><p className="mt-3"><b className="font-medium">{t('Chỗ khó nhất', 'Hardest spot')}:</b> {song.hard}</p></div><div><h3 className="mb-1">{t('So với kỹ năng của bạn', 'Against your skills')}</h3><Gap need={song.need} /><p className="mt-3 text-sm text-mute">{song.source} {song.license}</p></div></div></details>}
    {song && <div className="mb-4 flex flex-wrap items-center gap-2 text-sm"><span className="text-mute">{t('Bậc tốc độ', 'Tempo steps')}:</span>{song.tempos.map((x) => <button key={x} className={`btn-line min-h-9 px-3 text-sm ${tempo === x ? 'border-accent text-accent' : ''}`} onClick={() => setTempo(x)}>{x} BPM{(d.st?.bestTempo ?? 0) >= x && ' ✓'}</button>)}</div>}
    {def ? <Practice def={def} {...(song ? { sections: song.sections } : {})} {...(tempo ? { initialTempo: tempo } : song ? { initialTempo: song.tempos[0]! } : {})} initial={st === 'mastered' ? 'perform' : 'guided'} onResult={(r) => void onResult(r)} /> : d.mine?.pdf ? <Pdf blob={d.mine.pdf} title={title} /> : wish ? <><p className="max-w-[62ch]">{t('Con đường đến bài này, dựa trên mức độ khó bạn ước lượng:', 'Your path to this piece, based on your difficulty estimate:')} <b>Level {wish}</b>.</p><Section title={t('Kỹ năng còn thiếu', 'Missing skills')}><Gap need={LEVELS[wish]!.competencies} /></Section><p className="mt-5 max-w-[62ch] text-mute">{t('Khi có tệp MIDI hoặc MusicXML hợp pháp của bài, hãy nhập ở trang Bài hát để tập và chấm điểm.', 'When you have a legal MIDI or MusicXML file, import it on the Songs page to practise and get scores.')}</p></> : null}
    {res && <div className="mt-3"><Deltas r={res} /></div>}
    <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">{def && <Recorder name={title} songId={id} />}{def && <button className="btn-line" onClick={() => download(scoreToMidi(parseScore(def)) as BlobPart, `${title}.mid`, 'audio/midi')}><Download size={16} />MIDI</button>}{d.mine && <button className="btn-text text-bad" onClick={() => { if (confirm(t(`Xóa “${title}” khỏi máy này?`, `Delete “${title}” from this device?`))) void Promise.all([db.songs.delete(id), db.songState.delete(id)]).then(() => nav('/songs')) }}><Trash2 size={16} />{t('Xóa bài', 'Delete')}</button>}</div>
    {d.hist.length > 0 && <Section title={t('Các lần gần đây', 'Recent attempts')}><ul className="list">{d.hist.map((a) => <li key={a.id}><Link className="row justify-between" to={`/report/${a.id}`}><span>{fmtDate(a.at, false)}{a.tempo ? `, ${a.tempo} BPM` : ''}</span><b className="tabular-nums">{a.score}</b></Link></li>)}</ul></Section>}
    {d.rec.length > 0 && <Section title={t('Bản ghi của bài này', 'Recordings')}><RecList rows={d.rec} /></Section>}
  </Page>
}

/* ---------- 16 Repertoire ---------- */
export function Repertoire() {
  const { t, en } = useApp(), d = useLiveQuery(async () => ({ st: await db.songState.toArray(), mine: await db.songs.toArray() })); if (!d) return <Loading />
  const title = (id: string) => SONGS.find((s) => s.id === id)?.title ?? d.mine.find((s) => s.id === id)?.title, now = Date.now()
  const groups: [SongState['status'], string, string][] = [['learning', 'Đang tập', 'Learning'], ['mastered', 'Đã vững', 'Mastered'], ['wish', 'Muốn chơi', 'Wish list']], any = d.st.some((s) => s.status !== 'none' && title(s.songId))
  return <Page title={t('Tiết mục của tôi', 'My repertoire')} sub={t('Bài vững cần chơi lại khoảng ba tuần một lần để không quên.', 'Play finished pieces again about every three weeks to keep them.')}>{!any ? <Empty title={t('Chưa có bài nào.', 'Nothing here yet.')}><Link className="text-accent underline" to="/songs">{t('Chọn một bài để bắt đầu tập', 'Pick a piece to start')}</Link></Empty> : groups.map(([k, vi, e]) => { const r = d.st.filter((s) => s.status === k && title(s.songId)).sort((a, b) => b.updatedAt - a.updatedAt); return r.length ? <Section key={k} title={en ? e : vi}><ul className="list">{r.map((s) => <li key={s.songId}><Link className="row justify-between gap-4" to={`/songs/${s.songId}`}><span><span className="block font-medium">{title(s.songId)}</span><span className="text-sm text-mute">{t('Chơi gần nhất', 'Last played')} {fmtDate(s.updatedAt, en)}{s.bestTempo ? `, ${s.bestTempo} BPM` : ''}</span></span><span className="flex items-center gap-3">{k === 'mastered' && now - s.updatedAt > 21 * 86400000 && <Chip tone="gold">{t('Nên chơi lại', 'Play again')}</Chip>}{s.best > 0 && <b className="tabular-nums">{s.best}</b>}</span></Link></li>)}</ul></Section> : null })}</Page>
}

/* ---------- 21 Recordings ---------- */
function RecItem({ r, pick, picked }: { r: Recording; pick?: (() => void) | undefined; picked?: boolean }) {
  const { t, en } = useApp(), [u, setU] = useState<string | null>(null), [on, setOn] = useState(false), [edit, setEdit] = useState<string | null>(null), tm = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { if (!r.blob) return; const x = URL.createObjectURL(r.blob); setU(x); return () => URL.revokeObjectURL(x) }, [r.blob]); useEffect(() => () => clearTimeout(tm.current), [])
  return <li className="py-3"><div className="flex flex-wrap items-center gap-3">{pick && <input type="checkbox" checked={!!picked} onChange={pick} aria-label={`${t('Chọn để so sánh', 'Select to compare')}: ${r.name}`} />}<div className="min-w-0 flex-1">{edit === null ? <button className="text-left font-medium hover:underline" title={t('Đổi tên', 'Rename')} onClick={() => setEdit(r.name)}>{r.name}</button> : <form onSubmit={(e) => { e.preventDefault(); void db.recordings.update(r.id!, { name: edit.trim() || r.name }); setEdit(null) }}><input className="field" autoFocus value={edit} onChange={(e) => setEdit(e.target.value)} aria-label={t('Tên mới', 'New name')} /></form>}<p className="text-sm text-mute">{fmtDate(r.at, en, { dateStyle: 'medium', timeStyle: 'short' } as never)}{r.seconds ? `, ${r.seconds} ${t('giây', 's')}` : ''}, {r.kind === 'audio' ? t('âm thanh', 'audio') : t('nốt', 'notes')}</p></div>
    {u ? <audio controls src={u} className="h-10 max-w-full" /> : <button className="btn-line" onClick={() => { if (on) { engine.stopAll(); setOn(false); clearTimeout(tm.current) } else { setOn(true); void playEvents(r.events ?? []).then((s) => { tm.current = setTimeout(() => setOn(false), s * 1000) }) } }}>{on ? <Pause size={16} /> : <Play size={16} />}{on ? t('Dừng', 'Stop') : t('Nghe', 'Play')}</button>}
    {!!r.events?.length && <button className="btn-icon" aria-label={`${t('Tải MIDI', 'Download MIDI')}: ${r.name}`} title="MIDI" onClick={() => download(writeMidi(r.events!) as BlobPart, `${r.name}.mid`, 'audio/midi')}><Download size={16} /></button>}
    <button className="btn-icon" aria-label={`${t('Xóa', 'Delete')}: ${r.name}`} onClick={() => { if (confirm(t(`Xóa bản ghi “${r.name}”?`, `Delete “${r.name}”?`))) void db.recordings.delete(r.id!) }}><Trash2 size={16} /></button></div></li>
}
const RecList = ({ rows }: { rows: Recording[] }) => <ul className="list">{rows.map((r) => <RecItem key={r.id} r={r} />)}</ul>
export function Recordings() {
  const { t } = useApp(), rows = useLiveQuery(() => db.recordings.orderBy('at').reverse().toArray()), [sel, setSel] = useState<number[]>([]); if (!rows) return <Loading />
  const ab = sel.map((i) => rows.find((r) => r.id === i)).filter((r) => !!r)
  return <Page title={t('Bản ghi', 'Recordings')} sub={t('Lưu trên máy này, không tải lên đâu cả. Đánh dấu hai bản để nghe so sánh.', 'Stored on this device and never uploaded. Tick two to compare them.')} actions={<Link className="btn-line" to="/piano">{t('Ghi bản mới', 'New recording')}</Link>}>
    {ab.length === 2 && <Section title={t('So sánh A và B', 'Compare A and B')} className="mt-0 mb-8"><div className="grid gap-4 md:grid-cols-2">{ab.map((r, i) => <div key={r.id} className="border-t-2 border-accent pt-2"><p className="font-semibold">{i ? 'B' : 'A'}</p><ul><RecItem r={r} /></ul>{r.events && r.events.length > 1 && <p className="text-sm text-mute">{r.events.length} {t('nốt, lực trung bình', 'notes, average touch')} {Math.round(r.events.reduce((a, e) => a + e.vel, 0) / r.events.length)}</p>}</div>)}</div><p className="mt-3 max-w-[62ch] text-mute">{t('Nghe lần lượt: nhịp bản nào đều hơn? Chỗ nào bản mới bớt ngập ngừng? Giai điệu có nổi hơn phần đệm không?', 'Listen in turn: which beat is steadier? Where does the newer one hesitate less? Does the melody stand out more?')}</p></Section>}
    {rows.length ? <ul className="list">{rows.map((r) => <RecItem key={r.id} r={r} picked={sel.includes(r.id!)} pick={() => setSel((s) => (s.includes(r.id!) ? s.filter((x) => x !== r.id) : [...s, r.id!].slice(-2)))} />)}</ul> : <Empty title={t('Chưa có bản ghi nào.', 'No recordings yet.')}>{t('Mở Chơi tự do hoặc một bài hát rồi bấm Ghi lại.', 'Open Free play or a song and press Record.')}</Empty>}</Page>
}
