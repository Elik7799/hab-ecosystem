import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'
import { showError, showSuccess } from '../../../utils/ElysiumToast'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

export default function YousiumLogin() {
  const navigate = useNavigate()
  const { login, user, loading: authLoading } = useAuth()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!authLoading && user) return <Navigate to="/yousium" replace />

  const handleChange = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Не удалось войти')

      login(data.token, data.user)
      showSuccess('Добро пожаловать в YouSium!')
      navigate('/yousium')
    } catch (err) {
      const message = err.message || 'Не удалось подключиться к серверу'
      setError(message)
      showError(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="yousium-auth-page">
      <form className="yousium-auth-card" onSubmit={handleSubmit}>
        <div className="yousium-auth-mark">Y</div>
        <h1>Вход в YouSium</h1>
        <p className="yousium-auth-subtitle">Войдите, используя аккаунт HAB</p>

        <label className="yousium-field">
          <span>Электронная почта</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={form.email}
            onChange={handleChange}
            required
          />
        </label>

        <label className="yousium-field">
          <span>Пароль</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Ваш пароль"
            value={form.password}
            onChange={handleChange}
            required
          />
        </label>

        {error && <p className="yousium-form-error">{error}</p>}

        <button className="yousium-primary-button" type="submit" disabled={submitting}>
          {submitting ? 'Входим…' : 'Войти'}
        </button>

        <p className="yousium-auth-switch">
          Нет аккаунта? <Link to="/yousium/register">Зарегистрироваться</Link>
        </p>
      </form>
    </section>
  )
}
