import { Link } from 'react-router-dom'
import { Sun, Moon } from 'lucide-react'
import { useTheme } from '../../../context/ThemeContext'

export default function ElysiumHeader() {
  const { theme, toggleTheme } = useTheme()
  return (
    <nav className="header-navbar">
      <div className="header-left-group">
        <Link to="/">
          <div className="hab-logo">H</div>
        </Link>
        <Link to="/elysium" className="header-logo" aria-label="Elysium">
          <span className="header-logotxt">Elysium</span>
        </Link>
        <button type="button" className="theme-toggle" onClick={toggleTheme} title="Сменить тему">
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
    </nav>
  )
}