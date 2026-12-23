import { Routes, Route } from 'react-router-dom'

import './components/ElysiumCardImage.css'
import './components/ElysiumNotificationsBell.css'
import './components/ElysiumSkeleton.css'

import ElysiumFooter from './components/ElysiumFooter'
import './components/ElysiumFooter.css'

import ElysiumProtectedRoute from './components/ElysiumProtectedRoute'
import './components/ElysiumProtectedRoute.css'

import ElysiumDroppedSeries from './pages/DroppedSeries'
import './pages/DroppedSeries.css'

import ElysiumFriends from './pages/Friends'
import './pages/Friends.css'

import ElysiumImport from './pages/Import'
import './pages/Import.css'

import ElysiumLogin from './pages/ElysiumLogin'
import './pages/ElysiumLogin.css'

import ElysiumMain from './pages/Main'
import './pages/Main.css'

import ElysiumMatch from './pages/Match'
import './pages/Match.css'

import ElysiumMovieDetail from './pages/MovieDetail'
import './pages/MovieDetail.css'

import ElysiumMyMovies from './pages/MyMovies'
import './pages/MyMovies.css'

import ElysiumMySeries from './pages/MySeries'
import './pages/MySeries.css'

import ElysiumMySeriesPlanned from './pages/MySeriesPlanned'
import './pages/MySeriesPlanned.css'

import ElysiumProfile from './pages/Profile'
import './pages/Profile.css'

import ElysiumRegister from './pages/ElysiumRegister'
import './pages/ElysiumRegister.css'


function ElysiumApp() {
  return (
    <div className="elysium-app-wrapper">
      <main className="elysium-app-main">
        <div className='global-app'>
          <Routes>
            <Route path="login" element={<ElysiumLogin />} />
            <Route path="register" element={<ElysiumRegister />} />
            <Route index element={<ElysiumProtectedRoute><ElysiumMain /></ElysiumProtectedRoute>} />
            <Route path="movie/:id" element={<ElysiumProtectedRoute><ElysiumMovieDetail dbType="FILM" /></ElysiumProtectedRoute>} />
            <Route path="serial/:id" element={<ElysiumProtectedRoute><ElysiumMovieDetail dbType="TV_SERIES" /></ElysiumProtectedRoute>} />
            <Route path="friends" element={<ElysiumProtectedRoute><ElysiumFriends /></ElysiumProtectedRoute>} />
            <Route path="match" element={<ElysiumProtectedRoute><ElysiumMatch /></ElysiumProtectedRoute>} />
            <Route path="profile" element={<ElysiumProtectedRoute><ElysiumProfile /></ElysiumProtectedRoute>} />
            <Route path="profile/:id" element={<ElysiumProtectedRoute><ElysiumProfile /></ElysiumProtectedRoute>} />
            <Route path="my-series" element={<ElysiumProtectedRoute><ElysiumMySeries /></ElysiumProtectedRoute>} />
            <Route path="import" element={<ElysiumProtectedRoute><ElysiumImport /></ElysiumProtectedRoute>} />
            <Route path="my-movies" element={<ElysiumProtectedRoute><ElysiumMyMovies /></ElysiumProtectedRoute>} />
            <Route path="dropped-series" element={<ElysiumProtectedRoute><ElysiumDroppedSeries /></ElysiumProtectedRoute>} />
            <Route path="planned-series" element={<ElysiumProtectedRoute><ElysiumMySeriesPlanned /></ElysiumProtectedRoute>} />
          </Routes>
        </div>
      </main>
      <ElysiumFooter/>
    </div>
  )
}

export default ElysiumApp