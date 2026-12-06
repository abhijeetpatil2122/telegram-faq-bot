import { useCallback, useEffect, useRef, useState } from 'react'
import React from 'react'
import {
  ArrowRight, ArrowUpRight, BookImage, BookOpen, Bot, BriefcaseBusiness, Check,
  ChevronRight, CircleHelp, Code2, Copy, Crown, Gift, Globe2, Headset, Images, Info,
  Layers, LifeBuoy, LoaderCircle, LockKeyhole, Megaphone, MessageCircle,
  Network, Newspaper, PhoneCall, RadioTower, Scale, Search, SearchX, Send,
  Share2, ShieldAlert, ShieldCheck, Star, UserRound, UsersRound, X,
} from 'lucide-react'
import {
  backButton, copyTextToClipboard, hapticFeedback, isInitialized, openLink,
  openTelegramLink, retrieveLaunchParams, retrieveRawInitData, safeShareMessage, settingsButton, shareMessage,
} from '@tma.js/sdk-react'
import { getFAQItem, loadBootstrap, plainAnswer, prepareShare, searchFAQs } from './lib/api'
import { sanitizeAnswer } from './lib/sanitize'
import type { BootstrapResponse, Category, FAQItem, TelegramUser } from './lib/types'

type View = 'home' | 'topics' | 'results' | 'article' | 'profile' | 'not-found'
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

function getStartParam() {
  try {
    const value = retrieveLaunchParams().tgWebAppStartParam
    return typeof value === 'string' ? value : ''
  } catch { return '' }
}

function vibrate(style: 'light' | 'medium' = 'light') {
  try {
    if (isInitialized() && hapticFeedback.isSupported()) hapticFeedback.impactOccurred(style)
  } catch { /* Haptics are optional. */ }
}

