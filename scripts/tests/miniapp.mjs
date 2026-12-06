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

const knowledge = JSON.parse(fs.readFileSync(new URL('../../data/knowledge.json', import.meta.url), 'utf8'))
const firstItem = knowledge.items[0]

result = response()
await handler({ method: 'POST', body: { query: '', category: 'NOT_A_CATEGORY', initData: initData() } }, result)
assert.equal(result.statusCode, 400)

result = response()
await handler({ method: 'POST', body: { action: 'get-item', itemId: String(firstItem?.id ?? ''), initData: initData() } }, result)
assert.equal(result.statusCode, 200)
assert.equal(result.body.item.id, String(firstItem.id))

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
  assert.match(preparedPayload.result.input_message_content.rich_message.html, /startapp=q_/)
  assert.match(preparedPayload.result.input_message_content.rich_message.html, /Open in Help Desk/)
} finally {
  globalThis.fetch = originalFetch
}

const html = fs.readFileSync(new URL('../../miniapp/index.html', import.meta.url), 'utf8')
const app = fs.readFileSync(new URL('../../miniapp/src/App.tsx', import.meta.url), 'utf8')
const main = fs.readFileSync(new URL('../../miniapp/src/main.tsx', import.meta.url), 'utf8')
const css = fs.readFileSync(new URL('../../miniapp/src/app.css', import.meta.url), 'utf8')
const packageJson = fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
const api = fs.readFileSync(new URL('../../api/miniapp.js', import.meta.url), 'utf8')
const sanitizer = fs.readFileSync(new URL('../../miniapp/src/lib/sanitize.ts', import.meta.url), 'utf8')

