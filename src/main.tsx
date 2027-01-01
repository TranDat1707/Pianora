import { Component, lazy, StrictMode, Suspense, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Menu, Maximize2, Settings as Gear } from 'lucide-react'
import { registerSW } from 'virtual:pwa-register'
import './ui/styles.css'
import { AppProvider, useApp } from './ui/app.tsx'
import { Empty, Loading, Page } from './ui/kit.tsx'
import { GROUPS, MAIN } from './ui/nav.ts'
import { useSession } from './ui/session.ts'
import { attachKeyboard } from './audio/input.ts'
import { dayKey } from './core/adaptive.ts'

const pick = <K extends string>(f: () => Promise<Record<K, () => ReactNode>>, k: K) => lazy(async () => ({ default: (await f())[k] }))
const start = () => import('./pages/start.tsx'), learn = () => import('./pages/learn.tsx'), play = () => import('./pages/play.tsx'), study = () => import('./pages/study.tsx'), look = () => import('./pages/look.tsx'), app = () => import('./pages/appPages.tsx'), tut = () => import('./pages/tutor.tsx'), tools = () => import('./pages/tools.tsx')
const Welcome = pick(start, 'Welcome'), Placement = pick(start, 'Placement'), HomePage = pick(start, 'HomePage'), Today = pick(start, 'Today')
const Curriculum = pick(learn, 'Curriculum'), LevelPage = pick(learn, 'LevelPage'), ModulePage = pick(learn, 'ModulePage'), LessonPage = pick(learn, 'LessonPage'), ExamPage = pick(learn, 'ExamPage')
const PianoPage = pick(play, 'PianoPage'), PracticePage = pick(play, 'PracticePage'), Songs = pick(play, 'Songs'), SongPage = pick(play, 'SongPage'), Repertoire = pick(play, 'Repertoire'), Recordings = pick(play, 'Recordings')
const Theory = pick(study, 'Theory'), TopicPage = pick(study, 'TopicPage'), EarPage = pick(study, 'EarPage')
const Skills = pick(look, 'Skills'), HistoryPage = pick(look, 'HistoryPage'), Review = pick(look, 'Review'), Achievements = pick(look, 'Achievements'), Goals = pick(look, 'Goals'), ReportPage = pick(look, 'ReportPage')
const Profile = pick(app, 'Profile'), SettingsPage = pick(app, 'SettingsPage'), Devices = pick(app, 'Devices'), Data = pick(app, 'Data'), Content = pick(app, 'Content')
const Tutor = pick(tut, 'Tutor'), Tools = pick(tools, 'Tools')

class Guard extends Component<{ children: ReactNode; k: string; en: boolean }, { err: Error | null }> {
  override state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  override componentDidUpdate(p: { k: string }) { if (p.k !== this.props.k && this.state.err) this.setState({ err: null }) }
  override render() {
    if (!this.state.err) return this.props.children
    const en = this.props.en
    return <Page title={en ? 'This screen had a problem' : 'Màn hình này gặp lỗi'}><p>{en ? 'Your progress is safe on this device. Try again, or go back home.' : 'Tiến độ của bạn vẫn an toàn trên máy. Hãy thử lại hoặc về trang chính.'}</p><pre className="my-3 overflow-x-auto rounded-lg bg-sunk p-3 text-sm">{this.state.err.message}</pre><div className="flex gap-2"><button className="btn-main" onClick={() => location.reload()}>{en ? 'Reload' : 'Tải lại'}</button><Link className="btn-line" to="/">{en ? 'Home' : 'Trang chính'}</Link></div></Page>
  }
}
function More() {
  const { t, en } = useApp()
  return <Page title={t('Tất cả màn hình', 'All screens')}>{GROUPS.map((g) => <section key={g.title[0]} className="mb-7"><h2 className="mb-1 text-base text-mute">{t(...g.title)}</h2><ul className="list sm:grid sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0 sm:border-0">{g.items.map(([to, vi, e, I, dv, de]) => <li key={to} className="sm:border-b sm:border-line"><Link to={to} className="row group"><I size={20} className="shrink-0 text-accent" /><span><span className="block font-medium group-hover:underline">{en ? e : vi}</span><span className="block text-sm text-mute">{en ? de : dv}</span></span></Link></li>)}</ul></section>)}</Page>
}
const NotFound = () => { const { t } = useApp(); return <Page title={t('Không tìm thấy trang', 'Page not found')}><Empty title={t('Đường dẫn này không tồn tại.', 'This address does not exist.')}><Link className="text-accent underline" to="/">{t('Về trang chính', 'Go home')}</Link></Empty></Page> }

