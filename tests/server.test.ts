import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { connect } from 'node:net'
import { afterEach, expect, it } from 'vitest'
// @ts-expect-error plain JS module
import { createApp, parseBody } from '../server/serve.mjs'
// @ts-expect-error plain JS module
import { pickProvider } from '../server/providers.mjs'
let s: Server | undefined
afterEach(() => { s?.close(); s?.closeAllConnections() })
const up = async (p: unknown) => { s = createApp({}, p) as Server; await new Promise<void>((r) => s!.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}` }
const fake = (seen: unknown[] = []) => ({ name: 'Fake', model: 'm', async *stream(sys: string, m: unknown) { seen.push(sys, m); yield 'Xin '; yield 'chào' } })
const post = (u: string, body: unknown, h: Record<string, string> = {}) => fetch(`${u}/api/tutor`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) })
const ok = { messages: [{ role: 'user', text: 'hỏi' }], context: 'Level: 1', lang: 'vi' }
it('reports honestly when no AI is configured', async () => { const u = await up(null); expect(await (await fetch(`${u}/api/status`)).json()).toEqual({ ai: false, provider: null, model: null }); expect((await post(u, ok)).status).toBe(503) })
it('streams, and marks learner data as data', async () => { const seen: unknown[] = [], u = await up(fake(seen)); expect(await (await post(u, ok)).text()).toBe('Xin chào'); expect(JSON.stringify(seen[1])).toContain('<learner_data>') })
it('rejects other origins, wrong types, bad bodies and floods', async () => {
  const u = await up(fake()); for (const o of ['https://evil.example', 'null']) expect((await post(u, ok, { origin: o })).status).toBe(403)
  expect((await fetch(`${u}/api/tutor`, { method: 'POST', body: '{}' })).status).toBe(403); expect((await post(u, { messages: [] })).status).toBe(400); expect((await fetch(`${u}/api/tutor`)).status).toBe(405)
  let last = 0; for (let i = 0; i < 21; i++) last = (await post(u, ok)).status; expect(last).toBe(429)
})
it('reports provider failure instead of inventing an answer, without leaking details', async () => { const u = await up({ name: 'F', model: 'm', async *stream() { throw Object.assign(new Error('secret-key-123'), { status: 401 }) } }), r = await post(u, ok); expect(r.status).toBe(401); expect(await r.text()).not.toContain('secret') })
it('does not serve files outside the app and survives malformed paths', async () => {
  const u = await up(null), port = Number(new URL(u).port), raw = (p: string) => new Promise<string>((r) => { const c = connect(port, '127.0.0.1', () => c.write(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)); let d = ''; c.on('data', (x) => { d += x }); c.on('close', () => r(d)) })
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/%ff', '//', '/%00']) { const t = await raw(p); expect(t, p).toMatch(/^HTTP\/1.1 (200|400|403|404)/); expect(t, p).not.toContain('"dependencies"') }
})
it('picks a provider only when it is fully configured', () => { expect(pickProvider({})).toBeNull(); expect(pickProvider({ OPENAI_API_KEY: 'x' })).toBeNull(); expect(pickProvider({ ANTHROPIC_API_KEY: 'x' }).name).toBe('Anthropic'); expect(pickProvider({ AI_PROVIDER: 'openai', ANTHROPIC_API_KEY: 'x' })).toBeNull(); expect(parseBody('{')).toBeNull() })
