
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react'

import { Link, useLocation } from 'react-router-dom'

import {
    ArrowDownUp,
    ChevronLeft,
    ChevronRight,
    Play,
    CalendarDays,
    CheckCircle2,
} from 'lucide-react'

import { useAuth } from '../../elysium/context/ElysiumAuthContext'
import { showSuccess, showError } from '../utils/yousiumToast'

const API_URL =
    import.meta.env.VITE_API_URL ||
    'https://hab-ecosystem.onrender.com/api'

const PAGE_SIZE = 10

const STORAGE = {
    SCROLL: 'yousium-watching-scroll',
    PAGE: 'yousium-watching-page',
    SORT: 'yousium-watching-sort',
}

const SORT_OPTIONS = [
    {
        value: 'last_watched_desc',
        label: 'Последнее отмеченное',
    },
    {
        value: 'next_date_desc',
        label: 'Дата следующего ролика: новые — старые',
    },
    {
        value: 'next_date_asc',
        label: 'Дата следующего ролика: старые — новые',
    },
    {
        value: 'remaining_asc',
        label: 'Непросмотренные: меньше — больше',
    },
    {
        value: 'remaining_desc',
        label: 'Непросмотренные: больше — меньше',
    },
]

function readNumber(key, fallback) {
    const value = Number(localStorage.getItem(key))

    return Number.isFinite(value) && value >= 1
        ? value
        : fallback
}

function formatDate(value) {
    if (!value) return 'Нет непросмотренных роликов'

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) return 'Дата неизвестна'

    return date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    })
}

function saveScroll() {
    const scroller = document.querySelector('.yousium-main')

    sessionStorage.setItem(
        STORAGE.SCROLL,
        String(scroller?.scrollTop || 0)
    )
}

function restoreScroll() {
    const scroller = document.querySelector('.yousium-main')

    if (!scroller) return

    const saved = Number(
        sessionStorage.getItem(STORAGE.SCROLL) || 0
    )

    const maxScroll = Math.max(
        0,
        scroller.scrollHeight - scroller.clientHeight
    )

    const target = Math.min(
        Math.max(0, saved),
        maxScroll
    )

    scroller.scrollTo({
        top: target,
        left: 0,
        behavior: 'instant',
    })

    sessionStorage.setItem(
        STORAGE.SCROLL,
        String(target)
    )
}

function WatchingCard({
    channel,
    location,
    onOpen,
    onMark,
}) {
    const total = Number(channel.totalVideoCount) || 0
    const watched = Number(channel.watchedCount) || 0

    const progress = total > 0
        ? Math.min(100, (watched / total) * 100)
        : 0

    return (
        <article className="yousium-watching-card">
            <Link
                to={`/yousium/channel/${encodeURIComponent(channel.channelId)}`}
                state={{ from: location.pathname }}
                onClick={onOpen}
                className="yousium-watching-card-main"
            >
                <img
                    className="yousium-watching-avatar"
                    src={channel.thumbnailUrl || '/icons/yousium-icon.png'}
                    alt=""
                    loading="lazy"
                />

                <div className="yousium-watching-video-thumb">
                    <img
                        src={channel.nextVideoThumbnailUrl || '/icons/yousium-icon.png'}
                        alt=""
                        loading="lazy"
                    />
                    <span className="yousium-watching-video-play">
                        <Play size={18} fill="currentColor" />
                    </span>
                </div>

                <div className="yousium-watching-info">
                    <h3>{channel.title}</h3>

                    <p className="yousium-watching-next-title">
                        {channel.nextVideoTitle}
                    </p>

                    <div className="yousium-watching-next">
                        <CalendarDays size={15} />

                        <span>
                            {formatDate(channel.nextVideoDate)}
                        </span>
                    </div>

                    <div className="yousium-watching-progress">
                        <div className="yousium-watching-progress-track">
                            <div
                                className="yousium-watching-progress-fill"
                                style={{
                                    width: `${progress}%`,
                                }}
                            />
                        </div>

                        <span>
                            {watched} / {total}
                        </span>
                    </div>
                </div>
            </Link>

            <div className="yousium-watching-card-action">
                <button
                    type="button"
                    className="yousium-watching-mark-button"
                    disabled={!channel.nextVideoId}
                    onClick={() => onMark(channel)}
                    title="Отметить следующий ролик просмотренным"
                >
                    <CheckCircle2 size={17} />
                    Отметить
                </button>
            </div>
        </article>
    )
}

