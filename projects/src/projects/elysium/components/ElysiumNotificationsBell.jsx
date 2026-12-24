import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/ElysiumAuthContext'
import { useSocket } from '../context/ElysiumSocketContext'

const API_URL_BACKEND = 'https://hab-ecosystem.onrender.com/api'

export default function ElysiumNotificationsBell({ open, onClose, onUnreadChange }) {
  const { token } = useAuth()
  const { socket } = useSocket()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)

  const loadNotifications = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetch(`${API_URL_BACKEND}/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      setNotifications(data.notifications || [])
      setUnreadCount(data.unreadCount || 0)
    } catch (err) {
      console.error(err)
    }
  }, [token])

  useEffect(() => {
    loadNotifications()
    const interval = setInterval(loadNotifications, 60000)
    return () => clearInterval(interval)
  }, [loadNotifications])

  useEffect(() => {
    if (!socket) return
    const handleNotif = () => loadNotifications()
    socket.on('notification', handleNotif)
    return () => socket.off('notification', handleNotif)
  }, [socket, loadNotifications])

  // Прокидываем количество непрочитанных наверх — для бейджа в меню
  useEffect(() => {
    if (onUnreadChange) onUnreadChange(unreadCount)
  }, [unreadCount, onUnreadChange])

  const handleClick = async (n) => {
    try {
      await fetch(`${API_URL_BACKEND}/notifications/${n.id}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      })
    } catch (err) {
      console.error(err)
    }

    setNotifications((prev) =>
      prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
    )
    setUnreadCount((prev) => Math.max(0, prev - 1))

    if (n.link) navigate(`/elysium${n.link}`)
    if (onClose) onClose()
  }

  const handleReadAll = async () => {
    try {
      await fetch(`${API_URL_BACKEND}/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      })
      setNotifications((prev) => prev.map((item) => ({ ...item, read: true })))
      setUnreadCount(0)
    } catch (err) {
      console.error(err)
    }
  }

  const formatTime = (dateStr) => {
    const date = new Date(dateStr)
    const now = new Date()
    const diff = Math.floor((now - date) / 1000)

    if (diff < 60) return 'только что'
    if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`
    if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`
    if (diff < 604800) return `${Math.floor(diff / 86400)} дн назад`
    return date.toLocaleDateString('ru-RU')
  }

  if (!open) return null

  return (
    <div className="elysium-notif-dropdown elysium-notif-dropdown-footer">
      <div className="elysium-notif-header">
        <span className="elysium-notif-title">Уведомления</span>
        {unreadCount > 0 && (
          <button
            type="button"
            className="elysium-notif-read-all"
            onClick={handleReadAll}
          >
            Прочитать все
          </button>
        )}
      </div>

      <div className="elysium-notif-list">
        {notifications.length === 0 ? (
          <div className="elysium-notif-empty">Уведомлений нет</div>
        ) : (
          notifications.map((n) => (
            <button
              type="button"
              key={n.id}
              className={
                n.read ? 'elysium-notif-item' : 'elysium-notif-item elysium-notif-item-unread'
              }
              onClick={() => handleClick(n)}
            >
              <p className="elysium-notif-message">{n.message}</p>
              <span className="elysium-notif-time">{formatTime(n.created_at)}</span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}