
import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Hab from './pages/Hab'
import ElysiumApp from './projects/elysium/ElysiumApp'
import CluedoApp from './projects/cluedo/CluedoApp'
import BuckshotApp from './projects/buckshot/BuckshotApp'
import DynamicAppIcon from './components/DynamicAppIcon'
import YousiumApp from './projects/yousium/YousiumApp'

function PageTheme() {
  const { pathname } = useLocation()

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')

    const routeColors = [
      { path: '/', variable: '--middle' },
      { path: '/elysium', variable: '--middle' },
      { path: '/cluedo', variable: '--middleSK' },
      { path: '/buckshot', variable: '--dropped' },
      { path: '/yousium', variable: '--middle' },
    ]

    const route = routeColors.find(item =>
      item.path === '/'
        ? pathname === '/'
        : pathname === item.path || pathname.startsWith(item.path + '/')
    )

    const variable = route?.variable || '--middle'

    const updateColor = () => {
      const color = getComputedStyle(document.documentElement)
        .getPropertyValue(variable)
        .trim()

      if (!color) return

      // Цвет браузерной панели
      meta?.setAttribute('content', color)

      // Цвет фона страницы и области под системными панелями
      document.documentElement.style.backgroundColor = color
      document.body.style.backgroundColor = color
    }

    // Устанавливаем цвет сразу при открытии маршрута
    updateColor()

    // Следим за переключением data-theme (светлая/тёмная тема)
    const observer = new MutationObserver(updateColor)

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })

    return () => observer.disconnect()
  }, [pathname])

  return null
}

function App() {
  return (
    <>
      <PageTheme />
      <DynamicAppIcon />

      <Routes>
        <Route path="/" element={<Hab />} />
        <Route path="/buckshot/*" element={<BuckshotApp />} />
        <Route path="/cluedo/*" element={<CluedoApp />} />
        <Route path="/elysium/*" element={<ElysiumApp />} />
        <Route path="/yousium/*" element={<YousiumApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default App
