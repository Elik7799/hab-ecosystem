import { useState, useEffect, useRef } from 'react'
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  House, Users, Sparkles, User, LogOut, Sun, Moon,
  Tv, Film, PauseCircle, Bookmark, ChevronDown
} from 'lucide-react'
import { useAuth } from '../context/ElysiumAuthContext'
import ElysiumNotificationsBell from './ElysiumNotificationsBell'
import { useTheme } from '../../../context/ThemeContext'

export default function ElysiumHeader() {
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [openDropdown, setOpenDropdown] = useState(null)
  const menuRef = useRef(null)

  useEffect(() => {
    setOpenDropdown(null)
  }, [location.pathname])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenDropdown(null)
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

  // Обрезаем имя пользователя, если оно длиннее 10 символов
  const displayName = user?.name?.length > 10
    ? user.name.slice(0, 10) + '...'
    : user?.name

  return (
    <nav className="header-navbar" ref={menuRef}>

      {/* ЛЕВАЯ ЧАСТЬ: Лого, Тема */}
      <div className="header-left-group">
        <Link to="/">
          <div className="hab-logo">H</div>
        </Link>
        <Link to="/elysium" className="header-logo" aria-label="Elysium">
          <span className="header-logotxt logo-desktop">Elysium</span>
          <span className="header-logotxt logo-mobile">E</span>
        </Link>
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title="Сменить тему"
        >
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>

      {/* ПРАВАЯ ЧАСТЬ: Навигация */}
      <div className="header-div">

        {user && (
          <>
            <NavLink to="/elysium" end className={({ isActive }) => isActive ? 'header-button active' : 'header-button'} title="Главная">
              <House />
            </NavLink>

            <ElysiumNotificationsBell />

            <div className="header-dropdown-container">
              <button
                className={`header-button ${openDropdown === 'series' ? 'active' : ''}`}
                onClick={() => toggleDropdown('series')}
                title="Сериалы"
              >
                <Tv /> <ChevronDown size={14} className="header-chevron" />
              </button>
              {openDropdown === 'series' && (
                <div className="header-dropdown-menu">
                  <NavLink to="/elysium/my-series" className="header-dropdown-item">
                    <Tv size={16} /> Смотрю
                  </NavLink>
                  <NavLink to="/elysium/planned-series" className="header-dropdown-item">
                    <Bookmark size={16} /> Буду смотреть
                  </NavLink>
                  <NavLink to="/elysium/dropped-series" className="header-dropdown-item">
                    <PauseCircle size={16} /> Перестал
                  </NavLink>
                </div>
              )}
            </div>

            <NavLink to="/elysium/my-movies" className={({ isActive }) => isActive ? 'header-button active' : 'header-button'} title="Мои фильмы">
              <Film />
            </NavLink>

            <div className="header-dropdown-container">
              <button
                className={`header-button ${openDropdown === 'social' ? 'active' : ''}`}
                onClick={() => toggleDropdown('social')}
                title="Социальное"
              >
                <Users /> <ChevronDown size={14} className="header-chevron" />
              </button>
              {openDropdown === 'social' && (
                <div className="header-dropdown-menu header-dropdown-menu-right">
                  <NavLink to="/elysium/friends" className="header-dropdown-item">
                    <Users size={16} /> Друзья
                  </NavLink>
                  <NavLink to="/elysium/match" className="header-dropdown-item">
                    <Sparkles size={16} /> Кино-Подбор
                  </NavLink>

                  {/* Разделитель */}
                  <div className="header-dropdown-divider"></div>

                  <NavLink to="/elysium/profile" className="header-dropdown-item">
                    <User size={16} /> @{displayName}
                  </NavLink>
                  <button
                    type="button"
                    className="header-dropdown-item header-dropdown-item-logout"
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