export default function YousiumWatching({
    hidden = false,
}) {
    const { token } = useAuth()
    const location = useLocation()

    const previousPath = useRef(location.pathname)
    const restoreFrame = useRef(null)
    const requestId = useRef(0)

    const [channels, setChannels] = useState([])
    const [total, setTotal] = useState(0)

    const [page, setPage] = useState(() =>
        readNumber(STORAGE.PAGE, 1)
    )

    const [sortBy, setSortBy] = useState(() =>
        localStorage.getItem(STORAGE.SORT) ||
        'last_watched_desc'
    )

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const totalPages = Math.max(
        1,
        Math.ceil(total / PAGE_SIZE)
    )

    const fetchChannels = useCallback(async ({
        silent = false,
        requestedPage = page,
    } = {}) => {
        if (!token) {
            setLoading(false)
            return
        }

        const currentRequest = ++requestId.current

        if (!silent) {
            setLoading(true)
        }

        try {
            const params = new URLSearchParams({
                page: String(requestedPage),
                limit: String(PAGE_SIZE),
                sort: sortBy,
            })

            const response = await fetch(
                `${API_URL}/yousium/watching?${params}`,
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

            if (currentRequest !== requestId.current) {
                return
            }

            // Дополнительная проверка:
            // канал показывается только при наличии
            // непросмотренных роликов и следующего ролика.
            const eligibleChannels = (
                data.channels || []
            ).filter((channel) =>
                Number(channel.remaining) > 0 &&
                Boolean(channel.nextVideoId)
            )

            setChannels(eligibleChannels)
            setTotal(Number(data.total) || 0)
            setError('')

            const serverTotalPages = Math.max(
                1,
                Number(data.totalPages) || 1
            )

            if (requestedPage > serverTotalPages) {
                setPage(serverTotalPages)
            }
        } catch (err) {
            if (currentRequest === requestId.current) {
                setError(
                    err.message || 'Ошибка загрузки каналов'
                )
            }
        } finally {
            if (currentRequest === requestId.current) {
                setLoading(false)
            }
        }
    }, [token, page, sortBy])

    // Первичная загрузка, смена страницы и сортировки.
    useEffect(() => {
        fetchChannels()
    }, [fetchChannels])

    // Обновление при возвращении со страницы канала.
    useEffect(() => {
        const wasChannel =
            previousPath.current.includes('/channel/')

        const isWatching =
            location.pathname === '/yousium/watching'

        previousPath.current = location.pathname

        if (wasChannel && isWatching) {
            fetchChannels({
                silent: true,
                requestedPage: page,
            })
        }
    }, [
        location.pathname,
        location.key,
        fetchChannels,
        page,
    ])

    // Обновление после подписки, отписки и изменения статуса.
    useEffect(() => {
        const refresh = () => {
            fetchChannels({
                silent: true,
                requestedPage: page,
            })
        }

        window.addEventListener(
            'yousium:channels-updated',
            refresh
        )

        return () => {
            window.removeEventListener(
                'yousium:channels-updated',
                refresh
            )
        }
    }, [fetchChannels, page])

    // Сохраняем прокрутку только пока страница видима.
    useEffect(() => {
        if (hidden) return undefined

        const scroller = document.querySelector('.yousium-main')

        if (!scroller) return undefined

        const handleScroll = () => saveScroll()

        scroller.addEventListener(
            'scroll',
            handleScroll,
            { passive: true }
        )

        return () => {
            scroller.removeEventListener(
                'scroll',
                handleScroll
            )
        }
    }, [hidden])

    // Восстановление позиции прокрутки.
    useLayoutEffect(() => {
        if (
            hidden ||
            location.pathname !== '/yousium/watching' ||
            loading
        ) {
            return undefined
        }

        if (restoreFrame.current) {
            cancelAnimationFrame(restoreFrame.current)
        }

        // Если список пуст, всегда начинаем сверху.
        if (channels.length === 0) {
            sessionStorage.setItem(
                STORAGE.SCROLL,
                '0'
            )

            document
                .querySelector('.yousium-main')
                ?.scrollTo({
                    top: 0,
                    left: 0,
                    behavior: 'instant',
                })

            return undefined
        }

        restoreFrame.current = requestAnimationFrame(() => {
            restoreScroll()

            restoreFrame.current = requestAnimationFrame(
                restoreScroll
            )
        })

        return () => {
            if (restoreFrame.current) {
                cancelAnimationFrame(restoreFrame.current)
            }
        }
    }, [
        hidden,
        location.pathname,
        location.key,
        loading,
        channels.length,
    ])

    useEffect(() => {
        localStorage.setItem(
            STORAGE.PAGE,
            String(page)
        )
    }, [page])

    useEffect(() => {
        localStorage.setItem(
            STORAGE.SORT,
            sortBy
        )
    }, [sortBy])

    const handleSortChange = (value) => {
        setSortBy(value)
        setPage(1)

        sessionStorage.setItem(
            STORAGE.SCROLL,
            '0'
        )

        document
            .querySelector('.yousium-main')
            ?.scrollTo({
                top: 0,
                behavior: 'instant',
            })
    }

    const handlePageChange = (nextPage) => {
        setPage(nextPage)

        sessionStorage.setItem(
            STORAGE.SCROLL,
            '0'
        )

        document
            .querySelector('.yousium-main')
            ?.scrollTo({
                top: 0,
                behavior: 'instant',
            })
    }

    const handleOpenChannel = () => {
        saveScroll()
    }

    const markNextVideo = async (channel) => {
        if (!channel.nextVideoId || !token) return

        try {
            const response = await fetch(
                `${API_URL}/yousium/channel/${encodeURIComponent(channel.channelId)}/videos/mark`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        videoIds: [channel.nextVideoId],
                        watched: true,
                    }),
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(
                    data.error || 'Не удалось отметить ролик'
                )
            }

            // Показываем название именно того ролика, который отметили.
            showSuccess(`Отмечен ролик: ${channel.nextVideoTitle}`)

            // Обновляем список и прогресс.
            await fetchChannels({
                silent: true,
                requestedPage: page,
            })

            // Сообщаем другим страницам об изменении данных.
            window.dispatchEvent(
                new CustomEvent('yousium:channels-updated')
            )

        } catch (err) {
            showError(err.message || 'Не удалось отметить ролик')
        }
    }
    
    return (
        <div className="yousium-watching-page">
            <div className="yousium-watching-header">
                <div>
                    <p className="yousium-eyebrow">
                        YOUSIUM
                    </p>

                    <h1>Смотрю сейчас</h1>

                    <p className="yousium-watching-subtitle">
                        Каналы, за которыми ты следишь
                    </p>
                </div>

                <div className="yousium-watching-sort">
                    <ArrowDownUp size={18} />

                    <select
                        value={sortBy}
                        onChange={(event) =>
                            handleSortChange(event.target.value)
                        }
                        aria-label="Сортировка каналов"
                    >
                        {SORT_OPTIONS.map((option) => (
                            <option
                                key={option.value}
                                value={option.value}
                            >
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="yousium-watching-count">
                <span>
                    Каналов: <strong>{total}</strong>
                </span>
            </div>

            {error && (
                <div className="yousium-error-banner">
                    {error}
                </div>
            )}

            {loading && channels.length === 0 ? (
                <div className="yousium-empty-state">
                    <div className="yousium-spinner" />
                    Загружаем каналы…
                </div>
            ) : channels.length === 0 ? (
                <div className="yousium-empty-panel">
                    <div className="yousium-empty-icon">
                        <Play size={30} fill="currentColor" />
                    </div>

                    <h3>Пока нет каналов</h3>

                    <p>
                        Подпишись на канал и он появится здесь.
                    </p>

                    <Link
                        to="/yousium"
                        className="yousium-watching-home-link"
                    >
                        Найти каналы
                    </Link>
                </div>
            ) : (
                <>
                    <div className="yousium-watching-list">
                        {channels.map((channel) => (
                            <WatchingCard
                                key={channel.channelId}
                                channel={channel}
                                location={location}
                                onOpen={handleOpenChannel}
                                onMark={markNextVideo}
                            />
                        ))}
                    </div>

                    {totalPages > 1 && (
                        <div className="yousium-watching-pagination">
                            <button
                                type="button"
                                onClick={() =>
                                    handlePageChange(
                                        Math.max(1, page - 1)
                                    )
                                }
                                disabled={page <= 1}
                            >
                                <ChevronLeft size={17} />
                                Назад
                            </button>

                            <span>
                                {page} из {totalPages}
                            </span>

                            <button
                                type="button"
                                onClick={() =>
                                    handlePageChange(
                                        Math.min(
                                            totalPages,
                                            page + 1
                                        )
                                    )
                                }
                                disabled={page >= totalPages}
                            >
                                Вперёд
                                <ChevronRight size={17} />
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}
