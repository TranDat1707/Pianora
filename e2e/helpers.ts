import { expect, type Page } from '@playwright/test'
export const ROUTES = ['/', '/today', '/curriculum', '/level/0', '/level/5', '/module/L0M1', '/module/L3M1', '/lesson/L0M1-1', '/exam/0', '/piano', '/practice', '/songs', '/songs/ode', '/repertoire', '/recordings', '/theory', '/theory/notation', '/ear', '/tutor', '/tools', '/skills', '/history', '/report/1', '/review', '/achievements', '/goals', '/profile', '/settings', '/devices', '/data', '/content', '/placement', '/more', '/khong-co']
export async function onboard(p: Page, name = 'Thử') {
  await p.goto('#/welcome'); await p.getByLabel('Mình nên gọi bạn là gì?').fill(name)
  for (let i = 0; i < 4; i++) await p.getByRole('button', { name: 'Tiếp tục' }).click()
  await p.getByRole('button', { name: 'Bắt đầu từ Level 0' }).click(); await expect(p.getByText(`, ${name}`)).toBeVisible()
}
export const go = (p: Page, r: string) => p.goto(`#${r}`)
/** A simulated MIDI device. This checks our code, not a real instrument. */
export const fakeMidi = (p: Page) => p.addInitScript(() => {
  const input = { name: 'Simulated MIDI', state: 'connected', onmidimessage: null as null | ((e: { data: Uint8Array }) => void) }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: new Map([['1', input]]), onstatechange: null }) })
  ;(window as never as Record<string, unknown>).midi = (d: number[]) => input.onmidimessage?.({ data: new Uint8Array(d) })
})
/** Play notes [midi, startSec, durSec] from the moment the count-in ends. */
export const playAfterCountIn = (p: Page, notes: [number, number, number][]) => p.evaluate((ns) => new Promise<void>((ok) => {
  const send = (window as never as { midi: (d: number[]) => void }).midi; let seen = false
  const look = () => { const on = document.body.innerText.includes('Chuẩn bị'); if (on) seen = true; if (seen && !on) { for (const [m, s, d] of ns) { setTimeout(() => send([0x90, m, 80]), s * 1000); setTimeout(() => send([0x80, m, 0]), (s + d * 0.9) * 1000) } ok() } else requestAnimationFrame(look) }
  look()
}), notes)
