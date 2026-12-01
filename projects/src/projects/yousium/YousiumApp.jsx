import { Navigate, Route, Routes } from 'react-router-dom'
import YousiumHeader from './components/YousiumHeader'
import YousiumProtectedRoute from './components/YousiumProtectedRoute'
import YousiumLogin from './pages/YousiumLogin'
import YousiumRegister from './pages/YousiumRegister'
import YousiumHome from './pages/YousiumHome'
import YousiumChannel from './pages/YousiumChannel'
import './yousium.css'

export default function YousiumApp() {
  return (
    <div className="yousium-app">
      <YousiumHeader />
      <main className="yousium-main">
        <Routes>
          <Route path="login" element={<YousiumLogin />} />
          <Route path="register" element={<YousiumRegister />} />
          <Route path="channel/:channelId" element={<YousiumProtectedRoute><YousiumChannel /></YousiumProtectedRoute>} />
          <Route index element={<YousiumProtectedRoute><YousiumHome /></YousiumProtectedRoute>} />
          <Route path="*" element={<Navigate to="/yousium" replace />} />
        </Routes>
      </main>
    </div>
  )
}
