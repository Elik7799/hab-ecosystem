import { Routes, Route, useLocation } from 'react-router-dom'
import YousiumFooter from './components/YousiumFooter'
import YousiumProtectedRoute from './components/YousiumProtectedRoute'
import YousiumLogin from './pages/YousiumLogin'
import YousiumRegister from './pages/YousiumRegister'
import YousiumHome from './pages/YousiumHome'
import YousiumWatching from './pages/YousiumWatching'
import YousiumChannel from './pages/YousiumChannel'
import './yousium.css'

function YousiumContent() {
  const location = useLocation()
  const path = location.pathname
  const isHome = path === '/yousium' || path === '/yousium/'
  const isWatching = path === '/yousium/watching'
  const channelMatch = path.match(/^\/yousium\/channel\/([^/]+)\/?$/)
  const channelId = channelMatch ? decodeURIComponent(channelMatch[1]) : null

  return (
    <YousiumProtectedRoute>
      <>
        <div style={{ display: isHome ? 'block' : 'none' }}>
          <YousiumHome hidden={!isHome} />
        </div>
        <div style={{ display: isWatching ? 'block' : 'none' }}>
          <YousiumWatching hidden={!isWatching} />
        </div>
        {channelId && <YousiumChannel channelId={channelId} />}
      </>
    </YousiumProtectedRoute>
  )
}

export default function YousiumApp() {
  return (
    <div className="yousium-app">
      <main className="yousium-main">
        <Routes>
          <Route path="login" element={<YousiumLogin />} />
          <Route path="register" element={<YousiumRegister />} />
          <Route path="*" element={<YousiumContent />} />
        </Routes>
      </main>
      <YousiumFooter />
    </div>
  )
}
