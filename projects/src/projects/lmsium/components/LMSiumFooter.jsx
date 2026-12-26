
import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import {
  CalendarDays,
  ListChecks,
  UserRound,
  LogOut,
} from 'lucide-react'

import { useAuth } from '../../elysium/context/ElysiumAuthContext'

export default function LMSiumFooter() {
  const { user, logout } = useAuth()

  const navigate = useNavigate()
  const location = useLocation()

  const [profileOpen, setProfileOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    setProfileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target)
      ) {
        setProfileOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [])

  const handleLogout = () => {
    setProfileOpen(false)
    logout()
    navigate('/lmsium/login')
  }

  const displayName = user?.name
    ? user.name.length > 18
      ? `${user.name.slice(0, 18)}…`
      : user.name
    : 'Пользователь'

  if (!user) return null

  return (
    <div
      className="global-footer"
      ref={menuRef}
      aria-label="Навигация LMSium"
    >
      <NavLink
        to="/lmsium"
        end
        className={({ isActive }) =>
          `lmsium-footer-button${isActive ? ' active' : ''}`
        }
      >
        <CalendarDays/>
        <span className="lmsium-footer-label">
          Ivents
        </span>
      </NavLink>

      {/* ЗАДАЧИ */}

      <NavLink
        to="/lmsium/tasks"
        className={({ isActive }) =>
          `lmsium-footer-button${isActive ? ' active' : ''}`
        }
      >
        <ListChecks/>
        <span className="lmsium-footer-label">
          Tasks
        </span>
      </NavLink>

      {/* ПРОФИЛЬ */}

      <div className="lmsium-footer-profile">
        <button
          type="button"
          className={`lmsium-footer-button${profileOpen ? ' active' : ''}`}
          onClick={() => setProfileOpen((open) => !open)}
          aria-expanded={profileOpen}
          aria-haspopup="menu"
        >
          <UserRound />

          <span className="lmsium-footer-label">
            {displayName}
          </span>
        </button>

        {profileOpen && (
          <div className="lmsium-footer-menu" role="menu">
            <button
              type="button"
              className="lmsium-footer-menu-btn"
              onClick={handleLogout}
              role="menuitem"
            >
              <LogOut />
              Выйти
            </button>

          </div>
        )}
      </div>
    </div>
  )
}
