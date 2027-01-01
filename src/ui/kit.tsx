import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Loader2, Volume2 } from 'lucide-react'
import { useApp } from './app.tsx'

export function Page({ title, sub, back, actions, children, wide }: { title?: ReactNode; sub?: ReactNode; back?: [string, string]; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => { if (typeof title === 'string') document.title = `${title} · Pianora` }, [title])
  return (
    <div className={`enter mx-auto w-full px-4 pb-28 pt-5 sm:px-8 sm:pt-8 lg:pb-16 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>
      {back && <Link to={back[0]} className="mb-3 inline-flex min-h-9 items-center gap-1.5 text-sm text-mute hover:text-ink"><ArrowLeft size={16} />{back[1]}</Link>}
      {title && <header className="mb-6 flex flex-wrap items-end justify-between gap-3"><div className="min-w-0"><h1>{title}</h1>{sub && <p className="mt-1.5 max-w-[65ch] text-mute">{sub}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</header>}
      {children}
    </div>
  )
}
export const Section = ({ title, aside, children, className = '' }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`mt-9 ${className}`}><div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2>{title}</h2>{aside && <div className="text-sm text-mute">{aside}</div>}</div>{children}</section>
)
export const Bar = ({ value, label, max = 100 }: { value: number; label: string; max?: number }) => (
  <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max} className="h-1.5 w-full overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div>
)
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="rounded-xl border border-dashed border-line px-5 py-8"><p className="font-medium">{title}</p><div className="mt-1 max-w-[60ch] text-mute">{children}</div></div>
export const Loading = () => { const { t } = useApp(); return <div className="flex items-center gap-2 p-10 text-mute" role="status"><Loader2 className="animate-spin" size={18} />{t('Đang tải', 'Loading')}</div> }
export const Note = ({ tone = 'info', children }: { tone?: 'info' | 'bad' | 'good'; children: ReactNode }) => <div role={tone === 'bad' ? 'alert' : undefined} className={`rounded-lg border-l-4 bg-panel px-4 py-3 ${tone === 'bad' ? 'border-bad' : tone === 'good' ? 'border-accent' : 'border-gold'}`}>{children}</div>
export function Segmented<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, ReactNode][]; label: string }) {
  return <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-sunk p-1">{options.map(([v, text]) => <button key={String(v)} role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`min-h-9 rounded-md px-3 text-sm font-medium ${v === value ? 'bg-panel text-ink shadow-sm' : 'text-mute hover:text-ink'}`}>{text}</button>)}</div>
}
export const Toggle = ({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) => <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2"><input type="checkbox" className="mt-0.5 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span><span className="block">{label}</span>{hint && <span className="block text-sm text-mute">{hint}</span>}</span></label>
export const Chip = ({ children, tone }: { children: ReactNode; tone?: 'gold' | 'accent' }) => <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[0.82rem] ${tone === 'accent' ? 'bg-accent-soft text-accent' : tone === 'gold' ? 'text-gold ring-1 ring-gold/40' : 'bg-sunk text-mute'}`}>{children}</span>
/** Small safe Markdown: headings are not needed in lessons. Text is never inserted as HTML. */
export function Md({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g).map((p, i) => p.startsWith('**') ? <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong> : p.startsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : p.startsWith('`') ? <code key={i} className="rounded bg-sunk px-1">{p.slice(1, -1)}</code> : p)
  const cells = (r: string) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
  return <div className="prose-p">{text.trim().split(/\n\s*\n/).map((b, i) => {
    const ls = b.split('\n').map((x) => x.trim())
    if (ls.every((x) => x.startsWith('- '))) return <ul key={i}>{ls.map((x, j) => <li key={j}>{inline(x.slice(2))}</li>)}</ul>
    if (ls.every((x) => /^\d+\. /.test(x))) return <ol key={i}>{ls.map((x, j) => <li key={j}>{inline(x.replace(/^\d+\. /, ''))}</li>)}</ol>
    if (ls[0]!.startsWith('|') && ls.length > 2) return <div key={i} className="overflow-x-auto"><table><thead><tr>{cells(ls[0]!).map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{ls.slice(2).map((r, j) => <tr key={j}>{cells(r).map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table></div>
    return <p key={i}>{inline(ls.join(' '))}</p>
  })}</div>
}
export const ListenBtn = ({ onClick, children, playing }: { onClick: () => void; children: ReactNode; playing?: boolean }) => <button className="btn-line" onClick={onClick} aria-pressed={playing}><Volume2 size={18} className={playing ? 'text-accent' : ''} />{children}</button>
/** Modal built on the native dialog element, which handles focus and Escape. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  return <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-panel p-6 text-ink backdrop:bg-black/50"><h2 className="mb-3">{title}</h2>{open && children}</dialog>
}
