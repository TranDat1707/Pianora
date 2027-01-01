import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fakeMidi, go, onboard, playAfterCountIn, ROUTES } from './helpers.ts'

test('every screen opens without errors or sideways scrolling @phone', async ({ page }) => {
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message)); await onboard(page)
  for (const r of ROUTES) { await go(page, r); await expect(page.locator('#main h1').first()).toBeVisible(); await expect(page.getByText('Màn hình này gặp lỗi')).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), r).toBeLessThanOrEqual(0) }
  expect(errs).toEqual([])
})
test('English switch and dark theme persist after reload', async ({ page }) => {
  await onboard(page); await go(page, '/settings'); await page.getByRole('radio', { name: 'English' }).click(); await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.getByRole('radio', { name: 'Dark' }).click(); await expect(page.locator('html')).toHaveClass(/dark/); await page.reload(); await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible(); await expect(page.locator('html')).toHaveClass(/dark/)
})
test('guided mode follows the computer keyboard and records a result', async ({ page }) => {
  await onboard(page); await go(page, '/songs/three-steps'); await page.getByRole('button', { name: 'Bắt đầu chơi' }).click(); await expect(page.getByText('Bước 1/13')).toBeVisible()
  const K: Record<string, string> = { C: 'a', D: 's', E: 'd' }
  for (const n of 'EDCEDCCCDDEDC') await page.keyboard.press(K[n]!, { delay: 25 })
  await expect(page.getByLabel('Điểm tổng')).toContainText('100'); await expect(page.getByText('Các lần gần đây')).toBeVisible()
  await page.reload(); await expect(page.getByText('Các lần gần đây')).toBeVisible(); await expect(page.getByLabel('Trạng thái')).toHaveValue('learning')
})
test('performance with simulated MIDI is scored, and mistakes are located', async ({ page }) => {
  await fakeMidi(page); await onboard(page); await go(page, '/devices'); await page.getByRole('button', { name: 'Kết nối' }).click(); await expect(page.getByText('Đang nhận: Simulated MIDI')).toBeVisible()
  await go(page, '/songs/three-steps'); await page.getByRole('button', { name: '80 BPM' }).click(); await page.getByRole('radio', { name: 'Biểu diễn' }).click()
  const q = 0.75, mel: [number, number, number][] = [[64, 0, 1], [62, 1, 1], [60, 2, 2], [64, 4, 1], [62, 5, 1], [60, 6, 2], [60, 8, 1], [60, 9, 1], [62, 10, 1], [62, 11, 1], [64, 12, 1], [62, 13, 1], [60, 14, 2]], sec = mel.map(([m, s, d]) => [m, s * q, d * q] as [number, number, number])
  await page.getByRole('button', { name: 'Bắt đầu chơi' }).click(); await playAfterCountIn(page, sec); const total = page.getByLabel('Điểm tổng'); await expect(total).toBeVisible({ timeout: 20000 })
  expect(parseInt(await total.innerText())).toBeGreaterThanOrEqual(88)
  await page.getByRole('button', { name: 'Chơi lại' }).click(); await playAfterCountIn(page, sec.map((n, i) => (i === 7 ? [65, n[1], n[2]] : n))); await expect(total).toBeVisible({ timeout: 20000 })
  await page.getByRole('button', { name: /^Ô 3:/ }).click(); await expect(page.getByText(/Đã nhấn F4 thay cho nốt cần chơi/)).toBeVisible()
})
// The ear challenge cannot be passed by guessing, so the test "listens": without samples the engine plays plain tones whose pitch we can read.
test.describe(() => { test.use({ serviceWorkers: 'block' }); test('a lesson can be finished, unlocks the next, and survives reload', async ({ page }) => {
  await page.route(/\.(mp3|ogg)$/, (r) => r.abort())
  await page.addInitScript(() => { const heard: number[] = []; (window as never as Record<string, unknown>).heard = heard; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (w?: number) { if (this.type === 'triangle') heard.push(this.frequency.value); start.call(this, w) } })
  await onboard(page); await go(page, '/module/L0M1'); await expect(page.getByText('Cần học bài trước').first()).toBeVisible(); await go(page, '/lesson/L0M1-1')
  await expect(page.locator('#main h1')).toContainText('Cây đàn piano'); const main = page.locator('#main'), next = page.getByRole('button', { name: /^(Tiếp tục|Hoàn thành)$/ })
  const lesson = JSON.parse(readFileSync('src/content/generated/L0.json', 'utf8'))['L0M1-1'], answers = [...lesson.quiz, ...(lesson.recall ? [lesson.recall] : [])] as { q: string; o: string[]; a: number }[]
  for (let g = 0, end = Date.now() + 40000; Date.now() < end; g++) {
    // the bot may click straight through the final page into the next lesson; that also means this one is finished
    if (await page.getByText('Hoàn thành bài học').count() || !(await main.locator('h1').innerText()).includes('Cây đàn piano')) break
    const drillNext = page.getByRole('button', { name: /^(Câu tiếp|Xong|Tiếp)$/ }); if (await drillNext.count()) { await drillNext.first().click(); continue }
    if (await page.getByRole('button', { name: 'Làm lại' }).count()) { await page.getByRole('button', { name: 'Làm lại' }).click(); continue }
    if (await next.isEnabled({ timeout: 300 }).catch(() => false)) { await next.click({ timeout: 1000 }).catch(() => {}); continue }
    const box = main.getByRole('checkbox'); if (await box.count()) { for (const b of await box.all()) if (!(await b.isChecked())) await b.check(); continue }
    const show = page.getByRole('button', { name: 'Cho tôi xem phím' })
    if (await show.count()) { const n = await main.locator('[data-midi]').evaluateAll((ks) => ks.length); if (n) { await show.click(); const k = await main.locator('[data-midi]').evaluateAll((ks) => Number((ks as HTMLElement[]).find((x) => x.style.background.includes('--gold'))?.dataset.midi)); const b = (await main.locator(`[data-midi="${k}"]`).boundingBox())!; await page.mouse.click(b.x + b.width / 2, b.y + b.height - 8); continue } }
    const higher = main.getByRole('button', { name: /Cao hơn/ }), lower = main.getByRole('button', { name: /Thấp hơn/ })
    if (await higher.count() && await lower.count() && await main.getByText('Nốt thứ hai so với nốt thứ nhất').count()) {
      await page.evaluate(() => { (window as never as { heard: number[] }).heard.length = 0 }); await main.getByRole('button', { name: 'Nghe' }).click()
      await page.waitForFunction(() => (window as never as { heard: number[] }).heard.length >= 2); const h = await page.evaluate(() => (window as never as { heard: number[] }).heard); await (h[1]! > h[0]! ? higher : lower).click(); continue
    }
    const text = await main.innerText(), known = answers.find((q) => text.includes(q.q))
    if (known) { await main.getByRole('button', { name: known.o[known.a]! }).first().click(); continue }
    const opts = main.locator('section .grid button'); if (await opts.count()) { await opts.nth(g % (await opts.count())).click(); continue }
    await page.waitForTimeout(100)
  }
  await go(page, '/module/L0M1'); await expect(page.getByText('Đã xong').first()).toBeVisible(); await page.reload(); await expect(page.getByText('Đã xong').first()).toBeVisible(); await expect(page.getByText(/Sẵn sàng|Đang học/).first()).toBeVisible()
}) })
test('daily session: start, pause, skip, finish; state survives reload', async ({ page }) => {
  await onboard(page); await page.getByRole('button', { name: 'Tôi chỉ có 10 phút' }).click(); await page.getByRole('button', { name: 'Bắt đầu' }).click(); await expect(page.getByText(/1\/\d/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Tạm dừng' }).click(); await expect(page.getByText('Đang tạm dừng')).toBeVisible(); await page.getByRole('button', { name: 'Bỏ qua' }).click(); await page.reload(); await expect(page.getByText(/2\/\d/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Dừng buổi tập tại đây' }).click(); await expect(page.getByRole('heading', { name: 'Xong buổi tập' })).toBeVisible(); await expect(page.getByText('Ngày mai')).toBeVisible()
})
test('placement: declining everything ends at Level 0', async ({ page }) => {
  await onboard(page); await go(page, '/placement'); await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (let i = 0; i < 12 && !(await page.getByText('Điểm bắt đầu của bạn').count()); i++) { await page.getByRole('button', { name: 'Tôi chưa học phần này' }).click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(150) }
  await expect(page.getByText('Điểm bắt đầu của bạn: Level 0')).toBeVisible()
})
test('backup, delete, restore; a damaged file changes nothing', async ({ page }) => {
  await onboard(page, 'Lan'); await go(page, '/data'); const dl = page.waitForEvent('download'); await page.getByRole('button', { name: 'Tải tệp sao lưu' }).click(); const f = await (await dl).path(); expect(JSON.parse(readFileSync(f, 'utf8')).tables.profile[0].name).toBe('Lan')
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await expect(page.getByRole('alert')).toContainText('không phải bản sao lưu')
  await page.getByRole('button', { name: 'Xóa mọi dữ liệu' }).click(); await page.getByLabel('Xác nhận').fill('XOA'); await page.getByRole('button', { name: 'Xóa', exact: true }).click(); await expect(page.getByText('Chào mừng đến với Pianora')).toBeVisible()
  await onboard(page, 'Khác'); await go(page, '/data'); await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: readFileSync(f) }); await page.getByRole('button', { name: 'Khôi phục' }).click(); await expect(page.getByText(/Đã khôi phục/)).toBeVisible(); await go(page, '/'); await expect(page.getByText(', Lan')).toBeVisible()
})
test('works offline after the first visit', async ({ page, context }) => {
  await onboard(page); await page.evaluate(async () => { await navigator.serviceWorker.ready }); await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true); await page.reload(); await expect(page.getByText(', Thử')).toBeVisible(); await go(page, '/lesson/L0M1-1'); await expect(page.getByText('Mục tiêu')).toBeVisible(); await go(page, '/piano'); await page.locator('[data-midi="60"]').click({ position: { x: 5, y: 150 } }); await expect(page.getByText(/Không tải được âm thanh/)).toHaveCount(0)
})
test('microphone denial is explained', async ({ browser }) => {
  const c = await browser.newContext({ permissions: [], locale: 'vi-VN', baseURL: 'http://localhost:4173/' }), page = await c.newPage(); await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError') } })
  await onboard(page); await go(page, '/devices'); await page.getByRole('button', { name: 'Bật micro' }).click(); await expect(page.getByText('Micro bị từ chối.')).toBeVisible(); await c.close()
})
test('browsers without MIDI get an explanation', async ({ page }) => {
  await page.addInitScript(() => { delete (Navigator.prototype as never as Record<string, unknown>).requestMIDIAccess }); await onboard(page); await go(page, '/devices'); await expect(page.getByText(/không hỗ trợ Web MIDI/)).toBeVisible()
})
test('import errors are shown, and a written piece becomes playable', async ({ page }) => {
  await onboard(page); await go(page, '/songs'); await page.locator('input[type=file]').setInputFiles({ name: 'bad.mid', mimeType: 'audio/midi', buffer: Buffer.from('nope') }); await expect(page.getByRole('alert')).toContainText('Không đọc được tệp')
  await go(page, '/content'); await page.getByLabel('Tay phải').fill('C4:x'); await expect(page.getByRole('alert')).toBeVisible(); await page.getByLabel('Tay phải').fill('C4:q D4 E4 C4'); await page.getByLabel('Tên bài').fill('Của tôi'); await page.getByRole('button', { name: 'Lưu vào thư viện' }).click(); await expect(page.getByRole('heading', { name: 'Của tôi' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Bắt đầu chơi' })).toBeVisible()
})
test('local tutor answers from knowledge and is honest about missing data', async ({ page }) => {
  await onboard(page); await go(page, '/tutor'); await page.getByRole('button', { name: 'Hợp âm Cmaj7 gồm nốt nào?' }).click(); await expect(page.getByText(/C, E, G, B/)).toBeVisible()
  await page.getByLabel('Câu hỏi').fill('Điểm yếu của tôi là gì?'); await page.getByRole('button', { name: 'Gửi' }).click(); await expect(page.getByText('Chưa có dữ liệu đo để trả lời câu này')).toBeVisible(); await expect(page.getByText('Trả lời theo quy tắc').first()).toBeVisible()
})

test('keys sound again after the browser pauses or closes audio', async ({ page }) => {
  await page.addInitScript(() => {
    const C = window.AudioContext, made: AudioContext[] = [], taps = new Map<BaseAudioContext, AnalyserNode>(), connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown
    window.AudioContext = class extends C { constructor(o?: AudioContextOptions) { super(o); made.push(this); taps.set(this, this.createAnalyser()) } }
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) { if (a[0] === this.context.destination) connect.call(this, taps.get(this.context)!); return connect.apply(this, a) } as typeof AudioNode.prototype.connect
    Object.assign(window, { audioNow: () => made.at(-1), loud: () => { const x = new Float32Array(2048); taps.get(made.at(-1)!)!.getFloatTimeDomainData(x); return Math.max(...x.map(Math.abs)) } })
  })
  await onboard(page); await go(page, '/piano')
  const heard = async () => { await page.keyboard.down('a'); await expect.poll(() => page.evaluate(() => (window as unknown as { loud: () => number }).loud())).toBeGreaterThan(0.01); await page.keyboard.up('a'); await page.waitForTimeout(900) }
  await heard()
  for (const how of ['suspend', 'close'] as const) { await page.evaluate((h) => (window as unknown as { audioNow: () => AudioContext }).audioNow()[h](), how); await heard() }
})
test('sound check can switch to audio elements, and the choice is kept', async ({ page }) => {
  await page.addInitScript(() => { const on: HTMLMediaElement[] = [], p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { on.push(this); return p.call(this) }; Object.assign(window, { sounding: () => on.some((e) => !e.paused && e.volume > 0.05 && e.duration > 1 && e.currentTime > 0) }) })
  const sounding = () => page.evaluate(() => (window as unknown as { sounding: () => boolean }).sounding())
  await onboard(page); await go(page, '/piano'); await page.keyboard.down('a'); await page.waitForTimeout(300); expect(await sounding()).toBe(false); await page.keyboard.up('a')
  await page.getByRole('button', { name: 'Không nghe thấy tiếng?' }).click(); await page.getByRole('button', { name: 'Cách 2' }).click(); await expect.poll(sounding).toBe(true)
  await page.getByRole('button', { name: 'Xong' }).click(); await page.reload(); await page.locator('[data-midi="64"]').waitFor()
  await page.keyboard.down('a'); await expect.poll(sounding).toBe(true); await page.keyboard.up('a'); await expect.poll(sounding).toBe(false)
})

test.describe('Safari', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' })
  test('keys and demos sound after a visit to another app, even if the old context stays silent', async ({ page }) => {
    await page.addInitScript(() => {
      const C = window.AudioContext, made: AudioContext[] = [], taps = new Map<BaseAudioContext, AnalyserNode>(), dead = new Set<BaseAudioContext>(), connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown
      window.AudioContext = class extends C { constructor(o?: AudioContextOptions) { super(o); made.push(this); taps.set(this, this.createAnalyser()) } }
      AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) { if (a[0] === this.context.destination) connect.call(this, taps.get(this.context)!); return connect.apply(this, a) } as typeof AudioNode.prototype.connect
      // what Safari does: still "running", but nothing reaches the speakers
      Object.assign(window, { otherApp: () => { made.forEach((c) => dead.add(c)); dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus')) }, loud: () => { const c = made.at(-1)!, x = new Float32Array(2048); if (dead.has(c)) return 0; taps.get(c)!.getFloatTimeDomainData(x); return Math.max(...x.map(Math.abs)) } })
    })
    await onboard(page); await go(page, '/piano')
    const loud = () => page.evaluate(() => (window as unknown as { loud: () => number }).loud()), otherApp = () => page.evaluate(() => (window as unknown as { otherApp: () => void }).otherApp())
    const key = async () => { await page.keyboard.down('a'); await expect.poll(loud, { timeout: 1500 }).toBeGreaterThan(0.01); await page.keyboard.up('a'); await page.waitForTimeout(900) }
    await key(); await otherApp(); await key(); await otherApp()
    await page.locator('[data-midi="64"]').hover(); await page.mouse.down(); await expect.poll(loud, { timeout: 1500 }).toBeGreaterThan(0.01); await page.mouse.up(); await page.waitForTimeout(900)
    await go(page, '/songs/three-steps'); await page.getByRole('button', { name: /^Nghe/ }).first().click(); await expect.poll(loud).toBeGreaterThan(0.01)
    await otherApp(); await key(); // also while a demo is still running
    await go(page, '/piano'); await key()
  })
})
