
import { useEffect, useRef, useState } from 'react'
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
} from 'react-router-dom'

import {
  ChevronDown,
  House,
  LogOut,
  Users,
  Play,
} from 'lucide-react'

import { useAuth } from '../../elysium/context/ElysiumAuthContext'

export default function YousiumHeader() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [socialOpen, setSocialOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    setSocialOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onPointerDown = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target)
      ) {
        setSocialOpen(false)
      }
    }

    document.addEventListener('mousedown', onPointerDown)

    return () => {
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [])

  const handleLogout = () => {
    setSocialOpen(false)
    logout()
    navigate('/yousium/login')
  }

  const displayName = user?.name
    ? user.name.length > 14
      ? `${user.name.slice(0, 14)}…`
      : user.name
    : ''

  const isWatchingActive =
    location.pathname.endsWith('/watching') ||
    location.pathname.includes('/channel/')

  return (
    <nav
      className="yousium-navbar"
      ref={menuRef}
      aria-label="Навигация YouSium"
    >
      <div className="yousium-nav-left">
        <Link
          to="/"
          className="yousium-hab-logo"
          aria-label="HAB — главная"
        >
          H
        </Link>

        <Link to="/yousium" className="yousium-brand">
          YouSium
        </Link>
      </div>

      <div className="yousium-nav-right">
        {user ? (
          <>
            <NavLink
              to="/yousium"
              end
              className={({ isActive }) =>
                `yousium-nav-button${isActive ? ' active' : ''}`
              }
              title="Главная"
              aria-label="Главная"
            >
              <House size={20} />
              <span className="yousium-home-label">
                Главная
              </span>
            </NavLink>

            <NavLink
              to="/yousium/watching"
              className={() =>
                `yousium-nav-button${isWatchingActive ? ' active' : ''}`
              }
              title="Смотрю сейчас"
              aria-label="Смотрю сейчас"
            >
              <Play size={19} />
              <span className="yousium-watching-label">
                Смотрю сейчас
              </span>
            </NavLink>

            <div className="yousium-menu-wrap">
              <button
                type="button"
                className={`yousium-nav-button${
                  socialOpen ? ' active' : ''
                }`}
                onClick={() =>
                  setSocialOpen((open) => !open)
                }
                aria-expanded={socialOpen}
                aria-haspopup="menu"
              >
                <Users size={19} />
                <span className="yousium-social-label">
                  Социальное
                </span>
                <ChevronDown size={14} />
              </button>

              {socialOpen && (
                <div
                  className="yousium-dropdown"
                  role="menu"
                >
                  <div className="yousium-dropdown-user">
                    @{displayName}
                  </div>

                  <button
                    type="button"
                    className="yousium-dropdown-item"
                    onClick={handleLogout}
                    role="menuitem"
                  >
                    <LogOut size={16} />
                    Выйти
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <Link
            to="/yousium/login"
            className="yousium-nav-button"
          >
            Войти
          </Link>
        )}
      </div>
    </nav>
  )
}
