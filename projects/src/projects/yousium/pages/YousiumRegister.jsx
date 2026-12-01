import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'
import { showError, showSuccess } from '../../../utils/ElysiumToast'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

export default function YousiumRegister() {
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!authLoading && user) return <Navigate to="/yousium" replace />

  const handleChange = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
    setErrors((current) => ({ ...current, [event.target.name]: '' }))
    setServerError('')
  }

  const validate = () => {
    const next = {}
    if (!form.name.trim()) next.name = 'Введите ник'
    else if (form.name.trim().length < 3) next.name = 'Ник должен содержать минимум 3 символа'
    else if (!/^[a-zA-Z0-9_]+$/.test(form.name.trim())) next.name = 'Разрешены латинские буквы, цифры и _'

    if (!form.email.trim()) next.email = 'Введите email'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Некорректный email'

    if (!form.password) next.password = 'Введите пароль'
    else if (form.password.length < 6) next.password = 'Минимум 6 символов'

    if (form.password !== form.confirmPassword) next.confirmPassword = 'Пароли не совпадают'
    return next
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const nextErrors = validate()
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors)
      return
    }

    setSubmitting(true)
    setServerError('')
    try {
      const response = await fetch(`${API_URL}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Ошибка регистрации')

      showSuccess('Аккаунт создан. Теперь войдите.')
      navigate('/yousium/login')
    } catch (err) {
      const message = err.message || 'Не удалось подключиться к серверу'
      setServerError(message)
      showError(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="yousium-auth-page">
      <form className="yousium-auth-card yousium-register-card" onSubmit={handleSubmit}>
        <div className="yousium-auth-mark">Y</div>
        <h1>Регистрация</h1>
        <p className="yousium-auth-subtitle">Создайте общий аккаунт HAB</p>

        <label className="yousium-field">
          <span>Ник</span>
          <input name="name" type="text" autoComplete="username" placeholder="elik" value={form.name} onChange={handleChange} required />
          {errors.name && <small>{errors.name}</small>}
        </label>

        <label className="yousium-field">
          <span>Электронная почта</span>
          <input name="email" type="email" autoComplete="email" placeholder="ivan@example.com" value={form.email} onChange={handleChange} required />
          {errors.email && <small>{errors.email}</small>}
        </label>

        <label className="yousium-field">
          <span>Пароль</span>
          <input name="password" type="password" autoComplete="new-password" placeholder="Минимум 6 символов" value={form.password} onChange={handleChange} required />
          {errors.password && <small>{errors.password}</small>}
        </label>

        <label className="yousium-field">
          <span>Повторите пароль</span>
          <input name="confirmPassword" type="password" autoComplete="new-password" placeholder="Повторите пароль" value={form.confirmPassword} onChange={handleChange} required />
          {errors.confirmPassword && <small>{errors.confirmPassword}</small>}
        </label>

        {serverError && <p className="yousium-form-error">{serverError}</p>}

        <button className="yousium-primary-button" type="submit" disabled={submitting}>
          {submitting ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
        </button>

        <p className="yousium-auth-switch">
          Уже есть аккаунт? <Link to="/yousium/login">Войти</Link>
        </p>
      </form>
    </section>
  )
}
