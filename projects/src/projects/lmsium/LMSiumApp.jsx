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

import LMSiumTasks from './pages/LMSiumTasks'
import './pages/LMSiumTasks.css'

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

export default function LMSiumApp() {
    const { user, loading } = useAuth()

    if (loading) {
        return <div className="lmsium-loading">Загрузка...</div>
    }

    return (
        <div className="global-app">
            <Routes>
                <Route
                    path="login"
                    element={
                        user
                            ? <Navigate to="/lmsium" replace />
                            : <LMSiumLogin />
                    }
                />

                <Route
                    path="register"
                    element={
                        user
                            ? <Navigate to="/lmsium" replace />
                            : <LMSiumRegister />
                    }
                />

                <Route
                    path="*"
                    element={
                        <ProtectedRoute>
                            <Routes>
                                <Route
                                    index
                                    element={<LMSiumSchedule />}
                                />

                                <Route
                                    path="tasks"
                                    element={<LMSiumTasks />}
                                />

                                <Route
                                    path="*"
                                    element={<Navigate to="/lmsium" replace />}
                                />
                            </Routes>
                        </ProtectedRoute>
                    }
                />
            </Routes>

            {user && <LMSiumFooter />}
        </div>
    )
}
