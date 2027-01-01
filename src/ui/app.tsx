import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, DEFAULT_SETTINGS, type Profile, type Settings } from '../db/db.ts'
import { addTime } from '../db/learn.ts'
import { engine } from '../audio/engine.ts'
import { inputOptions, keysVersion, latency, micOptions, micStatus, watchKeys } from '../audio/input.ts'
import type { L10n } from '../core/exercise.ts'

interface App { profile: Profile | null; settings: Settings; t: (vi: string, en: string) => string; tl: (x: L10n) => string; en: boolean }
const Ctx = createContext<App | null>(null)
export const useApp = () => useContext(Ctx)!
export function AppProvider({ children }: { children: (ready: boolean) => ReactNode }) {
  const s = useLiveQuery(async () => ({ v: await db.settings.get('settings') })), p = useLiveQuery(async () => ({ v: await db.profile.get('me') }))
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...s?.v }), [s])
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && mq.matches)
      document.documentElement.classList.toggle('dark', dark); document.documentElement.classList.toggle('calm', settings.reducedMotion); document.documentElement.lang = settings.lang
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#191b1a' : '#f6f2e9')
    }
    apply(); mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings.theme, settings.reducedMotion, settings.lang])
  useEffect(() => {
    engine.setVolume(settings.volume); latency.touch = settings.latTouch / 1000; latency.keyboard = settings.latKeyboard / 1000; latency.midi = settings.latMidi / 1000; latency.mic = settings.latMic / 1000
    inputOptions.echoMidi = settings.echoMidi; micOptions.a4 = settings.a4; micStatus.noise = settings.noise
  }, [settings])
  const en = settings.lang === 'en'
  const v = useMemo<App>(() => ({ profile: p?.v ?? null, settings, en, t: (a, b) => (en ? b : a), tl: (x) => (en ? x.en : x.vi) }), [p, settings, en])
  return <Ctx.Provider value={v}>{children(!!s && !!p)}</Ctx.Provider>
}
/** Re-render when keys, MIDI or microphone state changes. */
export const useKeys = () => useSyncExternalStore(watchKeys, keysVersion)
export const useEngine = () => useSyncExternalStore(engine.subscribe, engine.snapshot)

/** Count real practice time: visible page and some activity in the last 60 seconds. */
let lastActive = 0
for (const e of ['pointerdown', 'keydown', 'pointermove', 'wheel'] as const) if (typeof addEventListener === 'function') addEventListener(e, () => { lastActive = Date.now() }, { passive: true })
export const markActive = () => { lastActive = Date.now() }
export function usePracticeClock(kind: string, on = true) {
  useEffect(() => {
    if (!on) return
    let acc = 0
    const flush = () => { if (acc) { void addTime(kind, acc); acc = 0 } }
    const id = setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastActive < 60000) acc++; if (acc >= 15) flush() }, 1000)
    return () => { clearInterval(id); flush() }
  }, [kind, on])
}
export const minutes = (s: number) => Math.round(s / 60)
export const fmtMin = (s: number, en: boolean) => { const m = minutes(s); return m < 60 ? `${m} ${en ? 'min' : 'phút'}` : `${Math.floor(m / 60)} ${en ? 'h' : 'giờ'} ${m % 60 ? `${m % 60} ${en ? 'min' : 'phút'}` : ''}`.trim() }
export const fmtDate = (t: number, en: boolean, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(en ? 'en-GB' : 'vi-VN', o).format(t)
