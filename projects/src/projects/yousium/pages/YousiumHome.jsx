import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Search, Play, Users, ExternalLink, ArrowUpRight, CheckCircle2, PauseCircle } from 'lucide-react'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

function formatCount(value) {
  const count = Number(value)
  if (!Number.isFinite(count) || count < 0) return null
  return new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 }).format(count)
}

function ChannelCard({ channel, showStatus = false, location }) {
  return (
    <article className="yousium-channel-card">

      <Link
        to={`/yousium/channel/${encodeURIComponent(channel.channelId)}`}
        state={{ from: location.pathname }}
        className="yousium-channel-card-main"
      >

        <img className="yousium-channel-avatar" src={channel.thumbnailUrl || '/icons/yousium-icon.png'} alt="" loading="lazy" />
        <div className="yousium-channel-info">
          <h3>{channel.title}</h3>
          {channel.customUrl && <p className="yousium-channel-handle">{channel.customUrl}</p>}
          {showStatus && <p className={`yousium-channel-status ${channel.status === 'stopped' ? 'is-stopped' : 'is-watching'}`}>
            {channel.status === 'stopped' ? <PauseCircle size={14} /> : <CheckCircle2 size={14} />}
            {channel.status === 'stopped' ? 'Перестал смотреть' : 'Смотрю'}
          </p>}
          {showStatus && <p className="yousium-channel-stats"><Users size={14} /> {formatCount(channel.subscriberCount) || '—'} подписчиков · {channel.markedVideoCount || 0} отмечено</p>}
          {!showStatus && <p className="yousium-channel-description">{channel.description || 'Описание канала отсутствует.'}</p>}
          <span className="yousium-channel-open">Открыть канал <ArrowUpRight size={15} /></span>
        </div>
      </Link>
      <a href={`https://www.youtube.com/channel/${encodeURIComponent(channel.channelId)}`} target="_blank" rel="noreferrer" className="yousium-channel-external" aria-label="Открыть на YouTube" title="Открыть на YouTube"><ExternalLink size={16} /></a>
    </article>
  )
}

export default function YousiumHome({ hidden = false }) {
  const { token } = useAuth()
  const location = useLocation()
  const previousPath = useRef(location.pathname)
  const scrollFrame = useRef(null)
  const [query, setQuery] = useState('')
  const [channels, setChannels] = useState([])
  const [results, setResults] = useState([])
  const [loadingChannels, setLoadingChannels] = useState(true)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)


  const loadSavedChannels = useCallback(async ({ silent = false } = {}) => {
    if (!token) {
      setLoadingChannels(false)
      return
    }

    if (!silent) setLoadingChannels(true)

    try {
      const response = await fetch(`${API_URL}/yousium/channels`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Не удалось загрузить каналы')
      }

      setChannels(data.channels || [])
      setError('')
    } catch (err) {
      setError(err.message || 'Не удалось загрузить каналы')
    } finally {
      if (!silent) setLoadingChannels(false)
    }
  }, [token])



  useEffect(() => {
    loadSavedChannels()
  }, [loadSavedChannels])

  // При возвращении с канала обновляем список и статусы,
  // не сбрасывая поиск, карточки и состояние главной.
  useEffect(() => {
    const wasChannel = previousPath.current.includes('/channel/')
    const isHome = !location.pathname.includes('/channel/')

    if (wasChannel && isHome) {
      loadSavedChannels({ silent: true })
    }

    previousPath.current = location.pathname
  }, [location.pathname, loadSavedChannels])

  // Запоминаем положение прокрутки главной.
  useEffect(() => {
    if (hidden) {
      sessionStorage.setItem(
        'yousium-home-scroll',
        String(window.scrollY)
      )
      return
    }

    const saved = Number(
      sessionStorage.getItem('yousium-home-scroll') || 0
    )

    if (scrollFrame.current) {
      cancelAnimationFrame(scrollFrame.current)
    }

    scrollFrame.current = requestAnimationFrame(() => {
      window.scrollTo(0, saved)
    })

    return () => {
      if (scrollFrame.current) {
        cancelAnimationFrame(scrollFrame.current)
      }
    }
  }, [hidden])

  useEffect(() => {
    if (hidden) return

    const saveScroll = () => {
      sessionStorage.setItem(
        'yousium-home-scroll',
        String(window.scrollY)
      )
    }

    window.addEventListener('scroll', saveScroll, { passive: true })

    return () => {
      saveScroll()
      window.removeEventListener('scroll', saveScroll)
    }
  }, [hidden])


  useEffect(() => {
    const term = query.trim()
    if (term.length < 2) {
      requestId.current += 1
      setResults([])
      setSearching(false)
      setError('')
      return undefined
    }
    const currentRequest = ++requestId.current
    setSearching(true)
    setResults([])
    setError('')
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${API_URL}/yousium/search?query=${encodeURIComponent(term)}`, { headers: { Authorization: `Bearer ${token}` } })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Ошибка поиска YouTube')
        if (currentRequest === requestId.current) setResults(data.channels || [])
      } catch (err) {
        if (currentRequest === requestId.current) { setResults([]); setError(err.message || 'Не удалось выполнить поиск') }
      } finally { if (currentRequest === requestId.current) setSearching(false) }
    }, 550)
    return () => clearTimeout(timer)
  }, [query, token])

  const isSearching = query.trim().length >= 2

  return (
    <div className="yousium-home">
      <section className="yousium-welcome">
        <div className="yousium-welcome-icon"><Play size={28} fill="currentColor" /></div>
        <div><p className="yousium-eyebrow">HAB PROJECT</p><h1>YouSium</h1><p>Твои YouTube-каналы в одном месте</p></div>
      </section>

      <section className="yousium-search-section" aria-label="Поиск каналов YouTube">
        <div className="yousium-search-box">
          <Search size={21} />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти YouTube-канал…" aria-label="Название YouTube-канала" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить поиск">×</button>}
        </div>
        <p className="yousium-search-hint">Поиск по названию или адресу канала</p>
      </section>

      {error && <div className="yousium-error-banner">{error}</div>}

      {isSearching ? (
        <section className="yousium-content-section">
          <div className="yousium-section-heading"><h2>Результаты поиска</h2><span>{searching ? 'Ищем…' : `${results.length} найдено`}</span></div>
          {searching ? <div className="yousium-empty-state"><div className="yousium-spinner" />Ищем каналы…</div>
            : results.length ? <div className="yousium-channel-grid">{results.map((channel) => (
              <ChannelCard key={channel.channelId} channel={channel} location={location} />
            ))}</div>
              : <div className="yousium-empty-panel"><h3>Ничего не найдено</h3><p>Попробуй изменить поисковый запрос.</p></div>}
        </section>
      ) : (
        <section className="yousium-content-section">
          <div className="yousium-section-heading"><h2>Мои каналы</h2><span>{channels.length}</span></div>
          {loadingChannels ? <div className="yousium-empty-state"><div className="yousium-spinner" />Загружаем каналы…</div>
            : channels.length ? <div className="yousium-channel-grid">{channels.map((channel) => (
              <ChannelCard
                key={channel.channelId}
                channel={channel}
                location={location}
                showStatus
              />
            ))}</div>
              : <div className="yousium-empty-panel"><div className="yousium-empty-icon"><Play size={30} fill="currentColor" /></div><h3>Мои каналы</h3><p>Найди интересующий канал с помощью поиска выше.</p></div>}
        </section>
      )}
    </div>
  )
}
