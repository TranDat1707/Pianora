/** Validates content/*.yaml and writes JSON for the app. Fails the build on any musical or structural error. */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { parse } from 'yaml'
import { z } from 'zod'
import { checkDrill, checkLesson, checkScore, zLesson, zLevel, zPath, zSong, zTerm, zTopic, type Lesson } from '../src/content/schema.ts'
import { techniqueCatalogue } from '../src/core/generators.ts'
import { parseScore } from '../src/core/score.ts'

const errors: string[] = []
const load = <T extends z.ZodType>(file: string, schema: T): z.infer<T> => {
  const r = schema.safeParse(parse(readFileSync(`content/${file}`, 'utf8')))
  if (!r.success) { errors.push(...r.error.issues.map((i) => `${file} ${i.path.join('.')}: ${i.message}`)); return [] as never }
  return r.data
}
const levels = load('curriculum.yaml', z.array(zLevel)), songs = load('songs.yaml', z.array(zSong)), topics = load('theory.yaml', z.array(zTopic)), terms = load('terms.yaml', z.array(zTerm)), paths = load('paths.yaml', z.array(zPath))
const byModule: Record<string, Lesson[]> = {}
for (const f of readdirSync('content/lessons').filter((x) => x.endsWith('.yaml')).sort()) {
  const r = load(`lessons/${f}`, z.record(z.string(), z.array(zLesson)))
  for (const [m, ls] of Object.entries(r)) { if (byModule[m]) errors.push(`${f}: module ${m} defined twice`); byModule[m] = ls as Lesson[] }
}
const lessons = Object.values(byModule).flat(), ids = new Set<string>(), moduleIds = new Set(levels.flatMap((l) => l.modules.map((m) => m.id)))
for (const m of Object.keys(byModule)) if (!moduleIds.has(m)) errors.push(`lessons for unknown module ${m}`)
// order within the curriculum: prerequisites must come earlier, which also rules out cycles
const ordered = levels.flatMap((l) => l.modules.flatMap((m) => byModule[m.id] ?? []))
// octaves are taught from Level 6; before that a hand never has to reach past a major sixth
const levelOf = new Map(levels.flatMap((l) => l.modules.flatMap((m) => (byModule[m.id] ?? []).map((x) => [x.id, l.level] as const))))
for (const x of ordered) {
  if (ids.has(x.id)) errors.push(`duplicate lesson id ${x.id}`)
  for (const p of [...x.pre, ...(x.recall ? [x.recall.from] : [])]) if (!ids.has(p)) errors.push(`${x.id}: prerequisite/recall ${p} must be an earlier lesson`)
  ids.add(x.id); errors.push(...checkLesson(x, (levelOf.get(x.id) ?? 0) >= 6 ? 12 : 9))
}
for (const l of levels) for (const [i, e] of l.exam.entries()) errors.push(...checkDrill(`L${l.level}/exam${i + 1}`, e.drill as never), ...checkScore(`L${l.level}/exam${i + 1}`, e.play, 12))
for (const k of ['id', 'title'] as const) { const seen = new Set<string>(); for (const s of songs) { if (seen.has(s[k])) errors.push(`songs: duplicate ${k} ${s[k]}`); seen.add(s[k]) } }
for (const s of songs) { errors.push(...checkScore(s.id, s.score, 12)); try { const n = parseScore({ id: s.id, title: '', ...s.score }).measures; for (const x of s.sections) if (x.from > x.to || x.to > n) errors.push(`${s.id}: section ${x.name} outside 1-${n}`) } catch { /* reported above */ } }
for (const t of topics) errors.push(...checkScore(`theory/${t.id}`, t.hear, 12), ...checkDrill(`theory/${t.id}`, t.drill as never))
for (const p of paths) { for (const m of p.modules) if (!moduleIds.has(m)) errors.push(`path ${p.id}: unknown module ${m}`); for (const d of p.exercises) errors.push(...checkDrill(`path ${p.id}`, d as never)) }
if (errors.length) { console.error(`Content errors (${errors.length}):\n` + errors.slice(0, 60).join('\n')); process.exit(1) }

const out = 'src/content/generated'
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true })
const w = (n: string, d: unknown) => writeFileSync(`${out}/${n}.json`, JSON.stringify(d))
const meta = levels.map((l) => ({ ...l, modules: l.modules.map((m) => ({ ...m, planned: byModule[m.id] ? [] : m.planned ?? [], lessons: (byModule[m.id] ?? []).map((x) => ({ id: x.id, title: x.title, min: x.min, pre: x.pre, comps: x.comps, learn: x.learn, real: !!x.test.real })) })) }))
w('curriculum', { version: 1, levels: meta }); w('songs', songs); w('theory', topics); w('terms', terms); w('paths', paths)
for (const l of levels) w(`L${l.level}`, Object.fromEntries(l.modules.flatMap((m) => byModule[m.id] ?? []).map((x) => [x.id, x])))

const acts = (x: Lesson) => [...x.guide, ...x.solo, x.test]
const count = { lessons: lessons.length, activities: lessons.reduce((a, x) => a + acts(x).length, 0), quiz: lessons.reduce((a, x) => a + x.quiz.length, 0), drills: techniqueCatalogue().length, songs: songs.length, modules: moduleIds.size, planned: levels.flatMap((l) => l.modules).filter((m) => !byModule[m.id]).reduce((a, m) => a + (m.planned?.length ?? 0), 0) }
const rows = levels.map((l) => { const a = l.modules.flatMap((m) => byModule[m.id] ?? []).length, done = l.modules.filter((m) => byModule[m.id]).length, p = l.modules.filter((m) => !byModule[m.id]).reduce((s, m) => s + (m.planned?.length ?? 0), 0); return `| ${l.level} | ${l.title.vi} | ${done}/${l.modules.length} | ${a} | ${p} | ${p === 0 ? 'Đã soạn đầy đủ' : a ? 'Đang soạn' : 'Mới có khung, chưa soạn bài'} |` })
writeFileSync('CONTENT_INVENTORY.md', `# Kiểm kê nội dung (Content inventory)

Tệp này do \`npm run content\` tự tạo từ thư mục \`content/\`. Không sửa tay.

| Level | Tên | Module đã soạn | Bài đã soạn | Bài còn trong kế hoạch | Trạng thái |
|---|---|---|---|---|---|
${rows.join('\n')}

- Tổng bài học đã soạn đầy đủ: **${count.lessons}**; đã lên khung nhưng chưa soạn: **${count.planned}**; tổng số module: ${count.modules}.
- Hoạt động thực hành trong bài: ${count.activities}; câu hỏi lý thuyết: ${count.quiz}.
- Bài kỹ thuật sinh tự động, khác tham số và đã kiểm thử: ${count.drills} (chưa tính các bài sinh theo seed).
- Tác phẩm trong thư viện: ${count.songs}. Chủ đề nhạc lý: ${topics.length}. Thuật ngữ: ${terms.length}. Lộ trình chuyên sâu: ${paths.length}.

## Bài đã soạn

${levels.map((l) => l.modules.filter((m) => byModule[m.id]).map((m) => `### ${m.id} ${m.title.vi}\n${byModule[m.id]!.map((x) => `- \`${x.id}\` ${x.title.vi}`).join('\n')}`).join('\n\n')).filter(Boolean).join('\n\n')}
`)
console.log('Content OK', JSON.stringify(count))
