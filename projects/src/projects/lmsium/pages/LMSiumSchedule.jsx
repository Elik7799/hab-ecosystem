import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { useAuth } from '../../elysium/context/ElysiumAuthContext'
import './LMSiumSchedule.css'

const API_URL = import.meta.env.VITE_API_URL || 'https://hab-ecosystem.onrender.com/api'

const MONTHS = [
    'Январь', 'Февраль', 'Март', 'Апрель',
    'Май', 'Июнь', 'Июль', 'Август',
    'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
]

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

const EVENT_COLORS = [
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

const dateKey = (date) => (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
)

const formatShortDate = (date) => (
    `${pad(date.getDate())}.${pad(date.getMonth() + 1)}`
)

const getMonthDates = (year, month) => {
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    return Array.from({ length: daysInMonth }, (_, index) => (
        new Date(year, month, index + 1)
    ))
}

const getWeekDates = (date) => {
    const monday = new Date(date)
    const offset = (monday.getDay() + 6) % 7

    monday.setDate(monday.getDate() - offset)

    return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(monday)
        day.setDate(monday.getDate() + index)
        return day
    })
}

const formatTime = (value) => (
    new Date(value).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
    })
)

const addMinutesToTime = (time, minutesToAdd) => {
    const [hours, minutes] = time.split(':').map(Number)
    const totalMinutes = hours * 60 + minutes + minutesToAdd

    const resultHours = Math.floor(totalMinutes / 60) % 24
    const resultMinutes = totalMinutes % 60

    return `${pad(resultHours)}:${pad(resultMinutes)}`
}

