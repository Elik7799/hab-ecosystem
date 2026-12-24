import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Sun, Moon } from 'lucide-react'
import { useTheme } from '../context/ThemeContext'
import { getPageInfo } from '../projects'

const HIDE_AFTER = 50
const SCROLL_THRESHOLD = 5

function getScrollTop(event) {
  const target = event?.target

  if (!target || target === document || target === window) {
    return window.scrollY || document.documentElement.scrollTop || 0
  }

  return target.scrollTop || 0
}

export default function GlobalHeader() {
  const { pathname } = useLocation()
  const { theme, toggleTheme } = useTheme()

  const [hidden, setHidden] = useState(false)
  const lastScrollRef = useRef(0)

  const page = getPageInfo(pathname)

  // При смене страницы всегда показываем шапку
  useEffect(() => {
    setHidden(false)
    lastScrollRef.current = 0
  }, [pathname])

  useEffect(() => {
    const handleScroll = (event) => {
      const target = event?.target

      const isPageScroll =
        !target ||
        target === document ||
        target === window ||
        target === document.scrollingElement

      if (!isPageScroll) return

      const top = window.scrollY || document.documentElement.scrollTop || 0
      const last = lastScrollRef.current

      if (top <= HIDE_AFTER) {
        // На самом верху — всегда видно
        setHidden(false)
      } else if (top > last + SCROLL_THRESHOLD) {
        // Скролл вниз — скрываем
        setHidden(true)
      } else if (top < last - SCROLL_THRESHOLD) {
        // Скролл вверх — показываем
        setHidden(false)
      }

      lastScrollRef.current = top
    }

    window.addEventListener('scroll', handleScroll, true)

    return () => {
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [])

  return (
    <div
      className={
        hidden
          ? 'global-header global-header-hidden'
          : 'global-header'
      }
    >
      <div className="global-logo-block">
        <Link to="/" className="global-logo-H">
          H
        </Link>

        <div
          className="global-logo-txt"
          style={{ color: page.color }}
        >
          {page.title}
        </div>
      </div>

      <button
        type="button"
        className="global-theme"
        onClick={toggleTheme}
        title="Сменить тему"
      >
        {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
      </button>
    </div>
  )
}