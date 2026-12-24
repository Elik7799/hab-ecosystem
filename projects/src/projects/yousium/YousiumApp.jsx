import { Routes, Route, useLocation } from 'react-router-dom'

import './YousiumApp.css'

import YousiumFooter from './components/YousiumFooter'
import './components/YousiumFooter.css'

import YousiumProtectedRoute from './components/YousiumProtectedRoute'
import './components/YousiumProtectedRoute.css'

import YousiumLogin from './pages/YousiumLogin'
import './pages/YousiumLogin.css'

import YousiumRegister from './pages/YousiumRegister'
import './pages/YousiumRegister.css'

import YousiumHome from './pages/YousiumHome'
import './pages/YousiumHome.css'

import YousiumWatching from './pages/YousiumWatching'
import './pages/YousiumWatching.css'

import YousiumChannel from './pages/YousiumChannel'
import './pages/YousiumChannel.css'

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
    <div className="global-app-yousium">
      <Routes>
        <Route path="login" element={<YousiumLogin />} />
        <Route path="register" element={<YousiumRegister />} />
        <Route path="*" element={<YousiumContent />} />
      </Routes>
      <YousiumFooter />
    </div>
  )
}
