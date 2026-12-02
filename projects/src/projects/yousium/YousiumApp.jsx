import { Routes, Route, useLocation, matchPath } from 'react-router-dom'
import YousiumHeader from './components/YousiumHeader'
import YousiumProtectedRoute from './components/YousiumProtectedRoute'
import YousiumLogin from './pages/YousiumLogin'
import YousiumRegister from './pages/YousiumRegister'
import YousiumHome from './pages/YousiumHome'
import YousiumChannel from './pages/YousiumChannel'
import './yousium.css'

function YousiumContent() {
  const location = useLocation()
  const channelMatch = matchPath(
    '/yousium/channel/:channelId',
    location.pathname
  )

  const isChannelPage = Boolean(channelMatch)
  const channelId = channelMatch?.params?.channelId

  return (
    <YousiumProtectedRoute>
      <>
        <div style={{display: isChannelPage ? 'none' : 'block',}}>
          <YousiumHome hidden={isChannelPage} />
        </div>

        {isChannelPage && channelId && (<YousiumChannel channelId={channelId} />)}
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
          <Route path="login" element={<YousiumLogin />}/>
          <Route path="register" element={<YousiumRegister />}/>
          <Route path="*" element={<YousiumContent />}/>
        </Routes>
      </main>
    </div>
  )
}
