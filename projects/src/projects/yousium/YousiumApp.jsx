
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import YousiumHeader from './components/YousiumHeader'
import YousiumProtectedRoute from './components/YousiumProtectedRoute'
import YousiumLogin from './pages/YousiumLogin'
import YousiumRegister from './pages/YousiumRegister'
import YousiumHome from './pages/YousiumHome'
import YousiumChannel from './pages/YousiumChannel'
import './yousium.css'

function YousiumContent() {
  const location = useLocation()
  const isChannelPage = /^\/yousium\/channel\//.test(location.pathname)

  return (
    <YousiumProtectedRoute>
      <>
        <div style={{ display: isChannelPage ? 'none' : 'block' }}>
          <YousiumHome hidden={isChannelPage} />
        </div>

        {isChannelPage && <YousiumChannel />}
      </>
    </YousiumProtectedRoute>
  )
}

export default function YousiumApp() {
  return (
    <div className="yousium-app">
      <YousiumHeader />

      <main className="yousium-main">
        <Routes>
          <Route path="login" element={<YousiumLogin />} />
          <Route path="register" element={<YousiumRegister />} />

          <Route path="*" element={<YousiumContent />} />
        </Routes>
      </main>
    </div>
  )
}