function IconBadge({ children, className = '', style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return <span className={`icon-badge ${className}`} style={style}>{children}</span>
}

const TOPIC_BADGE_HUES = [214, 272, 336, 25, 184, 48, 302, 145, 0, 235, 65, 190]

function topicBadgeStyle(index: number): React.CSSProperties {
  const hue = TOPIC_BADGE_HUES[index % TOPIC_BADGE_HUES.length]
  return { '--badge-hue': `${hue}deg` } as React.CSSProperties
}

function LoadingSpinner({ size = 17 }: { size?: number }) {
  return <LoaderCircle className="spinner" size={size} aria-hidden="true" />
}

function TgsAnimation({ kind }: { kind: 'home' | 'topics' | 'results' | 'article' | 'profile' | 'not-found' }) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let animation: { destroy: () => void } | undefined
    let disposed = false
    const controller = new AbortController()
    const asset = kind === 'article' ? 'articles' : kind

    async function load() {
      try {
        const response = await fetch(`/animations/${asset}.tgs`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Animation request failed: ${response.status}`)
        const compressed = await response.arrayBuffer()
        if (compressed.byteLength > 1024 * 1024) throw new Error('Animation file is too large')
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))
        const animationData = await new Response(stream).json()
        if (disposed) return
        const { default: lottie } = await import('lottie-web')
        if (disposed) return
        animation = lottie.loadAnimation({
          container: container as HTMLDivElement,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData,
          rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
        })
      } catch (error) {
        if (!disposed && !(error instanceof DOMException && error.name === 'AbortError')) {
          console.warn(`The ${asset} animation could not be loaded:`, error)
        }
      }
    }

    void load()
    return () => {
      disposed = true
      controller.abort()
      animation?.destroy()
    }
  }, [kind])

  return <div className={`hero-art hero-art-${kind}`} aria-hidden="true"><div className="tgs-animation-stage" ref={containerRef} /></div>
}

function PageHero({ kind, kicker, title, subtitle }: {
  kind: 'home' | 'topics' | 'results' | 'article' | 'profile' | 'not-found'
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
      <TgsAnimation kind={kind} />
    </section>
  )
}

function getCategoryIcon(id: string) {
  const icons: Record<string, React.ReactNode> = {
    USER_HELP: <CircleHelp size={19} />,
    ACCOUNT: <UserRound size={19} />,
    SECURITY: <ShieldAlert size={19} />,
    PRIVACY: <LockKeyhole size={19} />,
    PREMIUM: <Crown size={19} />,
    CHANNELS: <RadioTower size={19} />,
    GROUPS: <UsersRound size={19} />,
    COMMUNITIES: <Network size={19} />,
    BUSINESS: <BriefcaseBusiness size={19} />,
    STARS: <Star size={19} />,
    GIFTS: <Gift size={19} />,
    MEDIA: <Images size={19} />,
    CALLS: <PhoneCall size={19} />,
    STORIES: <BookImage size={19} />,
    SEARCH: <Search size={19} />,
    BOTS: <Bot size={19} />,
    SUPPORT: <Headset size={19} />,
    LEGAL: <Scale size={19} />,
    NEWS: <Newspaper size={19} />,
  }
  return icons[id.toUpperCase()] ?? <LifeBuoy size={19} />
}

function getDisplayName(user?: TelegramUser) {
  return user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Telegram user'
}

function AppContent() {
  const [session] = useState(getSession)
  const [startParam] = useState(getStartParam)
  const launchHandled = useRef(false)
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
  const [copied, setCopied] = useState(false)
  const [copiedTopicId, setCopiedTopicId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const requestId = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const topicCopiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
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
    if (viewRef.current === next) return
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
    if (!bootstrap || !startParam || launchHandled.current) return
    launchHandled.current = true
    if (startParam.startsWith('t_')) {
      const categoryId = startParam.slice(2)
      const category = bootstrap.categories.find((entry) => entry.id === categoryId)
      if (category) void runSearch('', category)
      else notify('This topic link is no longer available')
      return
    }
    if (startParam.startsWith('q_')) {
      const itemId = startParam.slice(2)
      if (!itemId || itemId.length > 160 || !/^[A-Za-z0-9_-]+$/.test(itemId) || !initData) {
        navigate('not-found')
        return
      }
      let active = true
      void getFAQItem(initData, itemId).then((item) => {
        if (!active) return
        setArticle(item)
        setActiveCategory(bootstrap.categories.find((entry) => entry.id === item.category) ?? null)
        setActiveQuery('')
        setQuery('')
        setSelectedCategoryId(item.category)
        navigate('article')
      }).catch(() => { if (active) navigate('not-found') })
      return () => { active = false }
    }
    notify('This Help Desk link is not valid')
  }, [bootstrap, startParam, initData, navigate, notify])

  useEffect(() => {
    if (!isInitialized() || !backButton.isSupported() || !backButton.isMounted()) return
    try {
      if (view !== 'home' || history.length > 0) backButton.show()
      else backButton.hide()
    } catch (reason) { console.warn('Telegram Back Button state could not be updated:', reason) }
  }, [view, history.length])

  useEffect(() => {
    if (!isInitialized()) return
    return settingsButton.onClick(() => navigate('profile'))
  }, [navigate])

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

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
    if (topicCopiedTimer.current) clearTimeout(topicCopiedTimer.current)
  }, [])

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
      setCopied(true)
      if (copiedTimer.current) clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => setCopied(false), 1600)
      vibrate()
    } catch {
      setCopied(false)
    } finally {
      setBusyAction(null)
    }
  }

  async function copyTopicLink(category: Category) {
    try {
      await copyTextToClipboard(`https://t.me/TeleFQBot?startapp=t_${category.id}`)
      setCopiedTopicId(category.id)
      if (topicCopiedTimer.current) clearTimeout(topicCopiedTimer.current)
      topicCopiedTimer.current = setTimeout(() => setCopiedTopicId(null), 1600)
      vibrate()
    } catch {
      notify('Topic link could not be copied')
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
        if (!shared.ok) {
          notify('Sharing cancelled')
          return
        }
        notify('Answer shared')
        return
      }
      const source = article.source?.url || 'https://telegram.org/faq'
      openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(source) + '&text=' + encodeURIComponent(question))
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
              <div className="topic-card-wrap" key={category.id}>
                <button className="topic-card pressable" onClick={() => void runSearch('', category)} disabled={searching}>
                  <IconBadge className="topic-badge" style={topicBadgeStyle(index)}>{getCategoryIcon(category.id)}</IconBadge>
                  <span className="topic-card-title">{category.title}</span>
                  <span className="topic-card-meta">{category.count} {category.count === 1 ? 'answer' : 'answers'}</span>
                  <ChevronRight className="topic-arrow" size={17} />
                </button>
                <button className="topic-copy-action" type="button" onClick={(event) => { event.stopPropagation(); void copyTopicLink(category) }} aria-label={copiedTopicId === category.id ? 'Topic link copied' : `Copy ${category.title} link`} title={copiedTopicId === category.id ? 'Copied' : 'Copy topic link'}>
                  {copiedTopicId === category.id ? <Check size={15} /> : <Copy size={15} />}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="surface compact-stat">
          <div className="stat-number">{bootstrap?.total?.toLocaleString() ?? '—'}</div>
          <div className="stat-copy"><strong>Answers ready to explore</strong><span>{categories.length} topics · one simple place</span></div>
          <IconBadge className="badge-overview"><BookOpen size={20} /></IconBadge>
        </section>
      </main>}

      {view === 'topics' && <main className="page">
        <PageHero kind="topics" kicker="EXPLORE" title={<>Topics, all<br /><em>in one place.</em></>} subtitle="Choose a subject and find the answer you're looking for." />
        <section className="surface topic-list">
          {categories.map((category, index) => (
            <button className="topic-row pressable" key={category.id} onClick={() => void runSearch('', category)} disabled={searching}>
              <IconBadge className="topic-badge" style={topicBadgeStyle(index)}>{selectedCategoryId === category.id && searching ? <LoadingSpinner /> : getCategoryIcon(category.id)}</IconBadge>
              <span className="topic-row-copy"><strong>{category.title}</strong><small>{category.description}</small></span>
              <span className="topic-row-count">{category.count}</span>
              <ChevronRight size={17} className="row-chevron" />
            </button>
          ))}
        </section>
      </main>}

      {view === 'results' && <main className="page">
        <PageHero kind="results" kicker={activeCategory ? 'TOPIC' : 'SEARCH'} title={<>{pageTitle.split(' ')[0]}<br /><em>{pageTitle.split(' ').slice(1).join(' ') || 'answers.'}</em></>} subtitle={activeQuery ? `Matches for “${activeQuery}”` : activeCategory?.description || 'A few useful places to start.'} />
        <div className="results-meta"><span>{searching ? 'Searching' : `${results.length} ${results.length === 1 ? 'answer' : 'answers'}`}</span><button className="new-search-action" onClick={goHome} aria-label="New search"><IconBadge className="badge-muted"><Search size={16} /></IconBadge></button></div>
        {searching ? (
          <section className="surface loading-panel"><LoadingSpinner size={25} /><strong>Finding your answers</strong><span>Just a moment</span></section>
        ) : error ? (
          <section className="surface empty-panel"><IconBadge className="badge-error"><SearchX size={22} /></IconBadge><h2>Couldn't search right now</h2><p>{error}</p><button className="pill-button" onClick={() => void runSearch(activeQuery, activeCategory)}>Try again <ArrowRight size={16} /></button></section>
        ) : results.length ? (
          <div className="result-stack">
            {results.map((item, index) => (
              <section className="surface result-card" key={item.id}><button className="result-row pressable" onClick={() => openArticle(item)}>
                <span className="result-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="result-copy"><strong>{highlightQuery(item.question || item.title, activeQuery)}</strong><small>{item.answer.replace(/\s+/g, ' ').slice(0, 132)}{item.answer.length > 132 ? '…' : ''}</small></span>
                <ChevronRight size={18} className="row-chevron" />
              </button></section>
            ))}
          </div>
        ) : (
          <section className="surface empty-panel"><IconBadge className="badge-empty"><SearchX size={22} /></IconBadge><h2>No matching answers</h2><p>Try a shorter phrase or choose a different topic.</p><button className="pill-button" onClick={() => navigate('topics')}>Browse topics <ArrowRight size={16} /></button></section>
        )}
      </main>}

      {view === 'article' && article && <main className="page page-article">
        <PageHero kind="article" kicker={article.category.replaceAll('_', ' ')} title={<>Let's get<br /><em>that sorted.</em></>} subtitle="" />
        <div className="article-toolbar">
          <p className="article-question">{article.question || article.title}</p>
          <div className="article-actions" aria-label="Answer actions">
          <button className="round-action" onClick={() => void copyArticle()} disabled={busyAction !== null} aria-label={copied ? 'Copied' : 'Copy answer'} title={copied ? 'Copied' : 'Copy answer'}>
            {busyAction === 'copy' ? <LoadingSpinner /> : copied ? <Check size={18} /> : <Copy size={18} />}
          </button>
          <button className="round-action" onClick={() => void shareArticle()} disabled={busyAction !== null} aria-label="Share answer" title="Share answer">
            {busyAction === 'share' ? <LoadingSpinner /> : <Share2 size={18} />}
          </button>
          </div>
        </div>
        <article className="surface answer-card" dangerouslySetInnerHTML={{ __html: sanitizeAnswer(article.answer_html || '<p>' + escapeHtml(article.answer || 'No answer text is available.') + '</p>') }} />
        {article.source?.url && <a className="surface source-card" href={article.source.url} data-external-link="true">
          <IconBadge className="badge-source"><Globe2 size={18} /></IconBadge><span><strong>{article.source.title || 'Read more'}</strong><small>Open the original page</small></span><ArrowUpRight size={18} />
        </a>}
      </main>}

      {view === 'not-found' && <main className="page page-not-found">
        <section className="not-found-content">
          <TgsAnimation kind="not-found" />
          <span className="eyebrow">LINK UNAVAILABLE</span>
          <h1>Question <em>not found.</em></h1>
          <p>This question may have been removed or the link may be outdated.</p>
          <button className="pill-button" onClick={goHome}>Return to Help Desk <ArrowRight size={16} /></button>
        </section>
      </main>}

      {view === 'profile' && <main className="page">
        <PageHero kind="profile" kicker="YOUR SPACE" title={<>Your Telegram<br /><em>profile.</em></>} subtitle="Your account and Help Desk details." />
        <section className="surface profile-card">
          <div className="profile-avatar">
            {user?.photo_url ? <img src={user.photo_url} alt="" /> : <span>{user?.first_name?.slice(0, 1) || <UserRound size={25} />}</span>}
          </div>
          <div className="profile-details">
            <strong>{getDisplayName(user)}</strong>
            <span>{user?.username ? '@' + user.username : 'Telegram account'}</span>
            <small className="profile-user-id">ID · {user?.id == null ? '—' : String(user.id)}</small>
          </div>
        </section>
        <section className="surface profile-links" aria-label="Developer and channel">
          <a className="profile-link" href="https://t.me/ReligiousKid" data-external-link="true">
            <IconBadge className="badge-developer"><Code2 size={19} /></IconBadge>
            <span><small>DEVELOPER</small><strong>@ReligiousKid</strong></span>
            <ArrowUpRight size={18} />
          </a>
          <a className="profile-link" href="https://t.me/ParadoxBackup" data-external-link="true">
            <IconBadge className="badge-channel"><Send size={18} /></IconBadge>
            <span><small>CHANNEL</small><strong>@ParadoxBackup</strong></span>
            <ArrowUpRight size={18} />
          </a>
        </section>
        <section className="surface profile-info" aria-label="Help Desk information">
          <a className="info-row info-row-link" href="https://t.me/TeleFQBot" data-external-link="true" aria-label="Open @TeleFQBot">
            <IconBadge className="badge-bot"><Bot size={17} /></IconBadge>
            <span>Help Desk</span><strong>@TeleFQBot</strong><ArrowUpRight size={16} />
          </a>
          <div className="info-row">
            <IconBadge className="badge-answers"><BookOpen size={17} /></IconBadge>
            <span>Answers</span><strong>{bootstrap?.total?.toLocaleString() ?? '—'}</strong>
          </div>
          <div className="info-row">
            <IconBadge className="badge-topics"><Layers size={17} /></IconBadge>
            <span>Topics</span><strong>{bootstrap?.categories.length ?? '—'}</strong>
          </div>
          <div className="info-row">
            <IconBadge className="badge-version"><Info size={17} /></IconBadge>
            <span>Version</span><strong>{bootstrap?.version ?? '—'}</strong>
          </div>
        </section>
      </main>}
      {toast && <div className="toast" role="status"><Check size={15} />{toast}</div>}
    </div>
  )
}

function highlightQuery(value: string, query: string): React.ReactNode {
  const term = query.trim()
  if (!term) return value
  const escaped = term.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
  return value.split(new RegExp('(' + escaped + ')', 'ig')).map((part, index) =>
    index % 2 === 1 ? <mark className="search-highlight" key={index}>{part}</mark> : part,
  )
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function App() { return <AppContent /> }