export default function LMSiumSchedule() {
    const { token } = useAuth()

    const today = new Date()
    const requestId = useRef(0)

    const [viewMode, setViewMode] = useState(() => {
        const saved = localStorage.getItem('lmsium-schedule-view-mode')
        return ['M', 'W', 'D'].includes(saved) ? saved : 'M'
    })

    const [selectedDate, setSelectedDate] = useState(today)

    const [currentMonth, setCurrentMonth] = useState(
        new Date(today.getFullYear(), today.getMonth(), 1)
    )

    const [events, setEvents] = useState([])
    const [friends, setFriends] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [modalOpen, setModalOpen] = useState(false)
    const [saving, setSaving] = useState(false)
    const [editingEventId, setEditingEventId] = useState(null)
    const [selectedEvent, setSelectedEvent] = useState(null)
    const [deleting, setDeleting] = useState(false)

    const [form, setForm] = useState({
        title: '',
        link: '',
        date: dateKey(today),
        startTime: '09:00',
        endTime: '10:30',
        color: '#16a34a',
        participantIds: [],
        recurrence: 'none',
        repeatUntil: '',
    })

    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()

    const dates = useMemo(() => {
        if (viewMode === 'M') {
            return getMonthDates(year, month)
        }

        if (viewMode === 'W') {
            return getWeekDates(selectedDate)
        }

        return [new Date(selectedDate)]
    }, [viewMode, year, month, selectedDate])

    const calendarCells = useMemo(() => {
        if (viewMode !== 'M') return dates

        const firstDayOffset = (
            new Date(year, month, 1).getDay() + 6
        ) % 7

        return [
            ...Array.from({ length: firstDayOffset }, (_, index) => ({
                empty: true,
                id: `empty-${index}`,
            })),
            ...dates,
        ]
    }, [dates, viewMode, year, month])

    // Защита от устаревших запросов:
    // ответ предыдущего периода не сможет перезаписать новый.
    const loadEvents = useCallback(async () => {
        if (!token || !dates.length) return

        const currentRequestId = ++requestId.current

        setLoading(true)
        setError('')

        const firstDate = dates[0]
        const lastDate = dates[dates.length - 1]

        const from = new Date(
            firstDate.getFullYear(),
            firstDate.getMonth(),
            firstDate.getDate(),
            0, 0, 0, 0
        )

        const to = new Date(
            lastDate.getFullYear(),
            lastDate.getMonth(),
            lastDate.getDate() + 1,
            0, 0, 0, 0
        )

        try {
            const response = await fetch(
                `${API_URL}/lmsium/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            )

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.error || 'Не удалось загрузить события')
            }

            if (currentRequestId !== requestId.current) return

            setEvents(data.events || [])
        } catch (err) {
            if (currentRequestId !== requestId.current) return

            setError(err.message || 'Ошибка загрузки расписания')
        } finally {
            if (currentRequestId === requestId.current) {
                setLoading(false)
            }
        }
    }, [token, dates])

    useEffect(() => {
        loadEvents()
    }, [loadEvents])

    useEffect(() => {
        if (!token) return

        let cancelled = false

        const loadFriends = async () => {
            try {
                const response = await fetch(`${API_URL}/friends`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                })

                const data = await response.json()

                if (!response.ok) {
                    throw new Error(data.error || 'Не удалось загрузить друзей')
                }

                if (!cancelled) {
                    setFriends(data.friends || [])
                }
            } catch (err) {
                if (!cancelled) {
                    console.error('LMSium friends:', err)
                }
            }
        }

        loadFriends()

        return () => {
            cancelled = true
        }
    }, [token])

    useEffect(() => {
        localStorage.setItem('lmsium-schedule-view-mode', viewMode)
    }, [viewMode])

    const eventsByDate = useMemo(() => {
        const result = {}

        events.forEach((event) => {
            const key = dateKey(new Date(event.starts_at))

            if (!result[key]) result[key] = []
            result[key].push(event)
        })

        Object.values(result).forEach((dayEvents) => {
            dayEvents.sort(
                (a, b) => new Date(a.starts_at) - new Date(b.starts_at)
            )
        })

        return result
    }, [events])

    const changePeriod = (offset) => {
        if (viewMode === 'M') {
            setCurrentMonth(new Date(year, month + offset, 1))
            return
        }

        const nextDate = new Date(selectedDate)

        if (viewMode === 'W') {
            nextDate.setDate(nextDate.getDate() + offset * 7)
        } else {
            nextDate.setDate(nextDate.getDate() + offset)
        }

        setSelectedDate(nextDate)
        setCurrentMonth(new Date(
            nextDate.getFullYear(),
            nextDate.getMonth(),
            1
        ))
    }

    const selectViewMode = (mode) => {
        setViewMode(mode)

        setCurrentMonth(new Date(
            selectedDate.getFullYear(),
            selectedDate.getMonth(),
            1
        ))
    }

    const openCreateModal = (date = today) => {
        setEditingEventId(null)
        setForm({
            title: '',
            link: '',
            date: dateKey(date),
            startTime: '09:00',
            endTime: '10:30',
            color: '#16a34a',
            participantIds: [],
            recurrence: 'none',
            repeatUntil: '',
        })

        setError('')
        setModalOpen(true)
    }

    const handleDayClick = (date) => {
        setSelectedDate(date)

        setCurrentMonth(new Date(
            date.getFullYear(),
            date.getMonth(),
            1
        ))

        if (viewMode !== 'D') {
            setViewMode('D')
        } else {
            openCreateModal(date)
        }
    }

    const toggleFriend = (friendId) => {
        setForm((current) => ({
            ...current,
            participantIds: current.participantIds.includes(friendId)
                ? current.participantIds.filter((id) => id !== friendId)
                : [...current.participantIds, friendId],
        }))
    }

    const toLocalDateTimeFields = (value) => {
        const date = new Date(value)
        return {
            date: dateKey(date),
            time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
        }
    }

    const openEditModal = (item) => {
        const start = toLocalDateTimeFields(item.starts_at)
        const end = toLocalDateTimeFields(item.ends_at)
        const existingParticipants = (item.participants || []).map((person) => ({
            id: Number(person.id),
            name: person.name,
        }))

        setSelectedEvent(null)
        setEditingEventId(item.id)
        setForm({
            title: item.title || '',
            link: item.link || '',
            date: start.date,
            startTime: start.time,
            endTime: end.time,
            color: item.color || '#16a34a',
            participantIds: existingParticipants.map((person) => person.id),
            recurrence: 'none',
            repeatUntil: '',
        })
        setFriends((current) => {
            const merged = new Map(current.map((friend) => [Number(friend.id), friend]))
            existingParticipants.forEach((person) => {
                if (!merged.has(person.id)) merged.set(person.id, person)
            })
            return [...merged.values()]
        })
        setError('')
        setModalOpen(true)
    }

    const handleSaveEvent = async (event) => {
        event.preventDefault()

        if (!form.title.trim()) {
            setError('Введите название события')
            return
        }

        const startsAt = new Date(`${form.date}T${form.startTime}`)
        const endsAt = new Date(`${form.date}T${form.endTime}`)

        if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
            setError('Проверьте дату и время события')
            return
        }
        if (endsAt <= startsAt) endsAt.setDate(endsAt.getDate() + 1)

        const isEditing = editingEventId !== null
        let occurrences = [{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }]

        if (!isEditing && form.recurrence !== 'none') {
            if (!form.repeatUntil || form.repeatUntil < form.date) {
                setError('Укажите конечную дату повторения не раньше даты события')
                return
            }

            const [year, month, day] = form.date.split('-').map(Number)
            const startTime = form.startTime
            const endTime = form.endTime
            const endDayOffset = endsAt.getDate() !== startsAt.getDate() ? 1 : 0
            const until = new Date(`${form.repeatUntil}T00:00:00`)
            const dates = []
            const cursor = new Date(year, month - 1, day)

            while (cursor <= until) {
                const occurrenceDate = new Date(cursor)
                const occurrenceStart = new Date(
                    occurrenceDate.getFullYear(),
                    occurrenceDate.getMonth(),
                    occurrenceDate.getDate(),
                    Number(startTime.slice(0, 2)),
                    Number(startTime.slice(3, 5))
                )
                const occurrenceEnd = new Date(
                    occurrenceDate.getFullYear(),
                    occurrenceDate.getMonth(),
                    occurrenceDate.getDate() + endDayOffset,
                    Number(endTime.slice(0, 2)),
                    Number(endTime.slice(3, 5))
                )
                dates.push({
                    startsAt: occurrenceStart.toISOString(),
                    endsAt: occurrenceEnd.toISOString(),
                })

                if (form.recurrence === 'weekly') {
                    cursor.setDate(cursor.getDate() + 7)
                } else if (form.recurrence === 'monthly') {
                    const targetDay = day
                    const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
                    let daysInMonth = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate()
                    while (targetDay > daysInMonth) {
                        nextMonth.setMonth(nextMonth.getMonth() + 1)
                        daysInMonth = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate()
                    }
                    cursor.setFullYear(nextMonth.getFullYear(), nextMonth.getMonth(), targetDay)
                } else if (form.recurrence === 'yearly') {
                    let nextYear = cursor.getFullYear() + 1
                    while (day > new Date(nextYear, month, 0).getDate()) {
                        nextYear += 1
                    }
                    cursor.setFullYear(nextYear, month - 1, day)
                } else {
                    break
                }
            }
            occurrences = dates
        }

        let normalizedLink = form.link.trim()

        if (normalizedLink) {
            if (!/^https?:\/\//i.test(normalizedLink)) {
                normalizedLink = `https://${normalizedLink}`
            }

            try {
                const parsedLink = new URL(normalizedLink)

                if (!['http:', 'https:'].includes(parsedLink.protocol)) {
                    throw new Error()
                }
            } catch {
                setError('Введите корректную ссылку')
                return
            }
        }

        setSaving(true)
        setError('')

        try {
            const response = await fetch(
                isEditing
                    ? `${API_URL}/lmsium/events/${editingEventId}`
                    : `${API_URL}/lmsium/events`,
                {
                    method: isEditing ? 'PUT' : 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        title: form.title.trim(),
                        link: normalizedLink || null,
                        startsAt: startsAt.toISOString(),
                        endsAt: endsAt.toISOString(),
                        color: form.color,
                        participantIds: form.participantIds,
                        occurrences: isEditing ? undefined : occurrences,
                    }),
                }
            )
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Не удалось сохранить событие')

            setModalOpen(false)
            setEditingEventId(null)
            await loadEvents()
        } catch (err) {
            setError(err.message || 'Ошибка сохранения события')
        } finally {
            setSaving(false)
        }
    }

    const handleDeleteEvent = async () => {
        if (!selectedEvent) return
        setDeleting(true)
        setError('')
        try {
            const response = await fetch(`${API_URL}/lmsium/events/${selectedEvent.id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
            })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Не удалось удалить событие')
            setSelectedEvent(null)
            await loadEvents()
        } catch (err) {
            setError(err.message || 'Ошибка удаления события')
        } finally {
            setDeleting(false)
        }
    }

    const renderScheduleDay = (date) => {
        const key = dateKey(date)
        const dayEvents = eventsByDate[key] || []
        const isToday = key === dateKey(today)
        const classes = [
            'lmsium-schedule-day',
            isToday ? 'lmsium-schedule-day-today' : '',
            viewMode === 'D' ? 'lmsium-schedule-day-selected' : '',
        ].filter(Boolean).join(' ')

        const content = (
            <>
                <span className="lmsium-schedule-day-number">
                    {viewMode === 'D'
                        ? date.toLocaleDateString('ru-RU', { weekday: 'long' })
                        : date.getDate()}
                    {viewMode === 'W' && dayEvents.length > 0 && (
                        <span className="lmsium-schedule-event-count">{dayEvents.length}</span>
                    )}
                </span>
                <span className="lmsium-schedule-day-events">
                    {viewMode === 'M' && dayEvents.length > 0 && (
                        <span className="lmsium-schedule-month-count">{dayEvents.length}</span>
                    )}
                    {viewMode === 'W' && dayEvents.slice(0, 2).map((item) => (
                        <span className="lmsium-schedule-event lmsium-schedule-event-clickable" key={item.id}
                            role="button" tabIndex={0}
                            onClick={(event) => { event.stopPropagation(); setSelectedEvent(item); setError('') }}
                            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setSelectedEvent(item); setError('') } }}
                            style={{ backgroundColor: item.color || '#16a34a' }}
                            title={`${item.title} (${formatTime(item.starts_at)})`}>
                            <span>{formatTime(item.starts_at)}</span> {item.title}
                        </span>
                    ))}
                    {viewMode === 'D' && dayEvents.length === 0 && (
                        <span className="lmsium-schedule-empty-day">На этот день событий нет</span>
                    )}
                    {viewMode === 'D' && dayEvents.map((item) => (
                        <div className="lmsium-schedule-event-wrapper" key={item.id}>
                            <button
                                type="button"
                                className="lmsium-schedule-event lmsium-schedule-event-button"
                                style={{ backgroundColor: item.color || '#16a34a' }}
                                title={`${item.title} (${formatTime(item.starts_at)})`}
                                onClick={(event) => {
                                    event.stopPropagation()
                                    setSelectedEvent(item)
                                    setError('')
                                }}
                            >
                                <span>
                                    <strong>{formatTime(item.starts_at)} – {formatTime(item.ends_at)}</strong> {' '} {item.title}
                                </span>
                                
                                {item.link && (
                                <a
                                    className="lmsium-schedule-event-link"
                                    href={item.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    Открыть ссылку
                                </a>
                            )}
                            </button>
                        </div>
                    ))}
                </span>
            </>
        )

        if (viewMode === 'D') {
            return (
                <div key={key} className={classes} onClick={() => handleDayClick(date)}>
                    {content}
                </div>
            )
        }
        return (
            <button type="button" key={key} className={classes} onClick={() => handleDayClick(date)}>
                {content}
            </button>
        )
    }

    return (
        <main className="lmsium-schedule-main">
            <div className="lmsium-schedule-header">
                <div>
                    <h1 className="lmsium-schedule-title">
                        Расписание
                    </h1>
                </div>

                <div className="lmsium-schedule-actions">
                    <button
                        type="button"
                        className="lmsium-schedule-add-button"
                        onClick={() => openCreateModal(
                            viewMode === 'D' ? selectedDate : today
                        )}
                    >
                        <Plus size={19} />
                        <span>Создать событие</span>
                    </button>

                    <div className="lmsium-schedule-view-switch">
                        {[
                            { mode: 'M', label: 'Месяц' },
                            { mode: 'W', label: 'Неделя' },
                            { mode: 'D', label: 'День' },
                        ].map(({ mode, label }) => (
                            <button
                                key={mode}
                                type="button"
                                className={`lmsium-schedule-view-button ${viewMode === mode ? 'active' : ''}`}
                                onClick={() => selectViewMode(mode)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <section className="lmsium-schedule-calendar">
                <div className="lmsium-schedule-toolbar">
                    <div className="lmsium-schedule-heading">
                        {viewMode === 'M' && (
                            <h2 className="lmsium-schedule-month-title">
                                {MONTHS[month]} {year}
                            </h2>
                        )}

                        {viewMode === 'W' && (
                            <>
                                <h2 className="lmsium-schedule-month-title">
                                    {MONTHS[selectedDate.getMonth()]} {selectedDate.getFullYear()}
                                </h2>

                                <p className="lmsium-schedule-week-range">
                                    {formatShortDate(dates[0])} - {formatShortDate(dates[6])}
                                </p>
                            </>
                        )}

                        {viewMode === 'D' && (
                            <h2 className="lmsium-schedule-month-title">
                                {selectedDate.toLocaleDateString('ru-RU', {
                                    day: 'numeric',
                                    month: 'long',
                                    year: 'numeric',
                                })}
                            </h2>
                        )}
                    </div>

                    <div className="lmsium-schedule-controls">
                        <button
                            type="button"
                            onClick={() => changePeriod(-1)}
                            aria-label="Назад"
                        >
                            <ChevronLeft />
                        </button>

                        <button
                            type="button"
                            onClick={() => changePeriod(1)}
                            aria-label="Вперёд"
                        >
                            <ChevronRight />
                        </button>
                    </div>
                </div>

                {viewMode === 'W' ? (
                    <>
                        <div className="lmsium-schedule-week-desktop">
                            <div className="lmsium-schedule-grid">
                                {WEEKDAYS.map((day) => (
                                    <div
                                        className="lmsium-schedule-weekday"
                                        key={day}
                                    >
                                        {day}
                                    </div>
                                ))}

                                {dates.map((date) => renderScheduleDay(date))}
                            </div>
                        </div>

                        <div className="lmsium-schedule-week-mobile">
                            {[dates.slice(0, 4), dates.slice(4, 7)].map((week, index) => (
                                <div
                                    className={`lmsium-schedule-week-mobile-group ${week.length === 3 ? 'three-days' : ''}`}
                                    key={index}
                                >
                                    <div className="lmsium-schedule-week-mobile-labels">
                                        {week.map((date) => (
                                            <div
                                                className="lmsium-schedule-weekday"
                                                key={dateKey(date)}
                                            >
                                                {WEEKDAYS[(date.getDay() + 6) % 7]}
                                            </div>
                                        ))}
                                    </div>

                                    <div className="lmsium-schedule-week-mobile-days">
                                        {week.map((date) => renderScheduleDay(date))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                ) : (
                    <div className={`lmsium-schedule-grid ${viewMode === 'D' ? 'lmsium-schedule-grid-day' : ''}`}>
                        {viewMode === 'M' && WEEKDAYS.map((day) => (
                            <div
                                className="lmsium-schedule-weekday"
                                key={day}
                            >
                                {day}
                            </div>
                        ))}

                        {calendarCells.map((date) => {
                            if (date.empty) {
                                return (
                                    <div
                                        className="lmsium-schedule-day-empty"
                                        key={date.id}
                                    />
                                )
                            }

                            return renderScheduleDay(date)
                        })}
                    </div>
                )}

                {loading && (
                    <p className="lmsium-schedule-status">
                        Загружаем события…
                    </p>
                )}

                {error && !modalOpen && (
                    <p className="lmsium-schedule-error">
                        {error}
                    </p>
                )}
            </section>

            {modalOpen && (
                <div
                    className="lmsium-schedule-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setModalOpen(false)
                            setError('')
                        }
                    }}
                >
                    <form
                        className="lmsium-schedule-event-form"
                        onSubmit={handleSaveEvent}
                    >
                        <div className="lmsium-schedule-form-header">
                            <h2>{editingEventId !== null ? 'Редактировать событие' : 'Новое событие'}</h2>

                            <button
                                type="button"
                                onClick={() => {
                                    setModalOpen(false)
                                    setError('')
                                }}
                                aria-label="Закрыть"
                            >
                                <X />
                            </button>
                        </div>

                        <label className="lmsium-schedule-field">
                            <span>Название события</span>

                            <input
                                type="text"
                                maxLength={150}
                                placeholder="Например, встреча с друзьями"
                                value={form.title}
                                onChange={(event) => setForm({
                                    ...form,
                                    title: event.target.value,
                                })}
                                required
                            />
                        </label>

                        <label className="lmsium-schedule-field">
                            <span>Ссылка (необязательно)</span>

                            <input
                                type="url"
                                placeholder="https://example.com"
                                value={form.link}
                                onChange={(event) => setForm((current) => ({
                                    ...current,
                                    link: event.target.value,
                                }))}
                            />
                        </label>

                        <label className="lmsium-schedule-field">
                            <span>Дата</span>

                            <input
                                type="date"
                                value={form.date}
                                onChange={(event) => setForm({
                                    ...form,
                                    date: event.target.value,
                                })}
                                required
                            />
                        </label>

                        <div className="lmsium-schedule-time-row">
                            <label className="lmsium-schedule-field">
                                <span>Начало</span>

                                <input
                                    type="time"
                                    value={form.startTime}
                                    onChange={(event) => {
                                        const startTime = event.target.value

                                        setForm((current) => ({
                                            ...current,
                                            startTime,
                                            endTime: addMinutesToTime(startTime, 90),
                                        }))
                                    }}
                                    required
                                />
                            </label>

                            <label className="lmsium-schedule-field">
                                <span>Окончание</span>

                                <input
                                    type="time"
                                    value={form.endTime}
                                    onChange={(event) => setForm({
                                        ...form,
                                        endTime: event.target.value,
                                    })}
                                    required
                                />
                            </label>
                        </div>

                        {!editingEventId && (
                            <>
                                <label className="lmsium-schedule-field">
                                    <span>Повторение</span>
                                    <select
                                        value={form.recurrence}
                                        onChange={(event) => setForm((current) => ({
                                            ...current,
                                            recurrence: event.target.value,
                                            repeatUntil: event.target.value === 'none' ? '' : current.repeatUntil,
                                        }))}
                                    >
                                        <option value="none">Нет</option>
                                        <option value="weekly">Каждую неделю</option>
                                        <option value="monthly">Каждый месяц</option>
                                        <option value="yearly">Каждый год</option>
                                    </select>
                                </label>

                                {form.recurrence !== 'none' && (
                                    <label className="lmsium-schedule-field">
                                        <span>Повторять до</span>
                                        <input
                                            type="date"
                                            min={form.date}
                                            value={form.repeatUntil}
                                            onChange={(event) => setForm((current) => ({
                                                ...current,
                                                repeatUntil: event.target.value,
                                            }))}
                                            required
                                        />
                                        <small className="lmsium-schedule-repeat-hint">
                                            Дата окончания включается, если на неё приходится очередное событие.
                                        </small>
                                    </label>
                                )}
                            </>
                        )}

                        <div className="lmsium-schedule-field">
                            <span>Цвет события</span>

                            <div className="lmsium-schedule-color-list">
                                {EVENT_COLORS.map((color) => (
                                    <button
                                        key={color}
                                        type="button"
                                        className={`lmsium-schedule-color-option ${form.color === color ? 'selected' : ''}`}
                                        style={{ backgroundColor: color }}
                                        onClick={() => setForm((current) => ({
                                            ...current,
                                            color,
                                        }))}
                                        aria-label={`Выбрать цвет ${color}`}
                                        aria-pressed={form.color === color}
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="lmsium-schedule-field">
                            <span>Пригласить друзей</span>

                            {friends.length === 0 ? (
                                <p className="lmsium-schedule-no-friends">
                                    Пока нет подтверждённых друзей
                                </p>
                            ) : (
                                <div className="lmsium-schedule-friends-list">
                                    {friends.map((friend) => (
                                        <label
                                            className="lmsium-schedule-friend-option"
                                            key={friend.id}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={form.participantIds.includes(friend.id)}
                                                onChange={() => toggleFriend(friend.id)}
                                            />

                                            <span>@{friend.name}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>

                        {error && (
                            <p className="lmsium-schedule-error">
                                {error}
                            </p>
                        )}

                        <button
                            type="submit"
                            className="lmsium-schedule-submit"
                            disabled={saving}
                        >
                            {saving ? 'Сохраняем…' : (editingEventId !== null ? 'Сохранить изменения' : 'Создать событие')}
                        </button>
                    </form>
                </div>
            )}

            {selectedEvent && (
                <div className="lmsium-schedule-modal-overlay" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setSelectedEvent(null)
                }}>
                    <div className="lmsium-schedule-event-form lmsium-schedule-event-details">
                        <div className="lmsium-schedule-form-header">
                            <h2>Событие</h2>
                            <button type="button" onClick={() => setSelectedEvent(null)} aria-label="Закрыть"><X /></button>
                        </div>
                        <div className="lmsium-schedule-details-color" style={{ backgroundColor: selectedEvent.color || '#16a34a' }} />
                        <h3 className="lmsium-schedule-details-title">{selectedEvent.title}</h3>
                        <p>{new Date(selectedEvent.starts_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                        <p>{formatTime(selectedEvent.starts_at)} – {formatTime(selectedEvent.ends_at)}</p>
                        {selectedEvent.link && (
                            <a
                                className="lmsium-schedule-event-link lmsium-schedule-details-link"
                                href={selectedEvent.link}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Открыть ссылку
                            </a>
                        )}
                        <div className="lmsium-schedule-details-people">
                            <strong>Создатель:</strong> @{selectedEvent.creator_name || 'пользователь'}
                        </div>
                        <div className="lmsium-schedule-details-people">
                            <strong>Участники:</strong>
                            {(selectedEvent.participants || []).length ? (
                                <ul>{selectedEvent.participants.map((person) => <li key={person.id}>@{person.name}</li>)}</ul>
                            ) : <span> Пока никого нет</span>}
                        </div>
                        {error && <p className="lmsium-schedule-error">{error}</p>}
                        <div className="lmsium-schedule-details-actions">
                            <button type="button" className="lmsium-schedule-submit" onClick={() => openEditModal(selectedEvent)}>Редактировать</button>
                            <button type="button" className="lmsium-schedule-delete" onClick={handleDeleteEvent} disabled={deleting}>
                                {deleting ? 'Удаляем…' : 'Удалить событие для всех'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    )
}