import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'

process.env.BOT_TOKEN = 'mini-app-test-token'
const { default: handler } = await import('../../api/miniapp.js')

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this },
    setHeader(key, value) { this.headers[key] = value; return this },
    json(value) { this.body = value; return this },
  }
}

function initData() {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'test-query',
    user: JSON.stringify({ id: 12345, first_name: 'Test' }),
  })
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => key + '=' + value).join('\n')
  const secret = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest()
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'))
  return params.toString()
}

let result = response()
await handler({ method: 'GET' }, result)
assert.equal(result.statusCode, 200)
assert.ok(result.body.total > 0)
assert.ok(result.body.categories.length > 0)
assert.equal(result.body.version, JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version)

result = response()
await handler({ method: 'POST', body: { query: 'Telegram Premium', initData: '' } }, result)
assert.equal(result.statusCode, 401)

result = response()
await handler({ method: 'POST', body: { query: 'Telegram Premium', initData: 'auth_date=1&hash=bad' } }, result)
assert.equal(result.statusCode, 401)

result = response()
await handler({ method: 'POST', body: { query: 'Telegram Premium', initData: initData() } }, result)
assert.equal(result.statusCode, 200)
assert.ok(result.body.results.length > 0)
assert.ok(result.body.results[0].source.url.startsWith('https://'))

result = response()
await handler({ method: 'POST', body: { query: '', category: 'NOT_A_CATEGORY', initData: initData() } }, result)
assert.equal(result.statusCode, 400)

const knowledge = JSON.parse(fs.readFileSync(new URL('../../data/knowledge.json', import.meta.url), 'utf8'))
const firstItem = knowledge.items[0]
const originalFetch = globalThis.fetch
let preparedPayload = null
globalThis.fetch = async (url, options) => {
  assert.match(String(url), /savePreparedInlineMessage/)
  preparedPayload = JSON.parse(options.body)
  return { ok: true, json: async () => ({ ok: true, result: { id: 'prepared-test-id', expiration_date: Math.floor(Date.now() / 1000) + 3600 } }) }
}
try {
  result = response()
  await handler({ method: 'POST', body: { action: 'prepare-share', itemId: String(firstItem.id), initData: initData() } }, result)
  assert.equal(result.statusCode, 200)
  assert.equal(result.body.prepared_message_id, 'prepared-test-id')
  assert.equal(preparedPayload.user_id, 12345)
  assert.equal(preparedPayload.allow_user_chats, true)
  assert.equal(preparedPayload.allow_bot_chats, true)
  assert.equal(preparedPayload.allow_group_chats, true)
  assert.equal(preparedPayload.allow_channel_chats, true)
  assert.equal(preparedPayload.result.type, 'article')
  assert.ok(preparedPayload.result.input_message_content.rich_message.html.includes('Source:'))
} finally {
  globalThis.fetch = originalFetch
}

const html = fs.readFileSync(new URL('../../miniapp/index.html', import.meta.url), 'utf8')
const app = fs.readFileSync(new URL('../../miniapp/src/App.tsx', import.meta.url), 'utf8')
const main = fs.readFileSync(new URL('../../miniapp/src/main.tsx', import.meta.url), 'utf8')
const css = fs.readFileSync(new URL('../../miniapp/src/app.css', import.meta.url), 'utf8')
const api = fs.readFileSync(new URL('../../api/miniapp.js', import.meta.url), 'utf8')
const sanitizer = fs.readFileSync(new URL('../../miniapp/src/lib/sanitize.ts', import.meta.url), 'utf8')

assert.match(html, /src="\/src\/main\.tsx"/)
assert.doesNotMatch(html, /telegram-web-app\.js/)
assert.match(main, /@tma\.js\/sdk-react/)
assert.match(main, /safeInit\(\)/)
assert.match(main, /miniApp\.ready\(\)/)
assert.match(main, /viewport\.mount\(\)/)
assert.match(main, /backButton\.mount\(\)/)
assert.match(app, /backButton\.onClick\(goBack\)/)
assert.match(app, /backButton\.show\(\)/)
assert.match(app, /backButton\.hide\(\)/)
assert.match(app, /switchInlineQuery\(question/)
assert.match(app, /safeShareMessage/)
assert.match(app, /prepareShare\(/)
assert.match(app, /sanitizeAnswer\(/)
assert.match(app, /copyTextToClipboard/)
assert.match(css, /--tg-theme-bg-color/)
assert.match(css, /--tg-theme-text-color/)
assert.match(css, /--tg-theme-link-color/)
assert.match(css, /--tg-content-safe-area-inset-bottom/)
assert.match(api, /savePreparedInlineMessage/)
assert.match(sanitizer, /noopener noreferrer/)
assert.match(sanitizer, /url\.protocol === 'https:'/)
console.log('Mini App tests passed: signed API, FAQ search, prepared sharing, React SDK setup, native Back Button and sanitized source content.')
