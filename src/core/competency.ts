export const COMPETENCIES = [
  { id: 'keyboard', vi: 'Làm quen bàn phím', en: 'Keyboard familiarity', real: false },
  { id: 'notes', vi: 'Nhận biết nốt', en: 'Note recognition', real: false },
  { id: 'reading', vi: 'Đọc bản nhạc', en: 'Sheet music reading', real: false },
  { id: 'rhythm', vi: 'Tiết tấu', en: 'Rhythm', real: false },
  { id: 'timing', vi: 'Giữ nhịp', en: 'Timing', real: false },
  { id: 'fingers', vi: 'Độc lập ngón', en: 'Finger independence', real: true },
  { id: 'coordination', vi: 'Phối hợp hai tay', en: 'Hand coordination', real: true },
  { id: 'scales', vi: 'Âm giai', en: 'Scales', real: false },
  { id: 'chords', vi: 'Hợp âm', en: 'Chords', real: false },
  { id: 'arpeggios', vi: 'Hợp âm rải', en: 'Arpeggios', real: true },
  { id: 'technique', vi: 'Kỹ thuật', en: 'Technique', real: true },
  { id: 'theory', vi: 'Nhạc lý', en: 'Music theory', real: false },
  { id: 'ear', vi: 'Cảm âm', en: 'Ear training', real: false },
  { id: 'sight', vi: 'Thị tấu', en: 'Sight-reading', real: false },
  { id: 'memory', vi: 'Thuộc bài', en: 'Memorization', real: false },
  { id: 'improv', vi: 'Ngẫu hứng', en: 'Improvisation', real: false },
  { id: 'expression', vi: 'Biểu cảm', en: 'Musical expression', real: true },
  { id: 'repertoire', vi: 'Biểu diễn tác phẩm', en: 'Repertoire performance', real: true },
] as const
export type CompetencyId = (typeof COMPETENCIES)[number]['id']
export const COMPETENCY_IDS = COMPETENCIES.map((c) => c.id) as CompetencyId[]
export const competency = (id: CompetencyId) => COMPETENCIES.find((c) => c.id === id)!

/** Dependency graph: a skill is only trained hard once its prerequisites have a base. */
export const COMPETENCY_PREREQ: Partial<Record<CompetencyId, CompetencyId[]>> = {
  notes: ['keyboard'],
  reading: ['notes', 'rhythm'],
  timing: ['rhythm'],
  fingers: ['keyboard'],
  coordination: ['fingers', 'timing'],
  scales: ['fingers', 'notes'],
  chords: ['notes'],
  arpeggios: ['chords', 'fingers'],
  technique: ['fingers'],
  theory: ['notes'],
  sight: ['reading', 'timing'],
  memory: ['reading'],
  improv: ['scales', 'chords', 'timing'],
  expression: ['technique'],
  repertoire: ['coordination', 'reading'],
}
