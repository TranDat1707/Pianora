import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { PlanSize } from '../core/adaptive.ts'
/** The practice session in progress. Kept in localStorage so a reload does not lose it. */
interface S { date: string | null; size: PlanSize; index: number; elapsed: number; running: boolean; start(date: string, size: PlanSize): void; set(p: Partial<Pick<S, 'index' | 'elapsed' | 'running'>>): void; tick(): void; clear(): void }
export const useSession = create<S>()(persist((set) => ({
  date: null, size: 'rec', index: 0, elapsed: 0, running: false,
  start: (date, size) => set({ date, size, index: 0, elapsed: 0, running: true }),
  set: (p) => set(p), tick: () => set((s) => (s.running ? { elapsed: s.elapsed + 1 } : {})), clear: () => set({ date: null, index: 0, elapsed: 0, running: false }),
}), { name: 'pianora-session' }))
