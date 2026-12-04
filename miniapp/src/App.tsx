import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import React from 'react'
import {
  backButton, copyTextToClipboard, hapticFeedback, isInitialized, openLink,
  openTelegramLink, retrieveRawInitData, safeShareMessage, shareMessage, switchInlineQuery,
} from '@tma.js/sdk-react'
import { AppRoot, Button, Cell, Placeholder, Section, Spinner } from '@telegram-apps/telegram-ui'
import { loadBootstrap, plainAnswer, prepareShare, searchFAQs } from './lib/api'
import { sanitizeAnswer } from './lib/sanitize'
import type { BootstrapResponse, Category, FAQItem, TelegramUser } from './lib/types'

type View = 'home' | 'categories' | 'results' | 'article' | 'profile'
type HistoryEntry = { view: View; scrollY: number }

function getDisplayUser(): TelegramUser | undefined {
  try {
    const raw = retrieveRawInitData()
    const value = new URLSearchParams(raw).get('user')
    return value ? JSON.parse(value) as TelegramUser : undefined
  } catch { return undefined }
}

function impact(): void {
  try {
    if (isInitialized() && hapticFeedback.isSupported()) hapticFeedback.impactOccurred('light')
  } catch { /* Optional Telegram capability. */ }
}

function AppContent() {
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null)
  const [view, setView] = useState<View>('home')
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [query, setQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<Category | null>(null)
  const [results, setResults] = useState<FAQItem[]>([])
  const [article, setArticle] = useState<FAQItem | null>(null)
  const [loading, setLoading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [user] = useState(getDisplayUser)
  const requestId = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const initData = useMemo(() => { try { return retrieveRawInitData() } catch { return '' } }, [])

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2300)
  }, [])

  const navigate = useCallback((next: View) => {
    setHistory((current) => [...current, { view, scrollY: window.scrollY }])
    setView(next)
    window.scrollTo({ top: 0, behavior: 'auto' })
    impact()
  }, [view])

  const goBack = useCallback(() => {
    setHistory((current) => {
      const previous = current.at(-1)
      if (!previous) return current
      setView(previous.view)
      requestAnimationFrame(() => window.scrollTo({ top: previous.scrollY, behavior: 'auto' }))
      return current.slice(0, -1)
    })
    impact()
  }, [])

  const selectTab = useCallback((next: View) => {
    setHistory([])
    setView(next)
    window.scrollTo({ top: 0, behavior: 'auto' })
    impact()
  }, [])

  useEffect(() => {
    let active = true
    void loadBootstrap().then((data) => { if (active) setBootstrap(data) })
      .catch((reason: unknown) => { if (active) notify(reason instanceof Error ? reason.message : 'The Help Desk could not load.') })
    return () => { active = false }
  }, [notify])

  useEffect(() => {
    if (!isInitialized()) return
    try {
      if (backButton.isSupported() && backButton.isMounted()) {
        if (view !== 'home' || history.length > 0) backButton.show()
        else backButton.hide()
      }
    } catch { /* Browser preview has no native Back Button. */ }
  }, [view, history.length])

  useEffect(() => {
    if (!isInitialized()) return
    return backButton.onClick(goBack)
  }, [goBack])

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current) }, [])

  async function runSearch(searchTerm: string, category: Category | null = null) {
    const normalized = searchTerm.trim()
    if (!initData) { setError('Open this Help Desk from Telegram to search official answers.'); return }
    const current = ++requestId.current
    setActiveQuery(normalized)
    setActiveCategory(category)
    setQuery(normalized)
    setResults([])
    setError('')
    setLoading(true)
    navigate('results')
    try {
      const response = await searchFAQs(initData, normalized, category?.id ?? null)
      if (requestId.current === current) setResults(response.results)
    } catch (reason) {
      if (requestId.current === current) setError(reason instanceof Error ? reason.message : 'Search is temporarily unavailable.')
    } finally {
      if (requestId.current === current) setLoading(false)
    }
  }

  function openCategory(category: Category) { void runSearch('', category) }
  function openArticle(item: FAQItem) { setArticle(item); navigate('article') }

  async function copyArticle() {
    if (!article) return
    try {
      await copyTextToClipboard(plainAnswer(article))
      notify('Answer copied')
      impact()
    } catch { notify('Copy is not available in this Telegram client') }
  }

  async function shareArticle() {
    if (!article || sharing) return
    const question = String(article.question || article.title).trim().slice(0, 240)
    setSharing(true)
    try {
      if (initData && shareMessage.isSupported()) {
        const prepared = await prepareShare(initData, String(article.id))
        const result = await safeShareMessage(prepared.prepared_message_id)
        if (result.ok) { notify('Choose a chat to share this answer'); return }
      }
      if (switchInlineQuery.isSupported()) switchInlineQuery(question, ['users', 'bots', 'groups', 'channels'])
      else {
        const source = article.source?.url || 'https://telegram.org/faq'
        openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(source) + '&text=' + encodeURIComponent(question))
      }
    } catch {
      notify('Opening the inline sharing option instead')
      try {
        if (switchInlineQuery.isSupported()) switchInlineQuery(question, ['users', 'bots', 'groups', 'channels'])
      } catch { notify('Sharing is not available in this Telegram client') }
    } finally { setSharing(false) }
  }

  function handleExternalLinks(event: React.MouseEvent<HTMLElement>) {
    const target = event.target
    if (!(target instanceof Element)) return
    const anchor = target.closest<HTMLAnchorElement>('a[data-external-link]')
    if (!anchor) return
    event.preventDefault()
    try {
      const url = new URL(anchor.href)
      if (!['https:', 'http:'].includes(url.protocol)) return
      if (/^https:\/\/(t\.me|telegram\.me|telegram\.dog)(\/|$)/i.test(url.href)) openTelegramLink(url.href)
      else openLink(url.href, { tryInstantView: true })
    } catch { /* Invalid links stay non-navigable. */ }
  }

  const categories = bootstrap?.categories ?? []
  return (
    <AppRoot>
      <div className="app-shell" onClick={handleExternalLinks}>
        <header className="topbar">
          <button className="brand" onClick={() => selectTab('home')} aria-label="Help Desk home"><span className="brand-icon">✦</span><span>Help Desk</span></button>
          <button className="profile-trigger" onClick={() => selectTab('profile')} aria-label="Open profile">
            {user?.photo_url ? <img src={user.photo_url} alt="" /> : <span>{user?.first_name?.slice(0, 1) || 'T'}</span>}
          </button>
        </header>

        {view === 'home' && <main className="page">
          <section className="hero">
            <span className="eyebrow">TELEGRAM KNOWLEDGE BASE</span>
            <h1>What can we help you find?</h1>
            <p>Search clear answers from official Telegram sources.</p>
            <form className="search-box" onSubmit={(event) => { event.preventDefault(); void runSearch(query) }}>
              <span aria-hidden="true">⌕</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search Telegram help…" aria-label="Search Telegram help" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search">×</button>}
              <Button size="m" onClick={() => void runSearch(query)}>Search</Button>
            </form>
            {!initData && <p className="session-note">Search is available when opened from @TeleFQBot in Telegram.</p>}
          </section>
          <Section header="Browse topics" footer="Choose a topic to explore related answers.">
            <div className="category-grid">
              {categories.slice(0, 8).map((category) => <button className="category-tile" key={category.id} onClick={() => openCategory(category)}>
                <span className="category-symbol">{category.id === 'BOT_API' ? '⌘' : category.id === 'USER_HELP' ? 'ⓘ' : category.id === 'PAYMENTS' ? '◇' : '✳'}</span>
                <span className="category-name">{category.title}</span><span className="category-count">{category.count} articles</span>
              </button>)}
            </div>
            <Button mode="plain" size="m" stretched onClick={() => selectTab('categories')}>View all topics</Button>
          </Section>
          <div className="stats-row">
            <div><strong>{bootstrap?.total ?? '—'}</strong><span>Indexed answers</span></div>
            <div><strong>{categories.length || '—'}</strong><span>Topics</span></div>
            <div><strong>Official</strong><span>Source-based</span></div>
          </div>
        </main>}

        {view === 'categories' && <main className="page">
          <PageHeading title="Browse topics" subtitle="Explore answers grouped by Telegram topic." />
          <Section>{categories.map((category) => <Cell key={category.id} subtitle={category.description} after={<span className="cell-count">{category.count}</span>} onClick={() => openCategory(category)}>{category.title}</Cell>)}</Section>
        </main>}

        {view === 'results' && <main className="page">
          <PageHeading title={activeCategory?.title ?? 'Search results'} subtitle={activeQuery ? 'Results for “' + activeQuery + '”' : 'Browse matching official answers.'} />
          <div className="results-toolbar"><span>{loading ? 'Searching…' : results.length + ' results'}</span><button onClick={() => selectTab('home')}>New search</button></div>
          {loading ? <div className="loading-state"><Spinner size="l" /><span>Finding relevant answers</span></div> :
            error ? <Placeholder header="Search unavailable" description={error}><Button onClick={() => void runSearch(activeQuery, activeCategory)}>Try again</Button></Placeholder> :
            results.length ? <Section>{results.map((item) => <button className="result-card" key={item.id} onClick={() => openArticle(item)}>
              <span className="result-category">{item.category.replaceAll('_', ' ')}</span>
              <strong>{item.question || item.title}</strong>
              <span className="result-excerpt">{item.answer.replace(/\s+/g, ' ').slice(0, 150)}</span>
              <span className="result-source">{item.source?.title || 'Official Telegram source'} <span>›</span></span>
            </button>)}</Section> :
            <Placeholder header="No answers found" description="Try a shorter or more specific question, or browse a topic." />}
        </main>}

        {view === 'article' && article && <main className="page article-page">
          <div className="article-actions"><Button mode="plain" size="s" onClick={goBack}>‹ Back</Button>
            <div><Button mode="plain" size="s" onClick={() => void copyArticle()}>Copy</Button><Button size="s" onClick={() => void shareArticle()} disabled={sharing}>{sharing ? 'Preparing…' : 'Share'}</Button></div>
          </div>
          <span className="eyebrow">{article.category.replaceAll('_', ' ')}</span>
          <h1 className="article-title">{article.question || article.title}</h1>
          <article className="answer-content" dangerouslySetInnerHTML={{ __html: sanitizeAnswer(article.answer_html || '<p>' + escapeHtml(article.answer || 'No answer text is available.') + '</p>') }} />
          {article.source?.url && <a className="source-link" href={article.source.url} data-external-link="true"><span>↗</span><span><strong>{article.source.title || 'Official source'}</strong><small>Open original Telegram documentation</small></span></a>}
        </main>}

        {view === 'profile' && <main className="page">
          <PageHeading title="Profile" subtitle="Your Telegram Help Desk session." />
          <Section>
            <div className="user-card"><div className="user-avatar">{user?.photo_url ? <img src={user.photo_url} alt="" /> : user?.first_name?.slice(0, 1) || 'T'}</div>
              <div><strong>{user?.first_name ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Telegram user'}</strong><span>{user?.username ? '@' + user.username : 'Opened in Telegram'}</span></div></div>
            <Cell subtitle="Official Telegram documentation and help">Knowledge source</Cell>
            <Cell subtitle={(bootstrap?.total ?? '—') + ' indexed entries'}>Knowledge base</Cell>
            <Cell subtitle={'Version ' + (bootstrap?.version ?? '—')}>App version</Cell>
          </Section>
          <div className="about-note">Answers are linked to their original sources. Your Telegram identity is used only to validate search and prepare sharing.</div>
        </main>}

        {view !== 'article' && <nav className="bottom-nav" aria-label="Main navigation">
          <NavItem active={view === 'home' || view === 'results'} label="Home" symbol="⌂" onClick={() => selectTab('home')} />
          <NavItem active={view === 'categories'} label="Topics" symbol="▦" onClick={() => selectTab('categories')} />
          <NavItem active={view === 'profile'} label="Profile" symbol="◉" onClick={() => selectTab('profile')} />
        </nav>}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </AppRoot>
  )
}

function PageHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="page-heading"><h1>{title}</h1><p>{subtitle}</p></div>
}
function NavItem({ active, label, symbol, onClick }: { active: boolean; label: string; symbol: string; onClick: () => void }) {
  return <button className={active ? 'nav-item active' : 'nav-item'} onClick={onClick}><span>{symbol}</span><small>{label}</small></button>
}
function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export function App() { return <AppContent /> }
