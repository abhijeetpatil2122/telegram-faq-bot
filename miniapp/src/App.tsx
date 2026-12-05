import { useCallback, useEffect, useRef, useState } from 'react'
import React from 'react'
import {
  ArrowRight, ArrowUpRight, BookOpen, Bot, Check, ChevronRight, CircleHelp,
  Copy, CreditCard, Globe2, LoaderCircle, MessageCircle, Search,
  SearchX, Share2, ShieldCheck, Sparkles, UserRound, X,
} from 'lucide-react'
import {
  backButton, copyTextToClipboard, hapticFeedback, isInitialized, openLink,
  openTelegramLink, retrieveRawInitData, safeShareMessage, shareMessage, switchInlineQuery,
} from '@tma.js/sdk-react'
import { loadBootstrap, plainAnswer, prepareShare, searchFAQs } from './lib/api'
import { sanitizeAnswer } from './lib/sanitize'
import type { BootstrapResponse, Category, FAQItem, TelegramUser } from './lib/types'

type View = 'home' | 'topics' | 'results' | 'article' | 'profile'
type HistoryEntry = { view: View; scrollY: number }

function getSession() {
  try {
    const raw = retrieveRawInitData() ?? ''
    const user = new URLSearchParams(raw).get('user')
    return { raw, user: user ? JSON.parse(user) as TelegramUser : undefined }
  } catch {
    return { raw: '', user: undefined }
  }
}

function vibrate(style: 'light' | 'medium' = 'light') {
  try {
    if (isInitialized() && hapticFeedback.isSupported()) hapticFeedback.impactOccurred(style)
  } catch { /* Haptics are optional. */ }
}

