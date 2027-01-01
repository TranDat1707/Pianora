/** Provider abstraction: { name, model, stream(system, messages, signal) } yields text pieces. */
export function pickProvider(env) {
  const want = env.AI_PROVIDER
  if ((!want || want === 'anthropic') && env.ANTHROPIC_API_KEY) return anthropic(env)
  if ((!want || want === 'openai') && env.OPENAI_API_KEY && env.OPENAI_MODEL) return openai(env)
  return null
}
const fail = (code) => Object.assign(new Error(code), { code })
function anthropic(env) {
  const model = env.ANTHROPIC_MODEL || 'claude-opus-5-6'
  let client
  return {
    name: 'Anthropic', model,
    async *stream(system, messages, signal) {
      if (!client) { const { default: Anthropic } = await import('@anthropic-ai/sdk'); client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) }
      const s = client.beta.messages.stream({
        model, max_tokens: 16000, system, output_config: { effort: 'low' }, messages: messages.map((m) => ({ role: m.role, content: m.text })),
        // a declined request is retried on a fallback model inside the same call
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      }, { signal })
      for await (const e of s) if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') yield e.delta.text
      if ((await s.finalMessage()).stop_reason === 'refusal') throw fail('refusal')
    },
  }
}
function openai(env) {
  const model = env.OPENAI_MODEL
  return {
    name: 'OpenAI', model,
    async *stream(system, messages, signal) {
      const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))] }) })
      if (!r.ok) throw Object.assign(fail('provider'), { status: r.status })
      let buf = ''; const dec = new TextDecoder()
      for await (const c of r.body) { buf += dec.decode(c, { stream: true }); const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) { if (!l.startsWith('data: ') || l.includes('[DONE]')) continue; const t = JSON.parse(l.slice(6)).choices?.[0]?.delta?.content; if (t) yield t } }
    },
  }
}