assert.match(html, /src="\/src\/main\.tsx"/)
assert.doesNotMatch(html, /telegram-web-app\.js/)
assert.match(main, /@tma\.js\/sdk-react/)
assert.match(main, /safeInit\(\)/)
assert.match(main, /miniApp\.mount\(\)/)
assert.match(main, /miniApp\.ready\(\)/)
assert.match(main, /setBgColor\('secondary_bg_color'\)/)
assert.match(main, /viewport\.safeMount\(/)
assert.match(main, /viewport\.safeRequestFullscreen\(/)
assert.match(main, /backButton\.mount\(\)/)
assert.match(main, /settingsButton\.mount\(\)/)
assert.match(main, /settingsButton\.show\(\)/)
assert.match(app, /backButton\.onClick\(/)
assert.match(app, /backButton\.show\(\)/)
assert.match(app, /backButton\.hide\(\)/)
assert.match(app, /settingsButton\.onClick\(\(\) => navigate\('profile'\)\)/)
assert.doesNotMatch(app, /bottom-nav|NavItem|<button[^>]*>[^<]*Back/i)
assert.match(app, /retrieveLaunchParams/)
assert.match(app, /startParam\.startsWith\('t_'\)/)
assert.match(app, /startParam\.startsWith\('q_'\)/)
assert.match(app, /getFAQItem\(/)
assert.doesNotMatch(app, /copyArticleLink|copyTopicLink|topic-share-action|miniAppDeepLink/)
assert.doesNotMatch(app, /Copy question link|Link2/)
assert.match(app, /safeShareMessage/)
assert.match(app, /prepareShare\(/)
assert.doesNotMatch(app, /switchInlineQuery/)
assert.match(app, /if \(!shared\.ok\) \{[\s\S]*?return/)
assert.match(app, /notify\('Sharing cancelled'\)/)
assert.match(app, /sanitizeAnswer\(/)
assert.match(app, /copyTextToClipboard/)
assert.doesNotMatch(app.slice(app.indexOf('async function copyArticle()'), app.indexOf('async function shareArticle()')), /notify\(/)
assert.match(app, /disabled=\{busyAction !== null\}/)
assert.match(app, /<TgsAnimation/)
assert.match(app, /TgsAnimation kind="not-found"/)
assert.match(app, /navigate\('not-found'\)/)
assert.match(app, /copyTopicLink\(category\)/)
assert.match(app, /startapp=t_\$\{category\.id\}/)
assert.match(app, /copiedTopicId === category\.id \? <Check/)
assert.doesNotMatch(app, /notify\('This question link could not be opened'\)|notify\('This question is no longer available'\)/)
assert.doesNotMatch(app, /function HeroArt|<HeroArt/)
assert.match(app, /new DecompressionStream\('gzip'\)/)
assert.match(app, /lottie\.loadAnimation/)
assert.match(app, /categories\.map\(\(category, index\)/)
assert.doesNotMatch(app, /categories\.slice\(0, 4\)/)
assert.doesNotMatch(app, />See all/)
assert.match(app, /result-stack/)
assert.match(app, /topicBadgeStyle\(index\)/)
assert.match(app, /TOPIC_BADGE_HUES = \[214, 272, 336, 25, 184, 48, 302, 145, 0, 235, 65, 190\]/)
assert.match(app, /--badge-hue/)
const topicIconMap = app.match(/function getCategoryIcon\(id: string\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
const topicIconNames = [...topicIconMap.split('return icons')[0].matchAll(/<([A-Z][A-Za-z0-9]+) size=\{19\} \/>/g)].map((match) => match[1])
assert.equal(topicIconNames.length, 19, 'Every FAQ topic must have an explicit icon')
assert.equal(new Set(topicIconNames).size, 19, 'FAQ topic icons must all be distinct')
assert.match(topicIconMap, /USER_HELP: <CircleHelp/)
assert.match(topicIconMap, /ACCOUNT: <UserRound/)
assert.match(topicIconMap, /CHANNELS: <RadioTower/)
assert.match(app, /article-question/)
assert.match(app, /className="article-toolbar"/)
assert.match(app, /copied \? <Check size=\{18\}/)
assert.match(app, /setCopied\(true\)/)
assert.match(app, /highlightQuery\(item\.question \|\| item\.title, activeQuery\)/)
assert.match(app, /className="search-highlight"/)
assert.match(app, /onClick=\{goHome\} aria-label="New search"/)
assert.match(app, /className="badge-developer"/)
assert.match(app, /className="badge-channel"/)
assert.match(app, /className="badge-bot"/)
assert.match(app, /https:\/\/t\.me\/TeleFQBot/)
assert.match(app, /@TeleFQBot/)
assert.match(app, /className="badge-answers"/)
assert.match(app, /className="badge-topics"/)
assert.match(app, /className="badge-version"/)
assert.match(app, /https:\/\/t\.me\/ReligiousKid/)
assert.match(app, /https:\/\/t\.me\/ParadoxBackup/)
assert.match(app, /String\(user\.id\)/)
assert.doesNotMatch(app, /user\?\.id\?\.toLocaleString/)
assert.doesNotMatch(app, /profile-check|badge-tone-/)
assert.match(app, /aria-label="Share answer"/)
assert.match(app, /article-question/)
assert.match(app, /subtitle=""/)
assert.doesNotMatch(app, /className="surface search-surface"/)
assert.doesNotMatch(app, /Was this the answer\?|Keep it handy or pass it along\.|>Share</)
assert.match(css, /font-family: Inter/)
assert.match(css, /--tg-theme-secondary-bg-color/)
assert.match(css, /--tg-theme-hint-color/)
assert.match(css, /--tg-theme-text-color/)
assert.match(css, /--tg-theme-link-color/)
assert.match(css, /--tg-theme-accent-text-color/)
assert.match(css, /--tg-theme-section-header-text-color/)
assert.match(css, /--tg-theme-destructive-text-color/)
assert.match(css, /\.topic-badge \{ --badge-bg: hsl\(var\(--badge-hue/)
assert.match(css, /\.topic-card-wrap/)
assert.match(css, /\.topic-copy-action/)
assert.match(css, /\.topic-card > \.topic-arrow \{[^}]*color: var\(--hint\)/)
assert.match(css, /\.page-not-found/)
assert.match(css, /\.not-found-content/)
assert.match(css, /\.search-highlight/)
assert.match(css, /\.article-toolbar/)
assert.match(css, /\.info-row-link/)
assert.match(css, /\.badge-topics \{ --badge-bg: #db2777; \}/)
assert.match(css, /\.badge-developer/)
assert.match(css, /\.badge-channel/)
assert.match(css, /\.badge-bot/)
assert.match(css, /\.badge-answers/)
assert.match(css, /\.badge-topics/)
assert.match(css, /\.badge-version/)
assert.match(css, /\.tgs-animation-stage/)
assert.match(css, /font-size: clamp\(21px, 5\.4vw, 24px\)/)
assert.match(css, /border-radius: 999px; background: var\(--surface\)/)
assert.match(css, /\.article-question \{[^}]*color: var\(--hint\)/)
assert.match(css, /\.article-actions \{[^}]*width: fit-content[^}]*border-radius: 23px/)
assert.match(css, /\.badge-muted \{ --badge-bg: var\(--surface\); color: var\(--hint\); \}/)
assert.match(css, /\.new-search-action \.icon-badge \{[^}]*border: 1px solid var\(--surface-line\)[^}]*border-radius: 14px[^}]*color: var\(--hint\)[^}]*background: var\(--surface\)/)
assert.match(css, /result-stack/)
assert.match(css, /--tg-viewport-content-safe-area-inset-bottom/)
assert.match(css, /tap-ripple/)
assert.match(css, /--cream: #/)
assert.doesNotMatch(css, /linear-gradient|radial-gradient/)
assert.doesNotMatch(packageJson, /telegram-ui/)
assert.match(packageJson, /@fontsource\/inter/)
assert.match(packageJson, /lucide-react/)
assert.equal(JSON.parse(packageJson).dependencies['lottie-web'], '^5.13.0')
assert.match(api, /savePreparedInlineMessage/)
assert.match(api, /body\.action==='get-item'/)
assert.match(api, /startapp=q_/)
assert.match(sanitizer, /noopener noreferrer/)
assert.match(sanitizer, /url\.protocol === 'https:'/)
for (const asset of ['home.tgs', 'topics.tgs', 'results.tgs', 'articles.tgs', 'profile.tgs']) {
  assert.ok(fs.existsSync(new URL('../../miniapp/public/animations/' + asset, import.meta.url)), 'Missing TGS animation: ' + asset)
}
assert.match(app, /className="article-question"/)
assert.match(app, /<div className="article-toolbar">[\s\S]*?<p className="article-question">[\s\S]*?<div className="article-actions" aria-label="Answer actions">[\s\S]*?<button/)
assert.doesNotMatch(app.slice(app.indexOf('<div className="article-actions"'), app.indexOf('<article className="surface answer-card"')), /article-question/)
console.log('Mini App tests passed: signed API, FAQ search, cancel-safe sharing, TGS animations, unique badges, profile details, SDK lifecycle, fullscreen and native Back Button.')
