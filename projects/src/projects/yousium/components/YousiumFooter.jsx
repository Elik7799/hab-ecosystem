import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, House, LogOut, Users, PlayCircle } from 'lucide-react'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'

export default function YousiumFooter() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [socialOpen, setSocialOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => setSocialOpen(false), [location.pathname])

  useEffect(() => {
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setSocialOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const handleLogout = () => {
    setSocialOpen(false)
    logout()
    navigate('/yousium/login')
  }

  const displayName = user?.name
    ? (user.name.length > 14 ? `${user.name.slice(0, 14)}…` : user.name)
    : ''

  return (
    <div>
      {user ? (
        <>
          <div className="global-footer" ref={menuRef} aria-label="Навигация YouSium">
            <NavLink to="/yousium" end className={({ isActive }) => `yousium-footer-button${isActive ? ' active' : ''}`} title="Главная" aria-label="Главная">
              <House className='yousium-footer-icon' />
              <span className="yousium-footer-label">Главная</span>
            </NavLink>
            <NavLink to="/yousium/watching" end className={({ isActive }) => `yousium-footer-button${isActive ? ' active' : ''}`} title="Смотрю сейчас" aria-label="Смотрю сейчас">
              <PlayCircle className='yousium-footer-icon' />
              <span className="yousium-footer-label">Смотрю сейчас</span>
            </NavLink>
            <div>
              <button type="button" className={`yousium-footer-button${socialOpen ? ' active' : ''}`} onClick={() => setSocialOpen((open) => !open)} aria-expanded={socialOpen} aria-haspopup="menu">
                <Users className='yousium-footer-icon'/>
                <span className="yousium-footer-label">Социальное</span>
                <ChevronDown className='yousium-footer-icon' />
              </button>
              {socialOpen && (
                <div className="yousium-footer-menu" role="menu">
                  <div className="yousium-footer-user">@{displayName}</div>
                  <button type="button" className="yousium-footer-menu-btn" onClick={handleLogout} role="menuitem">
                    <LogOut className='yousium-footer-icon' /> Выйти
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
