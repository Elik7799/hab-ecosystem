import { useState, useEffect, useRef } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
    Users, Sparkles, User, LogOut,
    Tv, Film, PauseCircle, Bookmark, ChevronDown, House
} from 'lucide-react'
import { useAuth } from '../context/ElysiumAuthContext'
import ElysiumNotificationsBell from './ElysiumNotificationsBell'

export default function ElysiumFooter() {
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const location = useLocation()

    const [openDropdown, setOpenDropdown] = useState(null)
    const [isNotifOpen, setIsNotifOpen] = useState(false) // Стейт для уведомлений
    const menuRef = useRef(null)

    // Проверяем активные пути для Сериалов
    const isSeriesActive =
        location.pathname.includes('/elysium/my-series') ||
        location.pathname.includes('/elysium/planned-series') ||
        location.pathname.includes('/elysium/dropped-series')

    // Проверяем активные пути для Социального
    const isSocialActive =
        location.pathname.includes('/elysium/friends') ||
        location.pathname.includes('/elysium/match') ||
        location.pathname.includes('/elysium/profile')

    useEffect(() => {
        setOpenDropdown(null)
        setIsNotifOpen(false) // Закрываем уведомления при смене страницы
    }, [location.pathname])

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setOpenDropdown(null)
                setIsNotifOpen(false) // Закрываем уведомления при клике вне хедера
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const handleLogout = () => {
        setOpenDropdown(null)
        logout()
        navigate('/elysium/login')
    }

    const toggleDropdown = (name) => {
        setOpenDropdown(prev => prev === name ? null : name)
    }

    const displayName = user?.name?.length > 10
        ? user.name.slice(0, 10) + '...'
        : user?.name

    return (
        <nav className="footer-navbar" ref={menuRef}>
            <div className="footer-div">
                {user && (
                    <>
                        {/* Уведомления */}
                        <div className={`footer-button footer-notif-wrapper ${isNotifOpen ? 'active' : ''}`} title="Уведомления">
                            <ElysiumNotificationsBell />
                        </div>

                        {/* Главная */}
                        <NavLink
                            to="/elysium"
                            end
                            className={({ isActive }) => isActive ? 'footer-button active' : 'footer-button'}
                            title="Главная"
                        >
                            <House />
                            <span className="footer-label">Главная</span>
                        </NavLink>

                        {/* Сериалы */}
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

                        {/* Фильмы */}
                        <NavLink
                            to="/elysium/my-movies"
                            className={({ isActive }) => isActive ? 'footer-button active' : 'footer-button'}
                            title="Мои фильмы"
                        >
                            <Film />
                            <span className="footer-label">Фильмы</span>
                        </NavLink>

                        {/* Социальное */}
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
                                    <NavLink to="/elysium/friends" className="footer-dropdown-item">
                                        <Users size={16} /> Друзья
                                    </NavLink>
                                    <NavLink to="/elysium/match" className="footer-dropdown-item">
                                        <Sparkles size={16} /> Кино-Подбор
                                    </NavLink>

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
                    </>
                )}
            </div>
        </nav>
    )
}