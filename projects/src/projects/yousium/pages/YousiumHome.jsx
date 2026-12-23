
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { Link, useLocation } from 'react-router-dom'

import {
  Search,
  Play,
  Users,
  ExternalLink,
  ArrowUpRight,
  CheckCircle2,
  PauseCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

import { useAuth } from '../../elysium/context/ElysiumAuthContext'

const API_URL =
  import.meta.env.VITE_API_URL ||
  'https://hab-ecosystem.onrender.com/api'

const SCROLL_STORAGE_KEY = 'yousium-home-scroll'
const PAGE_STORAGE_KEY = 'yousium-home-page'
const PAGE_SIZE = 10

function getPageScroll() {
  return document.querySelector('.yousium-main')?.scrollTop || 0
}

function saveHomeScroll() {
  sessionStorage.setItem(
    SCROLL_STORAGE_KEY,
    String(getPageScroll())
  )
}

function restoreHomeScroll() {
  const saved = Number(sessionStorage.getItem(SCROLL_STORAGE_KEY) || 0)
  const scroller = document.querySelector('.yousium-main')
  if (!scroller) return
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
  const target = Math.min(Math.max(0, saved), maxScroll)

  scroller.scrollTo({ top: target, left: 0, behavior: 'instant' })
  sessionStorage.setItem(SCROLL_STORAGE_KEY, String(target))
}

function formatCount(value) {
  const count = Number(value)

  if (!Number.isFinite(count) || count < 0) {
    return null
  }

  return new Intl.NumberFormat('ru-RU', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(count)
}

function ChannelCard({
  channel,
  showStatus = false,
  location,
}) {
  const handleOpen = () => {
    // Сохраняем именно позицию главной до перехода.
    saveHomeScroll()
  }

  return (
    <article className="yousium-home-channel">
      <Link
        to={`/yousium/channel/${encodeURIComponent(channel.channelId)}`}
        state={{ from: location.pathname }}
        onClick={handleOpen}
        className="yousium-home-channel-card"
      >
        <img
          className="yousium-home-channel-avatar"
          src={channel.thumbnailUrl || '/icons/yousium-icon.png'}
          alt=""
          loading="lazy"
        />

        <div className="yousium-home-channel-info">
          <h3 className='yousium-home-channel-h3'>{channel.title}</h3>

          {showStatus && (
            <p
              className={`yousium-home-channel-status ${channel.status === 'stopped'
                ? 'is-stopped'
                : 'is-watching'
                }`}
            >
              {channel.status === 'stopped' ? (
                <PauseCircle size={14} />
              ) : (
                <CheckCircle2 size={14} />
              )}

              {channel.status === 'stopped'
                ? 'Перестал смотреть'
                : 'Смотрю'}
            </p>
          )}

          {showStatus && (
            <div className="yousium-home-channel-stats">
              <Users size={14} />

              <div>
                <p>
                  {formatCount(channel.subscriberCount) || '—'} подписчиков
                </p>
              </div>
            </div>
          )}

          {!showStatus && (
            <p className="yousium-home-channel-description">
              {channel.description ||
                'Описание канала отсутствует.'}
            </p>
          )}

          <span className="yousium-home-channel-open">
            Открыть канал
          </span>
        </div>
      </Link>
    </article>
  )
}

export default function YousiumHome({ hidden = false }) {
  const { token } = useAuth()
  const location = useLocation()

  const previousPath = useRef(location.pathname)
  const restoreFrame = useRef(null)
  const requestId = useRef(0)

  const [query, setQuery] = useState('')
  const [channels, setChannels] = useState([])
  const [results, setResults] = useState([])
  const [loadingChannels, setLoadingChannels] = useState(true)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(() => {
    const stored = Number(localStorage.getItem(PAGE_STORAGE_KEY) || 1)
    return Number.isInteger(stored) && stored > 0 ? stored : 1
  })

  const loadSavedChannels = useCallback(
    async ({ silent = false } = {}) => {
      if (!token) {
        setLoadingChannels(false)
        return
      }

      if (!silent) {
        setLoadingChannels(true)
      }

      try {
        const response = await fetch(
          `${API_URL}/yousium/channels`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        )

        const data = await response.json()

        if (!response.ok) {
          throw new Error(
            data.error || 'Не удалось загрузить каналы'
          )
        }

        setChannels(data.channels || [])
        setError('')
      } catch (err) {
        setError(
          err.message || 'Не удалось загрузить каналы'
        )
      } finally {
        if (!silent) {
          setLoadingChannels(false)
        }
      }
    },
    [token]
  )

  // Первоначальная загрузка сохранённых каналов.
  useEffect(() => {
    loadSavedChannels()
  }, [loadSavedChannels])

  // При возвращении с канала обновляем список.
  useEffect(() => {
    const wasChannel =
      previousPath.current.includes('/channel/')

    const isHome = location.pathname === '/yousium' || location.pathname === '/yousium/'

    if (wasChannel && isHome) {
      loadSavedChannels({ silent: true })
    }

    previousPath.current = location.pathname
  }, [location.pathname, loadSavedChannels])

  // Синхронизируем главную после любого изменения подписки или статуса.
  // Событие отправляет страница канала после успешного ответа сервера.
  useEffect(() => {
    const refresh = () => loadSavedChannels({ silent: true })
    window.addEventListener('yousium:channels-updated', refresh)
    return () => window.removeEventListener('yousium:channels-updated', refresh)
  }, [loadSavedChannels])

  // Сохраняем прокрутку только пока главная видима.
  // В cleanup ничего не сохраняем: там уже может быть
  // прокрутка страницы канала.
  useEffect(() => {
    if (hidden) {
      return undefined
    }

    const saveScroll = () => {
      saveHomeScroll()
    }

    const scroller = document.querySelector('.yousium-main')
    if (!scroller) return undefined
    scroller.addEventListener('scroll', saveScroll, { passive: true })

    return () => {
      scroller.removeEventListener('scroll', saveScroll)
    }
  }, [hidden])

  // Восстанавливаем скролл только на главной, после загрузки списка.
  // На пустой главной старая позиция не сохраняется.
  useLayoutEffect(() => {
    const isHome = location.pathname === '/yousium'

    if (hidden || !isHome || loadingChannels) return undefined

    if (restoreFrame.current) cancelAnimationFrame(restoreFrame.current)

    if (channels.length === 0) {
      sessionStorage.setItem(SCROLL_STORAGE_KEY, '0')
      document.querySelector('.yousium-main')?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      return undefined
    }

    restoreFrame.current = requestAnimationFrame(() => {
      restoreHomeScroll()
      restoreFrame.current = requestAnimationFrame(restoreHomeScroll)
    })

    return () => {
      if (restoreFrame.current) cancelAnimationFrame(restoreFrame.current)
    }
  }, [hidden, location.pathname, location.key, loadingChannels, channels.length])

  // Сохраняем позицию при уходе со страницы или закрытии вкладки.
  useEffect(() => {
    if (hidden) {
      return undefined
    }

    const handlePageHide = () => {
      saveHomeScroll()
    }

    window.addEventListener('pagehide', handlePageHide)

    return () => {
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [hidden])

  // Поиск YouTube-каналов.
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
        const response = await fetch(
          `${API_URL}/yousium/search?query=${encodeURIComponent(
            term
          )}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        )

        const data = await response.json()

        if (!response.ok) {
          throw new Error(
            data.error || 'Ошибка поиска YouTube'
          )
        }

        if (currentRequest === requestId.current) {
          setResults(data.channels || [])
        }
      } catch (err) {
        if (currentRequest === requestId.current) {
          setResults([])
          setError(
            err.message || 'Не удалось выполнить поиск'
          )
        }
      } finally {
        if (currentRequest === requestId.current) {
          setSearching(false)
        }
      }
    }, 550)

    return () => clearTimeout(timer)
  }, [query, token])

  const isSearching = query.trim().length >= 2
  const totalPages = Math.max(1, Math.ceil(channels.length / PAGE_SIZE))
  const visibleChannels = channels.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
    localStorage.setItem(PAGE_STORAGE_KEY, String(Math.min(page, totalPages)))
  }, [page, totalPages])

  const changePage = (nextPage) => {
    const safePage = Math.max(1, Math.min(totalPages, nextPage))
    setPage(safePage)
    sessionStorage.setItem(SCROLL_STORAGE_KEY, '0')
    document.querySelector('.yousium-main')?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }

  return (
    <div className="yousium-home">
      <div
        className="yousium-home-search-section"
        aria-label="Поиск каналов YouTube"
      >
        <div className="yousium-home-search-box">
          <Search size={21} />

          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Найти YouTube-канал…"
            aria-label="Название YouTube-канала"
            className='yousium-home-search-inp'
          />

          {query && (
            <button
              className='yousium-home-search-del'
              type="button"
              onClick={() => setQuery('')}
              aria-label="Очистить поиск"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="yousium-home-error-banner">
          {error}
        </div>
      )}

      {isSearching ? (
        <div className='yousium-home-content'>
          <div className='yousium-home-content-head'>
            <h2>Результаты поиска</h2>
            <span>
              {searching
                ? 'Ищем…'
                : `${results.length} найдено`}
            </span>
          </div>
          {searching ? (
            <div className="yousium-home-empty-state">
              <div className="yousium-home-spinner" />
              Ищем каналы…
            </div>
          ) : results.length ? (
            <div className="yousium-home-channels">
              {results.map((channel) => (
                <ChannelCard
                  key={channel.channelId}
                  channel={channel}
                  location={location}
                />
              ))}
            </div>
          ) : (
            <div className="yousium-home-empty-panel">
              <h3 className='yousium-home-empty-panel-h3'>Ничего не найдено</h3>
              <p className='yousium-home-empty-panel-p'>
                Попробуй изменить поисковый запрос.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="yousium-home-content">
          <div className="yousium-home-content-head">
            <h2>Мои каналы</h2>
            <span>{channels.length}</span>
          </div>

          {loadingChannels ? (
            <div className="yousium-home-empty-state">
              <div className="yousium-home-spinner" />
              Загружаем каналы…
            </div>
          ) : channels.length ? (
            <div className="yousium-home-channels">
              {visibleChannels.map((channel) => (
                <ChannelCard
                  key={channel.channelId}
                  channel={channel}
                  location={location}
                  showStatus
                />
              ))}
            </div>
          ) : (
            <div className="yousium-home-empty-panel">
              <div className="yousium-home-empty-icon">
                <Play size={30} fill="currentColor" />
              </div>

              <h3>Мои каналы</h3>

              <p>
                Найди интересующий канал с помощью поиска выше.
              </p>
            </div>
          )}

          {!loadingChannels && channels.length > PAGE_SIZE && (
            <div className="yousium-home-pagination">
              <button type="button" onClick={() => changePage(page - 1)} disabled={page <= 1}>
                <ChevronLeft size={17} /> Назад
              </button>
              <span>{page} из {totalPages}</span>
              <button type="button" onClick={() => changePage(page + 1)} disabled={page >= totalPages}>
                Вперёд <ChevronRight size={17} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
