import * as plugins from '/Users/user/Projects/privatecode/packages/opencode/src/plugin/subscriptions.ts'

const auth = JSON.parse(await Bun.file(process.env.HOME + '/.local/share/opencode/auth.json').text())
const results = []

for (const [providerId, plugin] of [
  ['kimi-sub', plugins.KimiSubAuthPlugin],
  ['claude-sub', plugins.ClaudeSubAuthPlugin],
  ['grok-sub', plugins.GrokSubAuthPlugin],
  ['gemini-sub', plugins.GeminiSubAuthPlugin],
]) {
  const entry = auth[providerId]
  if (!entry) { results.push(`${providerId}: NO AUTH`); continue }

  const hooks = await plugin()
  const getAuth = async () => entry
  const { apiKey, fetch } = await hooks.auth.loader(getAuth)

  const start = Date.now()
  try {
    let res: Response
    if (providerId === 'claude-sub') {
      // POST /messages with anthropic-version — valid auth returns 400 about content, not 401
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: 'claude-haiku-4-5', max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }),
      })
    } else if (providerId === 'gemini-sub') {
      // POST to code-assist with minimal body — wrapper handles the rest
      res = await fetch('https://cloudcode-pa.googleapis.com/v1internal/streamGenerateContent?alt=sse', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], max_tokens: 1 }),
      })
    } else {
      // GET /models for openai-compatible providers
      const base = providerId === 'grok-sub' ? 'cli-chat-proxy.grok.com/v1' : 'api.kimi.com/coding/v1'
      res = await fetch(`https://${base}/models`, { method: 'GET' })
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
  } catch (e) {
    results.push(`${providerId}: ERROR — ${e.message?.slice(0, 120)}`)
  }
}

console.log('\n=== Provider Auth Health ===')
for (const r of results) console.log(r)
