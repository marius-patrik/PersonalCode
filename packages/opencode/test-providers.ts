import {
  ClaudeSubAuthPlugin,
  GeminiSubAuthPlugin,
  GrokSubAuthPlugin,
  KimiSubAuthPlugin,
} from "./src/plugin/subscriptions"

const auth = JSON.parse(await Bun.file(process.env.HOME + '/.local/share/opencode/auth.json').text())
const results = []

for (const [providerId, plugin] of [
  ["kimi-sub", KimiSubAuthPlugin],
  ["claude-sub", ClaudeSubAuthPlugin],
  ["grok-sub", GrokSubAuthPlugin],
  ["gemini-sub", GeminiSubAuthPlugin],
] as const) {
  const entry = auth[providerId]
  if (!entry) { results.push(`${providerId}: NO AUTH`); continue }

  const hooks = await plugin({} as never)
  const loader = hooks.auth?.loader
  if (!loader) {
    results.push(`${providerId}: NO AUTH LOADER`)
    continue
  }
  const getAuth = async () => entry
  const { fetch: providerFetch } = await loader(getAuth, {} as never)

  const start = Date.now()
  try {
    let res: Response
    if (providerId === 'claude-sub') {
      // POST /messages with anthropic-version — valid auth returns 400 about content, not 401
      res = await providerFetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: 'claude-haiku-4-5', max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }),
      })
    } else if (providerId === 'gemini-sub') {
      // POST to code-assist with minimal body — wrapper handles the rest
      res = await providerFetch('https://cloudcode-pa.googleapis.com/v1internal/streamGenerateContent?alt=sse', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], max_tokens: 1 }),
      })
    } else {
      // GET /models for openai-compatible providers
      const base = providerId === 'grok-sub' ? 'cli-chat-proxy.grok.com/v1' : 'api.kimi.com/coding/v1'
      res = await providerFetch(`https://${base}/models`, { method: 'GET' })
    }
    const elapsed = Date.now() - start
    const status = res.status
    if (status === 401 || status === 403) {
      results.push(`${providerId}: AUTH FAILED (${status}, ${elapsed}ms)`)
    } else if (status >= 200 && status < 500) {
      results.push(`${providerId}: OK (HTTP ${status}, ${elapsed}ms)`)
    } else {
      const text = await res.text()
      results.push(`${providerId}: HTTP ${status} (${elapsed}ms) — ${text.slice(0, 100)}`)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    results.push(`${providerId}: ERROR — ${message.slice(0, 120)}`)
  }
}

console.log('\n=== Provider Auth Health ===')
for (const r of results) console.log(r)
