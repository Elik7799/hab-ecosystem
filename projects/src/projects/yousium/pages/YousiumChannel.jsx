import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bell, CalendarDays, Check, ChevronDown, ExternalLink, Eye, Play, Users } from 'lucide-react'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'
import { showSuccess } from '../utils/yousiumToast'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

function compact(value) {
  const number = Number(value)
  return Number.isFinite(number) ? new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 }).format(number) : '—'
}

function durationLabel(value) {
  const seconds = Number(value || 0)
  if (!seconds) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

function monthKey(dateValue) {
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'Без даты'
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(date).replace(/^./, (c) => c.toLocaleUpperCase('ru-RU'))
}

export default function YousiumChannel() {
  const { channelId } = useParams()
  const { token } = useAuth()
  const [channel, setChannel] = useState(null)
  const [videos, setVideos] = useState([])
  const [nextPageToken, setNextPageToken] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [markedVideos, setMarkedVideos] = useState({})

  const request = useCallback(async (pageToken) => {
    const suffix = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : ''
    const response = await fetch(`${API_URL}/yousium/channel/${encodeURIComponent(channelId)}${suffix}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Не удалось загрузить канал')
    return data
  }, [channelId, token])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    request().then((data) => {
      if (!active) return
      setChannel(data.channel)
      setVideos(data.videos || [])
      setNextPageToken(data.nextPageToken || null)
    }).catch((err) => { if (active) setError(err.message || 'Ошибка загрузки канала') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [request])

  const months = useMemo(() => {
    const groups = new Map()
    for (const video of videos) {
      const key = monthKey(video.publishedAt)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(video)
    }
    return [...groups.entries()]
  }, [videos])

  const toggleVideo = (id) => setMarkedVideos((current) => ({ ...current, [id]: !current[id] }))
  const markMonth = (items) => {
    const allMarked = items.every((video) => markedVideos[video.videoId])
    setMarkedVideos((current) => {
      const next = { ...current }
      items.forEach((video) => { next[video.videoId] = !allMarked })
      return next
    })
  }
  const markAll = () => {
    const allMarked = videos.length > 0 && videos.every((video) => markedVideos[video.videoId])
    setMarkedVideos(Object.fromEntries(videos.map((video) => [video.videoId, !allMarked])))
  }

  const loadMore = async () => {
    if (!nextPageToken || loadingMore) return
    setLoadingMore(true)
    try {
      const data = await request(nextPageToken)
      setVideos((current) => [...current, ...(data.videos || [])])
      setNextPageToken(data.nextPageToken || null)
    } catch (err) { setError(err.message || 'Не удалось загрузить следующие ролики') }
    finally { setLoadingMore(false) }
  }

  if (loading) return <div className="yousium-channel-page"><div className="yousium-empty-state"><div className="yousium-spinner" />Загружаем канал…</div></div>
  if (error && !channel) return <div className="yousium-channel-page"><Link className="yousium-back-link" to="/yousium"><ArrowLeft size={17} /> Назад</Link><div className="yousium-error-banner">{error}</div></div>
  if (!channel) return null

  return (
    <div className="yousium-channel-page">
      <Link className="yousium-back-link" to="/yousium"><ArrowLeft size={17} /> Все каналы</Link>
      {channel.bannerUrl && <div className="yousium-channel-banner" style={{ backgroundImage: `url(${JSON.stringify(channel.bannerUrl).slice(1, -1)})` }} />}
      <section className="yousium-channel-hero">
        <img className="yousium-channel-hero-avatar" src={channel.thumbnailUrl || '/icons/yousium-icon.png'} alt="" />
        <div className="yousium-channel-hero-info">
          <p className="yousium-eyebrow">YOUTUBE CHANNEL</p>
          <h1>{channel.title}</h1>
          {channel.customUrl && <p className="yousium-channel-handle">{channel.customUrl}</p>}
          <div className="yousium-channel-metrics">
            <span><Users size={15} /> {compact(channel.subscriberCount)} подписчиков</span>
            <span><Play size={15} /> {compact(channel.videoCount)} видео</span>
            <span><Eye size={15} /> {compact(channel.viewCount)} просмотров</span>
          </div>
          {(channel.publishedAt || channel.country) && <p className="yousium-channel-meta">{channel.publishedAt ? `На YouTube с ${new Date(channel.publishedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}{channel.publishedAt && channel.country ? ' · ' : ''}{channel.country ? `Страна: ${channel.country}` : ''}</p>}
          <div className="yousium-channel-actions">
            <button type="button" className={`yousium-primary-button yousium-action-button${subscribed ? ' is-selected' : ''}`} onClick={() => { setSubscribed((value) => !value); showSuccess(subscribed ? 'Подписка отменена' : 'Канал добавлен в подписки') }}><Bell size={16} /> {subscribed ? 'Вы подписаны' : 'Подписаться'}</button>
            <button type="button" className="yousium-secondary-button" onClick={markAll}><Check size={16} /> Отметить весь канал</button>
            <a className="yousium-secondary-button" href={`https://www.youtube.com/channel/${encodeURIComponent(channel.channelId)}`} target="_blank" rel="noreferrer">YouTube <ExternalLink size={15} /></a>
          </div>
        </div>
      </section>

      {channel.description && <section className="yousium-channel-description-panel"><h2>О канале</h2><p>{channel.description}</p></section>}

      <section className="yousium-videos-section">
        <div className="yousium-section-heading"><h2>Видео канала</h2><span>{videos.length}{channel.videoCount ? ` / ${compact(channel.videoCount)}` : ''}</span></div>
        {error && <div className="yousium-error-banner">{error}</div>}
        {months.length ? <div className="yousium-month-list">
          {months.map(([month, items], index) => {
            const allMarked = items.every((video) => markedVideos[video.videoId])
            return <details className="yousium-month-group" key={month} open={index === 0}>
              <summary><span className="yousium-month-title"><CalendarDays size={18} /> {month}</span><span className="yousium-month-count">{items.length} видео</span><ChevronDown className="yousium-month-chevron" size={18} /></summary>
              <div className="yousium-month-toolbar"><button type="button" className="yousium-month-mark" onClick={() => markMonth(items)}><Check size={14} /> {allMarked ? 'Снять отметки месяца' : 'Отметить весь месяц'}</button></div>
              <div className="yousium-video-list">
                {items.map((video) => <article className={`yousium-video-row${markedVideos[video.videoId] ? ' is-marked' : ''}`} key={video.videoId}>
                  <a className="yousium-video-thumb-wrap" href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`} target="_blank" rel="noreferrer"><img src={video.thumbnailUrl || '/icons/yousium-icon.png'} alt="" loading="lazy" />{video.durationSeconds > 0 && <span>{durationLabel(video.durationSeconds)}</span>}</a>
                  <div className="yousium-video-info"><a href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`} target="_blank" rel="noreferrer" className="yousium-video-title">{video.title}</a><p>{video.publishedAt ? new Date(video.publishedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Дата неизвестна'}{video.viewCount != null ? ` · ${compact(video.viewCount)} просмотров` : ''}</p></div>
                  <button type="button" className={`yousium-video-mark${markedVideos[video.videoId] ? ' active' : ''}`} onClick={() => toggleVideo(video.videoId)} aria-label={markedVideos[video.videoId] ? 'Снять отметку' : 'Отметить ролик'} title={markedVideos[video.videoId] ? 'Снять отметку' : 'Отметить ролик'}><Check size={17} /></button>
                </article>)}
              </div>
            </details>
          })}
        </div> : <div className="yousium-empty-state">У канала пока нет доступных видео.</div>}
        {nextPageToken && <button type="button" className="yousium-load-more" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Загружаем…' : 'Загрузить ещё видео'}</button>}
      </section>
    </div>
  )
}
