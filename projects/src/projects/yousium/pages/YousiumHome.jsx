import { useCallback, useEffect, useRef, useState } from 'react'
import { Search, Youtube, Users, ExternalLink } from 'lucide-react'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

function formatCount(value) {
  const count = Number(value)
  if (!Number.isFinite(count) || count < 0) return null
  return new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 }).format(count)
}

export default function YousiumHome() {
  const { token } = useAuth()
  const [query, setQuery] = useState('')
  const [channels, setChannels] = useState([])
  const [results, setResults] = useState([])
  const [loadingChannels, setLoadingChannels] = useState(true)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  const loadSavedChannels = useCallback(async () => {
    if (!token) return
    setLoadingChannels(true)
    try {
      const response = await fetch(`${API_URL}/yousium/channels`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Не удалось загрузить каналы')
      setChannels(data.channels || [])
    } catch (err) {
      setError(err.message || 'Не удалось загрузить сохранённые каналы')
    } finally {
      setLoadingChannels(false)
    }
  }, [token])

  useEffect(() => { loadSavedChannels() }, [loadSavedChannels])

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
        const response = await fetch(`${API_URL}/yousium/search?query=${encodeURIComponent(term)}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Ошибка поиска YouTube')
        if (currentRequest === requestId.current) setResults(data.channels || [])
      } catch (err) {
        if (currentRequest === requestId.current) {
          setResults([])
          setError(err.message || 'Не удалось выполнить поиск')
        }
      } finally {
        if (currentRequest === requestId.current) setSearching(false)
      }
    }, 550)

    return () => clearTimeout(timer)
  }, [query, token])

  const isSearching = query.trim().length >= 2

  return (
    <div className="yousium-home">
      <section className="yousium-welcome">
        <div className="yousium-welcome-icon"><Youtube size={30} /></div>
        <div>
          <p className="yousium-eyebrow">HAB PROJECT</p>
          <h1>YouSium</h1>
          <p>Твои YouTube-каналы в одном месте</p>
        </div>
      </section>

      <section className="yousium-search-section" aria-label="Поиск каналов YouTube">
        <div className="yousium-search-box">
          <Search size={21} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Найти YouTube-канал…"
            aria-label="Название YouTube-канала"
          />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить поиск">×</button>}
        </div>
        <p className="yousium-search-hint">Поиск только по каналам. Начните вводить минимум 2 символа.</p>
      </section>

      {error && <div className="yousium-error-banner">{error}</div>}

      {isSearching ? (
        <section className="yousium-content-section">
          <div className="yousium-section-heading">
            <h2>Результаты поиска</h2>
            <span>{searching ? 'Ищем…' : `${results.length} найдено`}</span>
          </div>
          {searching && results.length === 0 ? (
            <div className="yousium-empty-state"><div className="yousium-spinner" />Поиск каналов…</div>
          ) : results.length > 0 ? (
            <div className="yousium-channel-grid">
              {results.map((channel) => (
                <article className="yousium-channel-card" key={channel.channelId}>
                  <img className="yousium-channel-avatar" src={channel.thumbnailUrl || '/icons/yousium-icon.png'} alt="" loading="lazy" />
                  <div className="yousium-channel-info">
                    <h3>{channel.title}</h3>
                    {channel.customUrl && <p className="yousium-channel-handle">{channel.customUrl}</p>}
                    <p className="yousium-channel-description">{channel.description || 'Описание канала отсутствует.'}</p>
                    <a href={`https://www.youtube.com/channel/${encodeURIComponent(channel.channelId)}`} target="_blank" rel="noreferrer" className="yousium-channel-link">
                      Открыть на YouTube <ExternalLink size={14} />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          ) : !searching ? (
            <div className="yousium-empty-state">Ничего не найдено. Попробуйте другое название.</div>
          ) : null}
          <p className="yousium-search-disclaimer">Результаты поиска временные и не сохраняются в базе HAB.</p>
        </section>
      ) : (
        <section className="yousium-content-section">
          <div className="yousium-section-heading">
            <h2>Сохранённые каналы</h2>
            <span>{channels.length}</span>
          </div>
          {loadingChannels ? (
            <div className="yousium-empty-state"><div className="yousium-spinner" />Загружаем каналы…</div>
          ) : channels.length > 0 ? (
            <div className="yousium-channel-grid">
              {channels.map((channel) => (
                <article className="yousium-channel-card" key={channel.channelId}>
                  <img className="yousium-channel-avatar" src={channel.thumbnailUrl || '/icons/yousium-icon.png'} alt="" loading="lazy" />
                  <div className="yousium-channel-info">
                    <h3>{channel.title}</h3>
                    {channel.customUrl && <p className="yousium-channel-handle">{channel.customUrl}</p>}
                    {channel.subscriberCount != null && <p className="yousium-channel-stats"><Users size={14} /> {formatCount(channel.subscriberCount)} подписчиков</p>}
                    <p className="yousium-channel-description">{channel.description || 'Описание канала отсутствует.'}</p>
                    <a href={`https://www.youtube.com/channel/${encodeURIComponent(channel.channelId)}`} target="_blank" rel="noreferrer" className="yousium-channel-link">
                      Открыть на YouTube <ExternalLink size={14} />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="yousium-empty-panel">
              <div className="yousium-empty-icon"><Youtube size={34} /></div>
              <h3>Пока нет сохранённых каналов</h3>
              <p>Найди интересующий канал через поиск. Добавление каналов в твою коллекцию подключим следующим этапом.</p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
