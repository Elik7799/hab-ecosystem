
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PROJECTS } from '../projects'
import './Hab.css'
import './HabMobile.css'

const API_URL_BACKEND = 'https://hab-ecosystem.onrender.com/api'

function Hab() {
  const navigate = useNavigate()

  const [feedback, setFeedback] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault()

    const message = feedback.trim()

    if (message.length < 10) {
      setError('Минимум 10 символов')
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL_BACKEND}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Ошибка отправки')
      }

      setFeedback('')
      setSuccess(true)

    } catch (err) {
      console.error('Feedback error:', err)
      setError(err.message || 'Не удалось отправить сообщение')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="global-app">
      <div className="hab-main">
        {PROJECTS.map((project) => (
          <div
            key={project.id}
            className={project.disabled ? 'hab-card-disabled' : 'hab-card'}
            onClick={() => {
              if (!project.disabled && project.path) {
                navigate(project.path)
              }
            }}
          >
            <div className="hab-card-icon">{project.icon}</div>

            <div>
              <div className="hab-card-title">{project.title}</div>
              <div className="hab-card-description">
                {project.description}
              </div>
            </div>
          </div>
        ))}
      </div>

      <section className="hab-feedback">
        <h2>Есть идеи или нашли ошибку?</h2>
        {success ? (
          <div className="hab-feedback-success">
            Спасибо! Сообщение отправлено ❤️
          </div>
        ) : (
          <form onSubmit={handleFeedbackSubmit}>
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Напишите найденный баг, пожелание или просто свою идею..."
              minLength={10}
              maxLength={3000}
              required
            />

            <div className="hab-feedback-footer">
              <span className="hab-feedback-counter">
                {feedback.length} / 3000
              </span>

              <button
                type="submit"
                disabled={loading || feedback.trim().length < 10}
              >
                {loading ? 'Отправка...' : 'Отправить'}
              </button>
            </div>

            {error && (
              <div className="hab-feedback-error">
                {error}
              </div>
            )}
          </form>
        )}
      </section>
    </div>
  )
}

export default Hab
