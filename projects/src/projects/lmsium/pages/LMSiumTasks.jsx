
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
    Plus,
    X,
    Check,
    Pencil,
    Trash2,
    CalendarClock,
    Users,
} from 'lucide-react'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'
import './LMSiumTasks.css'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

const TASK_COLORS = [
    '#16a34a',
    '#2563eb',
    '#dc2626',
    '#9333ea',
    '#ea580c',
    '#db2777',
    '#0891b2',
    '#ca8a04',
]

const pad = (value) => String(value).padStart(2, '0')

function getDeadlineFields(value) {
    if (!value) {
        return { date: '', time: '' }
    }

    const date = new Date(value)

    return {
        date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
        time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    }
}

function formatDeadline(value) {
    if (!value) return 'Без срока'

    return new Date(value).toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    })
}

export default function LMSiumTasks() {
    const { token, user } = useAuth()

    const [tasks, setTasks] = useState([])
    const [friends, setFriends] = useState([])
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [modalOpen, setModalOpen] = useState(false)
    const [editingId, setEditingId] = useState(null)
    const [busyTaskId, setBusyTaskId] = useState(null)

    const [form, setForm] = useState({
        title: '',
        date: '',
        time: '',
        color: TASK_COLORS[0],
        participantIds: [],
    })

    const request = useCallback(async (url, options = {}) => {
        const response = await fetch(`${API_URL}${url}`, {
            ...options,
            headers: {
                ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                Authorization: `Bearer ${token}`,
                ...options.headers,
            },
        })

        const data = await response.json().catch(() => ({}))

        if (!response.ok) {
            throw new Error(data.error || 'Ошибка запроса')
        }

        return data
    }, [token])

    const loadTasks = useCallback(async () => {
        if (!token) return

        try {
            setError('')
            const data = await request('/lmsium/tasks')
            setTasks(data.tasks || [])
        } catch (err) {
            setError(err.message || 'Не удалось загрузить задачи')
        } finally {
            setLoading(false)
        }
    }, [request, token])

    useEffect(() => {
        loadTasks()
    }, [loadTasks])

    useEffect(() => {
        if (!token) return

        let cancelled = false

        const loadFriends = async () => {
            try {
                const data = await request('/friends')
                if (!cancelled) setFriends(data.friends || [])
            } catch (err) {
                console.error('LMSium friends:', err)
            }
        }

        loadFriends()

        return () => {
            cancelled = true
        }
    }, [request, token])

const sortedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
        // Незавершённые задачи всегда выше выполненных
        if (Boolean(a.completed_by_me) !== Boolean(b.completed_by_me)) {
            return a.completed_by_me ? 1 : -1
        }

        // Внутри каждой группы сортируем по сроку
        if (!a.deadline && !b.deadline) {
            return new Date(b.created_at) - new Date(a.created_at)
        }

        if (!a.deadline) return 1
        if (!b.deadline) return -1

        return new Date(a.deadline) - new Date(b.deadline)
    })
}, [tasks])

    const openCreate = () => {
        setEditingId(null)
        setForm({
            title: '',
            date: '',
            time: '',
            color: TASK_COLORS[0],
            participantIds: [],
        })
        setError('')
        setModalOpen(true)
    }

    const openEdit = (task) => {
        const deadline = getDeadlineFields(task.deadline)

        setEditingId(task.id)
        setForm({
            title: task.title || '',
            date: deadline.date,
            time: deadline.time,
            color: task.color || TASK_COLORS[0],
            participantIds: (task.participants || [])
                .map((person) => Number(person.id))
                .filter((id) => id !== Number(user?.id)),
        })
        setError('')
        setModalOpen(true)
    }

    const toggleFriend = (friendId) => {
        const id = Number(friendId)

        setForm((current) => ({
            ...current,
            participantIds: current.participantIds.includes(id)
                ? current.participantIds.filter((item) => item !== id)
                : [...current.participantIds, id],
        }))
    }

    const handleSave = async (event) => {
        event.preventDefault()

        if (!form.title.trim()) {
            setError('Введите название задачи')
            return
        }

        let deadline = null

        if (form.date || form.time) {
            if (!form.date || !form.time) {
                setError('Укажите и дату, и время срока')
                return
            }

            const parsed = new Date(`${form.date}T${form.time}`)

            if (Number.isNaN(parsed.getTime())) {
                setError('Проверьте дату и время')
                return
            }

            deadline = parsed.toISOString()
        }

        setSaving(true)
        setError('')

        try {
            const body = JSON.stringify({
                title: form.title.trim(),
                deadline,
                color: form.color,
                participantIds: form.participantIds,
            })

            await request(
                editingId
                    ? `/lmsium/tasks/${editingId}`
                    : '/lmsium/tasks',
                {
                    method: editingId ? 'PUT' : 'POST',
                    body,
                }
            )

            setModalOpen(false)
            await loadTasks()
        } catch (err) {
            setError(err.message || 'Не удалось сохранить задачу')
        } finally {
            setSaving(false)
        }
    }

    const toggleCompletion = async (task) => {
        setBusyTaskId(task.id)
        setError('')

        try {
            await request(`/lmsium/tasks/${task.id}/completion`, {
                method: 'PUT',
                body: JSON.stringify({
                    completed: !task.completed_by_me,
                }),
            })

            await loadTasks()
        } catch (err) {
            setError(err.message || 'Не удалось изменить статус задачи')
        } finally {
            setBusyTaskId(null)
        }
    }

    const deleteTask = async (task) => {
        if (!window.confirm(`Удалить задачу «${task.title}» у всех участников?`)) {
            return
        }

        setBusyTaskId(task.id)
        setError('')

        try {
            await request(`/lmsium/tasks/${task.id}`, {
                method: 'DELETE',
            })

            await loadTasks()
        } catch (err) {
            setError(err.message || 'Не удалось удалить задачу')
        } finally {
            setBusyTaskId(null)
        }
    }

    return (
        <main className="lmsium-tasks-main">
            <header className="lmsium-tasks-header">
                <div>
                    <h1 className="lmsium-tasks-title">Задачи</h1>
                    <p className="lmsium-tasks-subtitle">
                        Общие дела и личный прогресс
                    </p>
                </div>

                <button
                    type="button"
                    className="lmsium-tasks-add"
                    onClick={openCreate}
                >
                    <Plus size={19} />
                    Создать
                </button>
            </header>

            {error && (
                <p className="lmsium-tasks-error">{error}</p>
            )}

            {loading ? (
                <p className="lmsium-tasks-status">Загрузка задач…</p>
            ) : sortedTasks.length === 0 ? (
                <div className="lmsium-tasks-empty">
                    <ListChecksIcon />
                    <p>Пока нет задач</p>
                    <span>Создай задачу и пригласи друзей.</span>
                </div>
            ) : (
                <section className="lmsium-tasks-list">
                    {sortedTasks.map((task) => (
                        <article
                            className={`lmsium-task-card${task.completed_by_me ? ' is-completed' : ''}`}
                            key={task.id}
                            style={{ '--task-color': task.color }}
                        >
                            <button
                                type="button"
                                className="lmsium-task-check"
                                onClick={() => toggleCompletion(task)}
                                disabled={busyTaskId === task.id}
                                aria-label={
                                    task.completed_by_me
                                        ? 'Снять отметку выполнения'
                                        : 'Отметить выполненной'
                                }
                            >
                                {task.completed_by_me && <Check size={19} />}
                            </button>

                            <div className="lmsium-task-content">
                                <h2>{task.title}</h2>

                                <div className="lmsium-task-meta">
                                    <span>
                                        <CalendarClock size={15} />
                                        {formatDeadline(task.deadline)}
                                    </span>

                                    <span>
                                        <Users size={15} />
                                        {task.completed_count}/{task.participants_count}
                                    </span>
                                </div>

                                <div className="lmsium-task-participants">
                                    {(task.participants || []).map((person) => (
                                        <span key={person.id}>
                                            {person.name}
                                        </span>
                                    ))}
                                </div>
                            </div>

                            <div className="lmsium-task-actions">
                                <button
                                    type="button"
                                    onClick={() => openEdit(task)}
                                    aria-label="Редактировать задачу"
                                >
                                    <Pencil size={17} />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => deleteTask(task)}
                                    aria-label="Удалить задачу"
                                >
                                    <Trash2 size={17} />
                                </button>
                            </div>
                        </article>
                    ))}
                </section>
            )}

            {modalOpen && (
                <div
                    className="lmsium-tasks-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setModalOpen(false)
                        }
                    }}
                >
                    <form
                        className="lmsium-tasks-modal"
                        onSubmit={handleSave}
                    >
                        <div className="lmsium-tasks-modal-header">
                            <h2>
                                {editingId ? 'Редактировать задачу' : 'Новая задача'}
                            </h2>

                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                aria-label="Закрыть"
                            >
                                <X />
                            </button>
                        </div>

                        <label className="lmsium-tasks-field">
                            Название
                            <input
                                type="text"
                                maxLength={150}
                                value={form.title}
                                onChange={(event) => setForm({
                                    ...form,
                                    title: event.target.value,
                                })}
                                placeholder="Например, подготовить проект"
                                required
                            />
                        </label>

                        <div className="lmsium-tasks-date-row">
                            <label className="lmsium-tasks-field">
                                Дата (необязательно)
                                <input
                                    type="date"
                                    value={form.date}
                                    onChange={(event) => setForm({
                                        ...form,
                                        date: event.target.value,
                                    })}
                                />
                            </label>

                            <label className="lmsium-tasks-field">
                                Время
                                <input
                                    type="time"
                                    value={form.time}
                                    onChange={(event) => setForm({
                                        ...form,
                                        time: event.target.value,
                                    })}
                                />
                            </label>
                        </div>

                        <div className="lmsium-tasks-field">
                            Цвет
                            <div className="lmsium-tasks-colors">
                                {TASK_COLORS.map((color) => (
                                    <button
                                        type="button"
                                        key={color}
                                        className={
                                            form.color === color ? 'selected' : ''
                                        }
                                        style={{ background: color }}
                                        onClick={() => setForm({
                                            ...form,
                                            color,
                                        })}
                                        aria-label={`Выбрать цвет ${color}`}
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="lmsium-tasks-field">
                            Участники
                            <div className="lmsium-tasks-friends">
                                {friends.length === 0 ? (
                                    <span>Подтверждённых друзей пока нет.</span>
                                ) : (
                                    friends.map((friend) => (
                                        <label key={friend.id}>
                                            <input
                                                type="checkbox"
                                                checked={form.participantIds.includes(
                                                    Number(friend.id)
                                                )}
                                                onChange={() => toggleFriend(friend.id)}
                                            />
                                            {friend.name}
                                        </label>
                                    ))
                                )}
                            </div>
                        </div>

                        {error && (
                            <p className="lmsium-tasks-error">{error}</p>
                        )}

                        <button
                            type="submit"
                            className="lmsium-tasks-submit"
                            disabled={saving}
                        >
                            {saving ? 'Сохраняем…' : 'Сохранить задачу'}
                        </button>
                    </form>
                </div>
            )}
        </main>
    )
}

function ListChecksIcon() {
    return (
        <div className="lmsium-tasks-empty-icon">
            <Check size={30} />
        </div>
    )
}
