import { useState, useEffect, useRef } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { Users, Sparkles, User, LogOut, Tv, Film, PauseCircle, Bookmark, ChevronDown, House, Bell, Sun, Moon } from 'lucide-react'
import { useTheme } from '../../../context/ThemeContext'
import { useAuth } from '../context/ElysiumAuthContext'
import ElysiumNotificationsBell from './ElysiumNotificationsBell'


export default function ElysiumFooter() {
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const location = useLocation()

    const [openDropdown, setOpenDropdown] = useState(null)
    const [isNotifOpen, setIsNotifOpen] = useState(false)
    const [unreadCount, setUnreadCount] = useState(0)
    const menuRef = useRef(null)

    const isSeriesActive =
        location.pathname.includes('/elysium/my-series') ||
        location.pathname.includes('/elysium/planned-series') ||
        location.pathname.includes('/elysium/dropped-series')

    const isSocialActive =
        location.pathname.includes('/elysium/friends') ||
        location.pathname.includes('/elysium/match') ||
        location.pathname.includes('/elysium/profile')

    useEffect(() => {
        setOpenDropdown(null)
        setIsNotifOpen(false)
    }, [location.pathname])

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setOpenDropdown(null)
                setIsNotifOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const handleLogout = () => {
        setOpenDropdown(null)
        setIsNotifOpen(false)
        logout()
        navigate('/elysium/login')
    }

    const toggleDropdown = (name) => {
        const next = openDropdown === name ? null : name
        setOpenDropdown(next)
        if (next !== 'social') setIsNotifOpen(false)
    }

    const displayName = user?.name?.length > 10
        ? user.name.slice(0, 10) + '...'
        : user?.name

    const { theme, toggleTheme } = useTheme()

    return (
        <div>
            {user ? (<>
            <div className="global-footer" ref={menuRef} aria-label="Навигация Elysium">
                         <NavLink
                            to="/elysium"
                            end
                            className={({ isActive }) => isActive ? 'footer-button active' : 'footer-button'}
                            title="Главная"
                        >
                            <House />
                            <span className="footer-label">Главная</span>
                        </NavLink>

                        <div className="footer-dropdown-container">
                            <button
                                className={`footer-button ${openDropdown === 'series' || isSeriesActive ? 'active' : ''}`}
                                onClick={() => toggleDropdown('series')}
                                title="Сериалы"
                            >
                                <Tv />
                                <span className="footer-label">Сериалы</span>
                                <ChevronDown size={14} className="footer-chevron" />
                            </button>
                            {openDropdown === 'series' && (
                                <div className="footer-dropdown-menu">
                                    <NavLink to="/elysium/my-series" className="footer-dropdown-item">
                                        <Tv size={16} /> Смотрю
                                    </NavLink>
                                    <NavLink to="/elysium/planned-series" className="footer-dropdown-item">
                                        <Bookmark size={16} /> Буду смотреть
                                    </NavLink>
                                    <NavLink to="/elysium/dropped-series" className="footer-dropdown-item">
                                        <PauseCircle size={16} /> Перестал
                                    </NavLink>
                                </div>
                            )}
                        </div>
                        <NavLink
                            to="/elysium/my-movies"
                            className={({ isActive }) => isActive ? 'footer-button active' : 'footer-button'}
                            title="Мои фильмы"
                        >
                            <Film />
                            <span className="footer-label">Фильмы</span>
                        </NavLink>

                        <div className="footer-dropdown-container">
                            <button
                                className={`footer-button ${openDropdown === 'social' || isSocialActive ? 'active' : ''}`}
                                onClick={() => toggleDropdown('social')}
                                title="Социальное"
                            >
                                <Users />
                                <span className="footer-label">Социальное</span>
                                <ChevronDown size={14} className="footer-chevron" />
                            </button>
                            {openDropdown === 'social' && (
                                <div className="footer-dropdown-menu footer-dropdown-menu-right">
                                    <ElysiumNotificationsBell
                                        open={isNotifOpen}
                                        onClose={() => setIsNotifOpen(false)}
                                        onUnreadChange={setUnreadCount}
                                    />

                                    <NavLink to="/elysium/friends" className="footer-dropdown-item">
                                        <Users size={16} /> Друзья
                                    </NavLink>
                                    <NavLink to="/elysium/match" className="footer-dropdown-item">
                                        <Sparkles size={16} /> Кино-Подбор
                                    </NavLink>

                                    <div className="footer-dropdown-divider" />

                                    <button
                                        type="button"
                                        className={`footer-dropdown-item ${isNotifOpen ? 'active' : ''}`}
                                        onClick={() => setIsNotifOpen(prev => !prev)}
                                    >
                                        <Bell size={16} /> Уведомления
                                        {unreadCount > 0 && (
                                            <span className="footer-dropdown-badge">
                                                {unreadCount > 99 ? '99+' : unreadCount}
                                            </span>
                                        )}
                                    </button>

                                    <div className="footer-dropdown-divider" />

                                    <NavLink to="/elysium/profile" className="footer-dropdown-item">
                                        <User size={16} /> @{displayName}
                                    </NavLink>
                                    <button
                                        type="button"
                                        className="footer-dropdown-item footer-dropdown-item-logout"
                                        onClick={handleLogout}
                                    >
                                        <LogOut size={16} /> Выйти
                                    </button>
                                </div>
                            )}
                        </div>
            </div>
        </>
      ) : (
        null
      )}
    </div>
    )
}