function Update() {
  const { t } = useApp(), [up, setUp] = useState<(() => void) | null>(null), [off, setOff] = useState(!navigator.onLine)
  useEffect(() => {
    registerSW({}); const f = () => setOff(!navigator.onLine), sw = navigator.serviceWorker, had = !!sw?.controller
    // a new version takes over at once: reload straight away just after opening, otherwise ask, so practice is not cut off
    const fresh = () => { if (!had) return; if (performance.now() < 15000) location.reload(); else setUp(() => () => location.reload()) }
    addEventListener('online', f); addEventListener('offline', f); sw?.addEventListener('controllerchange', fresh)
    return () => { removeEventListener('online', f); removeEventListener('offline', f); sw?.removeEventListener('controllerchange', fresh) }
  }, [])
  if (up) return <div role="status" className="flex flex-wrap items-center justify-center gap-3 bg-accent-soft px-4 py-2 text-sm">{t('Có phiên bản mới.', 'A new version is ready.')}<button className="font-semibold text-accent underline" onClick={up}>{t('Cập nhật', 'Update')}</button></div>
  return off ? <div role="status" className="bg-sunk px-4 py-1.5 text-center text-sm text-mute">{t('Đang ngoại tuyến. Bài học và tiến độ vẫn dùng bình thường.', 'Offline. Lessons and progress still work.')}</div> : null
}
function Shell() {
  const { profile, t, en } = useApp(), loc = useLocation(), s = useSession()
  useEffect(() => attachKeyboard(), [])
  useEffect(() => { scrollTo(0, 0) }, [loc.pathname])
  const bare = loc.pathname === '/welcome'
  if (!profile && !bare) return <Navigate to="/welcome" replace />
  const tabs = [MAIN[0]!, MAIN[1]!, MAIN[2]!, MAIN[5]!], active = s.date === dayKey(Date.now()) && loc.pathname !== '/today'
  return (
    <div className="lg:flex">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-panel focus:p-3">{t('Đến nội dung chính', 'Skip to content')}</a>
      {!bare && <nav aria-label={t('Điều hướng chính', 'Main')} className="sticky top-0 hidden h-dvh w-52 shrink-0 flex-col overflow-y-auto border-r border-line px-3 py-6 lg:flex">
        <Link to="/" className="mb-6 px-3 text-xl font-semibold tracking-tight">Pianora</Link>
        {MAIN.map(([to, vi, e, I]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg px-3 ${isActive ? 'bg-accent-soft font-medium text-accent' : 'text-mute hover:text-ink'}`}><I size={18} />{en ? e : vi}</NavLink>)}
        <div className="mt-auto pt-6"><NavLink to="/more" className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg px-3 ${isActive ? 'bg-accent-soft text-accent' : 'text-mute hover:text-ink'}`}><Menu size={18} />{t('Tất cả', 'Everything')}</NavLink><NavLink to="/settings" className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg px-3 ${isActive ? 'bg-accent-soft text-accent' : 'text-mute hover:text-ink'}`}><Gear size={18} />{t('Cài đặt', 'Settings')}</NavLink></div>
      </nav>}
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
        <Update />
        {active && <Link to="/today" className="sticky top-0 z-20 flex items-center justify-center gap-2 bg-accent px-4 py-2 text-sm font-medium text-accent-ink"><Maximize2 size={15} />{t('Buổi tập đang mở. Quay lại kế hoạch', 'Session in progress. Back to the plan')}</Link>}
        <Guard k={loc.pathname} en={en}><Suspense fallback={<Loading />}><Routes>
          <Route path="/welcome" element={<Welcome />} /><Route path="/placement" element={<Placement />} /><Route path="/" element={<HomePage />} /><Route path="/today" element={<Today />} />
          <Route path="/curriculum" element={<Curriculum />} /><Route path="/level/:id" element={<LevelPage />} /><Route path="/module/:id" element={<ModulePage />} /><Route path="/lesson/:id" element={<LessonPage />} /><Route path="/exam/:id" element={<ExamPage />} />
          <Route path="/piano" element={<PianoPage />} /><Route path="/practice" element={<PracticePage />} /><Route path="/songs" element={<Songs />} /><Route path="/songs/:id" element={<SongPage />} /><Route path="/repertoire" element={<Repertoire />} /><Route path="/recordings" element={<Recordings />} />
          <Route path="/theory" element={<Theory />} /><Route path="/theory/:id" element={<TopicPage />} /><Route path="/ear" element={<EarPage />} /><Route path="/tutor" element={<Tutor />} /><Route path="/tools" element={<Tools />} />
          <Route path="/skills" element={<Skills />} /><Route path="/history" element={<HistoryPage />} /><Route path="/report/:id" element={<ReportPage />} /><Route path="/review" element={<Review />} /><Route path="/achievements" element={<Achievements />} /><Route path="/goals" element={<Goals />} />
          <Route path="/profile" element={<Profile />} /><Route path="/settings" element={<SettingsPage />} /><Route path="/devices" element={<Devices />} /><Route path="/data" element={<Data />} /><Route path="/content" element={<Content />} /><Route path="/more" element={<More />} /><Route path="*" element={<NotFound />} />
        </Routes></Suspense></Guard>
      </main>
      {!bare && <nav aria-label={t('Điều hướng', 'Navigation')} className="tabs fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[...tabs, ['/more', 'Thêm', 'More', Menu] as const].map(([to, vi, e, I]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${isActive ? 'font-semibold text-accent' : 'text-mute'}`}><I size={20} />{en ? e : vi}</NavLink>)}
      </nav>}
    </div>
  )
}
// a screen from an older version is gone after an update: load the new version once
addEventListener('vite:preloadError', () => { const k = 'pianora-reloaded'; if (Date.now() - Number(sessionStorage.getItem(k) ?? 0) > 30000) { sessionStorage.setItem(k, String(Date.now())); location.reload() } })
createRoot(document.getElementById('root')!).render(<StrictMode><HashRouter><AppProvider>{(ready) => (ready ? <Shell /> : <div className="p-10 text-mute" role="status">Pianora</div>)}</AppProvider></HashRouter></StrictMode>)
