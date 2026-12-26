
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '../elysium/context/ElysiumAuthContext'

import LMSiumFooter from './components/LMSiumFooter'
import './components/LMSiumFooter.css'

import LMSiumLogin from './pages/LMSiumLogin'
import './pages/LMSiumLogin.css'

import LMSiumRegister from './pages/LMSiumRegister'
import './pages/LMSiumRegister.css'

import LMSiumSchedule from './pages/LMSiumSchedule'
import './pages/LMSiumSchedule.css'

import './LMSiumApp.css'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <div className="lmsium-loading">Загрузка...</div>
  }

  if (!user) {
    return <Navigate to="/lmsium/login" replace />
  }

  return children
}

function LMSiumTasks() {
  return (
    <main className="lmsium-page">
      <h1>Задачи</h1>
      <p>Здесь будут твои задачи.</p>
    </main>
  )
}

export default function LMSiumApp() {
  return (
    <div className="global-app">
      <Routes>
        <Route path="login" element={<LMSiumLogin />} />

        <Route path="register" element={<LMSiumRegister />} />

        <Route
          path="tasks"
          element={
            <ProtectedRoute>
              <LMSiumTasks />
            </ProtectedRoute>
          }
        />

        <Route
          path="*"
          element={
            <ProtectedRoute>
              <LMSiumSchedule />
            </ProtectedRoute>
          }
        />

        <Route index element={<LMSiumSchedule />} />
      </Routes>

      <LMSiumFooter />
    </div>
  )
}