function IconBadge({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <span className={`icon-badge ${className}`}>{children}</span>
}

function badgeTone(index: number) {
  return `badge-tone-${index % 6}`
}

function LoadingSpinner({ size = 17 }: { size?: number }) {
  return <LoaderCircle className="spinner" size={size} aria-hidden="true" />
}

function HeroArt({ kind }: { kind: 'home' | 'topics' | 'results' | 'article' | 'profile' }) {
  const icon = {
    home: <Search size={30} strokeWidth={1.8} />,
    topics: <BookOpen size={30} strokeWidth={1.8} />,
    results: <MessageCircle size={30} strokeWidth={1.8} />,
    article: <CircleHelp size={30} strokeWidth={1.8} />,
    profile: <UserRound size={30} strokeWidth={1.8} />,
  }[kind]
  return (
    <div className={`hero-art hero-art-${kind}`} aria-hidden="true">
      <span className="art-orbit art-orbit-a" />
      <span className="art-orbit art-orbit-b" />
      <span className="art-spark art-spark-a"><Sparkles size={14} /></span>
      <span className="art-spark art-spark-b"><span /></span>
      <span className="art-card art-card-main">{icon}</span>
      <span className="art-card art-card-mini"><Check size={15} /></span>
      <span className="art-card art-card-line"><i /><i /><i /></span>
    </div>
  )
}

function PageHero({ kind, kicker, title, subtitle }: {
  kind: 'home' | 'topics' | 'results' | 'article' | 'profile'
  kicker: string
  title: React.ReactNode
  subtitle: string
}) {
  return (
    <section className={`page-hero page-hero-${kind}`}>
      <div className="page-hero-copy">
        <span className="eyebrow">{kicker}</span>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <HeroArt kind={kind} />
    </section>
  )
}

function getCategoryIcon(id: string) {
  const key = id.toUpperCase()
  if (key.includes('BOT') || key.includes('API')) return <Bot size={19} />
  if (key.includes('PAY') || key.includes('PREMIUM')) return <CreditCard size={19} />
  if (key.includes('PRIVACY') || key.includes('SECURITY')) return <ShieldCheck size={19} />
  if (key.includes('ACCOUNT') || key.includes('USER')) return <UserRound size={19} />
  if (key.includes('WEB') || key.includes('GLOBAL')) return <Globe2 size={19} />
  return <BookOpen size={19} />
}

function getDisplayName(user?: TelegramUser) {
  return user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Telegram user'
}

function AppContent() {
  const [session] = useState(getSession)
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null)
  const [view, setView] = useState<View>('home')
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const historyRef = useRef<HistoryEntry[]>([])
  const viewRef = useRef<View>('home')
  const [query, setQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<Category | null>(null)
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)
  const [results, setResults] = useState<FAQItem[]>([])
  const [article, setArticle] = useState<FAQItem | null>(null)
  const [searching, setSearching] = useState(false)
  const [busyAction, setBusyAction] = useState<'copy' | 'share' | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const requestId = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const user = session.user
  const initData = session.raw

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2200)
  }, [])

  const setScreen = useCallback((next: View) => {
    viewRef.current = next
    setView(next)
  }, [])

  const navigate = useCallback((next: View) => {
    historyRef.current = [...historyRef.current, { view: viewRef.current, scrollY: window.scrollY }]
    setHistory(historyRef.current)
    setScreen(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
    vibrate()
  }, [setScreen])

  const goBack = useCallback(() => {
    const previous = historyRef.current.pop()
    setHistory([...historyRef.current])
    setScreen(previous?.view ?? 'home')
    requestAnimationFrame(() => window.scrollTo({ top: previous?.scrollY ?? 0, behavior: 'instant' }))
    vibrate()
  }, [setScreen])

  const goHome = useCallback(() => {
    historyRef.current = []
    setHistory([])
    setScreen('home')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [setScreen])

  useEffect(() => {
    let active = true
    void loadBootstrap()
      .then((data) => { if (active) setBootstrap(data) })
      .catch((reason: unknown) => {
        if (active) notify(reason instanceof Error ? reason.message : 'The Help Desk could not load.')
      })
    return () => { active = false }
  }, [notify])

  useEffect(() => {
    if (!isInitialized() || !backButton.isSupported() || !backButton.isMounted()) return
    try {
      if (view !== 'home' || history.length > 0) backButton.show()
      else backButton.hide()
    } catch (reason) { console.warn('Telegram Back Button state could not be updated:', reason) }
  }, [view, history.length])

  useEffect(() => {
    if (!isInitialized()) return
    return backButton.onClick(() => {
      const previous = historyRef.current.pop()
      setHistory([...historyRef.current])
      setScreen(previous?.view ?? 'home')
      requestAnimationFrame(() => window.scrollTo({ top: previous?.scrollY ?? 0, behavior: 'instant' }))
      vibrate()
    })
  }, [setScreen])

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current) }, [])

  async function runSearch(searchTerm: string, category: Category | null = null) {
    if (searching) return
    if (!initData) {
      setError('Open this app from @TeleFQBot in Telegram to search.')
      notify('Open from Telegram to continue')
      return
    }
    const normalized = searchTerm.trim()
    const current = ++requestId.current
    setActiveQuery(normalized)
    setActiveCategory(category)
    setSelectedCategoryId(category?.id ?? null)
    setQuery(normalized)
    setResults([])
    setError('')
    setSearching(true)
    navigate('results')
    try {
      const response = await searchFAQs(initData, normalized, category?.id ?? null)
      if (requestId.current === current) setResults(response.results)
    } catch (reason) {
      if (requestId.current === current) setError(reason instanceof Error ? reason.message : 'Search is temporarily unavailable.')
    } finally {
      if (requestId.current === current) setSearching(false)
    }
  }

  function openArticle(item: FAQItem) {
    setArticle(item)
    navigate('article')
  }

  async function copyArticle() {
    if (!article || busyAction) return
    setBusyAction('copy')
    try {
      await copyTextToClipboard(plainAnswer(article))
      notify('Answer copied')
      vibrate()
    } catch {
      notify('Copy is unavailable in this Telegram client')
    } finally {
      setBusyAction(null)
    }
  }

  async function shareArticle() {
    if (!article || busyAction) return
    const question = String(article.question || article.title).trim().slice(0, 240)
    setBusyAction('share')
    try {
      if (initData && shareMessage.isSupported()) {
        const prepared = await prepareShare(initData, String(article.id))
        const shared = await safeShareMessage(prepared.prepared_message_id)
        if (shared.ok) {
          notify('Answer shared')
          return
        }
      }
      if (switchInlineQuery.isSupported()) {
        switchInlineQuery(question, ['users', 'bots', 'groups', 'channels'])
      } else {
        const source = article.source?.url || 'https://telegram.org/faq'
        openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(source) + '&text=' + encodeURIComponent(question))
      }
    } catch {
      notify('Sharing could not be opened')
    } finally {
      setBusyAction(null)
    }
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
    } catch { /* Invalid URLs remain inert. */ }
  }

  const categories = bootstrap?.categories ?? []
  const pageTitle = activeCategory?.title ?? (activeQuery ? 'Search results' : 'Browse answers')

  return (
    <div className="app-shell" onClick={handleExternalLinks}>
      <header className="topbar">
        <button className="brand-mark" onClick={goHome} aria-label="Help Desk home">
          <span className="brand-glyph">?</span>
          <span className="brand-name">Help Desk</span>
        </button>
        <button className="profile-trigger" onClick={() => navigate('profile')} aria-label="Open Telegram profile">
          {user?.photo_url ? <img src={user.photo_url} alt="" /> : <span>{user?.first_name?.slice(0, 1) || <UserRound size={19} />}</span>}
        </button>
      </header>

      {view === 'home' && <main className="page page-home">
        <PageHero kind="home" kicker="TELEGRAM HELP" title={<>Find the answer.<br /><em>Keep moving.</em></>} subtitle="Clear answers to the things you want to do on Telegram." />
        <section className="search-surface">
          <form className="search-form" onSubmit={(event) => { event.preventDefault(); void runSearch(query) }}>
            <Search className="search-icon" size={21} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search anything…" aria-label="Search Telegram help" />
            {query && <button className="clear-query" type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={17} /></button>}
            <button className="search-submit pill-button" type="submit" disabled={searching || !query.trim()}>
              {searching ? <LoadingSpinner /> : <>Search <ArrowRight size={16} /></>}
            </button>
          </form>
          {!initData && <p className="inline-note">Open from @TeleFQBot to search and share answers.</p>}
        </section>

        <section className="section-block">
          <div className="section-heading"><div><span className="eyebrow">EXPLORE</span><h2>Browse topics</h2></div></div>
          <div className="topic-grid">
            {categories.map((category, index) => (
              <button className="topic-card pressable" key={category.id} onClick={() => void runSearch('', category)} disabled={searching}>
                <IconBadge className={badgeTone(index)}>{getCategoryIcon(category.id)}</IconBadge>
                <span className="topic-card-title">{category.title}</span>
                <span className="topic-card-meta">{category.count} {category.count === 1 ? 'answer' : 'answers'}</span>
                <ChevronRight className="topic-arrow" size={17} />
              </button>
            ))}
          </div>
        </section>

        <section className="surface compact-stat">
          <div className="stat-number">{bootstrap?.total?.toLocaleString() ?? '—'}</div>
          <div className="stat-copy"><strong>Answers ready to explore</strong><span>{categories.length} topics · one simple place</span></div>
          <IconBadge className="badge-tone-3"><BookOpen size={20} /></IconBadge>
        </section>
      </main>}

      {view === 'topics' && <main className="page">
        <PageHero kind="topics" kicker="EXPLORE" title={<>Topics, all<br /><em>in one place.</em></>} subtitle="Choose a subject and find the answer you're looking for." />
        <section className="surface topic-list">
          {categories.map((category, index) => (
            <button className="topic-row pressable" key={category.id} onClick={() => void runSearch('', category)} disabled={searching}>
              <IconBadge className={badgeTone(index)}>{selectedCategoryId === category.id && searching ? <LoadingSpinner /> : getCategoryIcon(category.id)}</IconBadge>
              <span className="topic-row-copy"><strong>{category.title}</strong><small>{category.description}</small></span>
              <span className="topic-row-count">{category.count}</span>
              <ChevronRight size={17} className="row-chevron" />
            </button>
          ))}
        </section>
      </main>}

      {view === 'results' && <main className="page">
        <PageHero kind="results" kicker={activeCategory ? 'TOPIC' : 'SEARCH'} title={<>{pageTitle.split(' ')[0]}<br /><em>{pageTitle.split(' ').slice(1).join(' ') || 'answers.'}</em></>} subtitle={activeQuery ? `Matches for “${activeQuery}”` : activeCategory?.description || 'A few useful places to start.'} />
        <div className="results-meta"><span>{searching ? 'Searching' : `${results.length} ${results.length === 1 ? 'answer' : 'answers'}`}</span><button className="new-search-action" onClick={() => navigate('home')} aria-label="New search"><IconBadge className="badge-tone-muted"><Search size={16} /></IconBadge></button></div>
        {searching ? (
          <section className="surface loading-panel"><LoadingSpinner size={25} /><strong>Finding your answers</strong><span>Just a moment</span></section>
        ) : error ? (
          <section className="surface empty-panel"><IconBadge className="badge-tone-5"><SearchX size={22} /></IconBadge><h2>Couldn't search right now</h2><p>{error}</p><button className="pill-button" onClick={() => void runSearch(activeQuery, activeCategory)}>Try again <ArrowRight size={16} /></button></section>
        ) : results.length ? (
          <div className="result-stack">
            {results.map((item, index) => (
              <section className="surface result-card" key={item.id}><button className="result-row pressable" onClick={() => openArticle(item)}>
                <span className="result-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="result-copy"><strong>{item.question || item.title}</strong><small>{item.answer.replace(/\s+/g, ' ').slice(0, 132)}{item.answer.length > 132 ? '…' : ''}</small></span>
                <ChevronRight size={18} className="row-chevron" />
              </button></section>
            ))}
          </div>
        ) : (
          <section className="surface empty-panel"><IconBadge><SearchX size={22} /></IconBadge><h2>No matching answers</h2><p>Try a shorter phrase or choose a different topic.</p><button className="pill-button" onClick={() => navigate('topics')}>Browse topics <ArrowRight size={16} /></button></section>
        )}
      </main>}

      {view === 'article' && article && <main className="page page-article">
        <PageHero kind="article" kicker={article.category.replaceAll('_', ' ')} title={<>Let's get<br /><em>that sorted.</em></>} subtitle="" />
        <div className="article-actions" aria-label="Answer actions">
          <p className="article-question">{article.question || article.title}</p>
          <div className="article-action-buttons">
            <button className="round-action" onClick={() => void copyArticle()} disabled={busyAction !== null} aria-label="Copy answer" title="Copy answer">
              {busyAction === 'copy' ? <LoadingSpinner /> : <Copy size={18} />}
            </button>
            <button className="round-action" onClick={() => void shareArticle()} disabled={busyAction !== null} aria-label="Share answer" title="Share answer">
              {busyAction === 'share' ? <LoadingSpinner /> : <Share2 size={18} />}
            </button>
          </div>
        </div>
        <article className="surface answer-card" dangerouslySetInnerHTML={{ __html: sanitizeAnswer(article.answer_html || '<p>' + escapeHtml(article.answer || 'No answer text is available.') + '</p>') }} />
        {article.source?.url && <a className="surface source-card" href={article.source.url} data-external-link="true">
          <IconBadge className="badge-tone-2"><Globe2 size={18} /></IconBadge><span><strong>{article.source.title || 'Read more'}</strong><small>Open the original page</small></span><ArrowUpRight size={18} />
        </a>}
      </main>}

      {view === 'profile' && <main className="page">
        <PageHero kind="profile" kicker="YOUR SPACE" title={<>Your Telegram<br /><em>profile.</em></>} subtitle="A little detail about this Help Desk session." />
        <section className="surface profile-card">
          <div className="profile-avatar">
            {user?.photo_url ? <img src={user.photo_url} alt="" /> : <span>{user?.first_name?.slice(0, 1) || <UserRound size={25} />}</span>}
          </div>
          <div className="profile-details"><strong>{getDisplayName(user)}</strong><span>{user?.username ? '@' + user.username : 'Telegram account'}</span></div>
          <span className="profile-check badge-tone-1"><Check size={16} /></span>
        </section>
        <section className="surface profile-info">
          <div className="info-row"><span>Help Desk</span><strong>TeleFQBot</strong></div>
          <div className="info-row"><span>Answers</span><strong>{bootstrap?.total?.toLocaleString() ?? '—'}</strong></div>
          <div className="info-row"><span>Topics</span><strong>{bootstrap?.categories.length ?? '—'}</strong></div>
          <div className="info-row"><span>Version</span><strong>{bootstrap?.version ?? '—'}</strong></div>
        </section>
      </main>}

      {toast && <div className="toast" role="status"><Check size={15} />{toast}</div>}
    </div>
  )
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function App() { return <AppContent /> }
