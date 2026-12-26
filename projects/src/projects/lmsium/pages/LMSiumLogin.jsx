import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

export default function LMSiumLogin() {
  const navigate = useNavigate()
  const { login, user, loading: authLoading } = useAuth()

  const [form, setForm] = useState({
    email: '',
    password: '',
  })

  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!authLoading && user) {
    return <Navigate to="/lmsium" replace />
  }

  const handleChange = (event) => {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }))
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(form),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Не удалось войти')
      }

      login(data.token, data.user)
      navigate('/lmsium')
    } catch (err) {
      setError(err.message || 'Не удалось подключиться к серверу')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="lmsium-login-main">
      <form
        className="lmsium-login-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="lmsium-login-title-block">
          <p className="lmsium-login-title">Вход в LMSium</p>
          <p className="lmsium-login-subtitle">
            Войдите, используя аккаунт HAB
          </p>
        </div>

        <label className="lmsium-login-row">
          <span className="lmsium-login-row-txt">
            Электронная почта
          </span>

          <input
            className="lmsium-login-row-inp"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={form.email}
            onChange={handleChange}
            required
          />
        </label>

        <label className="lmsium-login-row">
          <span className="lmsium-login-row-txt">
            Пароль
          </span>

          <input
            className="lmsium-login-row-inp"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Ваш пароль"
            value={form.password}
            onChange={handleChange}
            required
          />
        </label>

        {error && (
          <p className="lmsium-login-error">
            {error}
          </p>
        )}

        <button
          className="lmsium-login-btn"
          type="submit"
          disabled={submitting}
        >
          {submitting ? 'Входим…' : 'Войти'}
        </button>

        <p className="lmsium-login-switch">
          Нет аккаунта?
          <Link
            to="/lmsium/register"
            className="lmsium-login-switch-link"
          >
            Зарегистрироваться
          </Link>
        </p>
      </form>
    </div>
  )
}