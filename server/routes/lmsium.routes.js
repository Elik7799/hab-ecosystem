module.exports = function register({ app, pool, authMiddleware }) {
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

    // Получение событий пользователя
    app.get('/api/lmsium/events', authMiddleware, async (req, res) => {
        const userId = req.user.id
        const { from, to } = req.query

        const isValidDate = (value) =>
            !value || !Number.isNaN(Date.parse(value))

        if (!isValidDate(from) || !isValidDate(to)) {
            return res.status(400).json({ error: 'Некорректная дата' })
        }

        try {
            const result = await pool.query(`
                SELECT
                    e.id,
                    e.title,
                    e.starts_at,
                    e.ends_at,
                    e.color,
                    e.created_by,
                    e.created_at,
                    owner.name AS creator_name,
                    COALESCE(
                        json_agg(
                            json_build_object(
                                'id', participant.id,
                                'name', participant.name
                            )
                        ) FILTER (WHERE participant.id IS NOT NULL),
                        '[]'
                    ) AS participants
                FROM lmsium_events e
                JOIN users owner ON owner.id = e.created_by
                LEFT JOIN lmsium_event_participants ep ON ep.event_id = e.id
                LEFT JOIN users participant ON participant.id = ep.user_id
                WHERE
                    (
                        e.created_by = $1
                        OR EXISTS (
                            SELECT 1
                            FROM lmsium_event_participants mine
                            WHERE mine.event_id = e.id
                              AND mine.user_id = $1
                        )
                    )
                    AND ($2::timestamptz IS NULL OR e.ends_at >= $2)
                    AND ($3::timestamptz IS NULL OR e.starts_at < $3)
                GROUP BY e.id, owner.name
                ORDER BY e.starts_at ASC
            `, [userId, from || null, to || null])

            res.json({ events: result.rows })
        } catch (error) {
            console.error('LMSium events GET:', error)
            res.status(500).json({ error: 'Не удалось загрузить события' })
        }
    })

    // Создание одного или нескольких отдельных событий.
    app.post('/api/lmsium/events', authMiddleware, async (req, res) => {
        const userId = req.user.id
        const {
            title,
            startsAt,
            endsAt,
            participantIds = [],
            color = '#16a34a',
            occurrences,
        } = req.body

        if (!title || !title.trim()) {
            return res.status(400).json({ error: 'Введите название события' })
        }

        if (title.trim().length > 150) {
            return res.status(400).json({ error: 'Название слишком длинное' })
        }

        if (!Array.isArray(participantIds)) {
            return res.status(400).json({ error: 'Некорректный список участников' })
        }

        if (!EVENT_COLORS.includes(color)) {
            return res.status(400).json({ error: 'Некорректный цвет события' })
        }

        const participants = [...new Set(participantIds.map(Number))]
            .filter(id => id !== Number(userId))

        if (!participants.every(id => Number.isSafeInteger(id) && id > 0)) {
            return res.status(400).json({ error: 'Некорректный участник' })
        }

        const eventDates = Array.isArray(occurrences) && occurrences.length
            ? occurrences
            : [{ startsAt, endsAt }]

        if (eventDates.length > 500) {
            return res.status(400).json({
                error: 'Слишком много повторений (максимум 500)',
            })
        }

        const normalizedDates = []

        for (const occurrence of eventDates) {
            const start = new Date(occurrence?.startsAt)
            const end = new Date(occurrence?.endsAt)

            if (
                !occurrence?.startsAt ||
                !occurrence?.endsAt ||
                Number.isNaN(start.getTime()) ||
                Number.isNaN(end.getTime()) ||
                end <= start
            ) {
                return res.status(400).json({
                    error: 'Проверьте даты и время повторяющихся событий',
                })
            }

            normalizedDates.push({ start, end })
        }

        normalizedDates.sort((a, b) => a.start - b.start)

        for (let i = 1; i < normalizedDates.length; i++) {
            if (
                normalizedDates[i].start.getTime() <=
                normalizedDates[i - 1].start.getTime()
            ) {
                return res.status(400).json({
                    error: 'Даты повторений должны быть уникальными',
                })
            }
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            if (participants.length > 0) {
                const friendsResult = await client.query(`
                    SELECT
                        CASE
                            WHEN user_id_1 = $1 THEN user_id_2
                            ELSE user_id_1
                        END AS friend_id
                    FROM friendships
                    WHERE status = 'accepted'
                      AND (
                          (user_id_1 = $1 AND user_id_2 = ANY($2::int[]))
                          OR
                          (user_id_2 = $1 AND user_id_1 = ANY($2::int[]))
                      )
                `, [userId, participants])

                const acceptedFriends = new Set(
                    friendsResult.rows.map(row => Number(row.friend_id))
                )

                if (participants.some(id => !acceptedFriends.has(id))) {
                    await client.query('ROLLBACK')

                    return res.status(400).json({
                        error: 'Можно приглашать только подтверждённых друзей',
                    })
                }
            }

            const createdEvents = []

            for (const occurrence of normalizedDates) {
                const eventResult = await client.query(`
                    INSERT INTO lmsium_events
                        (created_by, title, starts_at, ends_at, color)
                    VALUES ($1, $2, $3, $4, $5)
                    RETURNING *
                `, [
                    userId,
                    title.trim(),
                    occurrence.start.toISOString(),
                    occurrence.end.toISOString(),
                    color,
                ])

                const event = eventResult.rows[0]

                for (const participantId of participants) {
                    await client.query(`
                        INSERT INTO lmsium_event_participants
                            (event_id, user_id)
                        VALUES ($1, $2)
                    `, [event.id, participantId])
                }

                createdEvents.push({
                    ...event,
                    participants,
                })
            }

            await client.query('COMMIT')

            res.status(201).json({
                events: createdEvents,
                count: createdEvents.length,
            })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium events POST:', error)
            res.status(500).json({ error: 'Не удалось создать событие' })
        } finally {
            client.release()
        }
    })

    // Редактирование события
    app.put('/api/lmsium/events/:id', authMiddleware, async (req, res) => {
        const eventId = Number(req.params.id)
        const userId = req.user.id

        const {
            title,
            startsAt,
            endsAt,
            participantIds = [],
            color = '#16a34a',
        } = req.body

        if (!Number.isSafeInteger(eventId)) {
            return res.status(400).json({ error: 'Некорректный ID события' })
        }

        if (!title || !title.trim() || title.trim().length > 150) {
            return res.status(400).json({ error: 'Проверьте название события' })
        }

        const start = new Date(startsAt)
        const end = new Date(endsAt)

        if (
            !startsAt ||
            !endsAt ||
            Number.isNaN(start.getTime()) ||
            Number.isNaN(end.getTime()) ||
            end <= start
        ) {
            return res.status(400).json({
                error: 'Проверьте дату и время события',
            })
        }

        if (!Array.isArray(participantIds)) {
            return res.status(400).json({
                error: 'Некорректный список участников',
            })
        }

        if (!EVENT_COLORS.includes(color)) {
            return res.status(400).json({ error: 'Некорректный цвет события' })
        }

        const participants = [...new Set(participantIds.map(Number))]
            .filter(id => id !== Number(userId))

        if (!participants.every(Number.isSafeInteger)) {
            return res.status(400).json({ error: 'Некорректный участник' })
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const access = await client.query(`
                SELECT id, created_by
                FROM lmsium_events
                WHERE id = $1 AND (
                    created_by = $2 OR EXISTS (
                        SELECT 1
                        FROM lmsium_event_participants
                        WHERE event_id = $1 AND user_id = $2
                    )
                )
                FOR UPDATE
            `, [eventId, userId])

            if (!access.rows.length) {
                await client.query('ROLLBACK')

                return res.status(404).json({
                    error: 'Событие не найдено или недоступно',
                })
            }

            const currentResult = await client.query(
                `SELECT user_id
                 FROM lmsium_event_participants
                 WHERE event_id = $1`,
                [eventId]
            )

            const currentIds = new Set(
                currentResult.rows.map(row => Number(row.user_id))
            )

            const additions = participants.filter(
                id => !currentIds.has(id)
            )

            if (additions.length) {
                const friendsResult = await client.query(`
                    SELECT
                        CASE
                            WHEN user_id_1 = $1 THEN user_id_2
                            ELSE user_id_1
                        END AS friend_id
                    FROM friendships
                    WHERE status = 'accepted'
                      AND (
                          (user_id_1 = $1 AND user_id_2 = ANY($2::int[]))
                          OR
                          (user_id_2 = $1 AND user_id_1 = ANY($2::int[]))
                      )
                `, [userId, additions])

                const accepted = new Set(
                    friendsResult.rows.map(row => Number(row.friend_id))
                )

                if (additions.some(id => !accepted.has(id))) {
                    await client.query('ROLLBACK')

                    return res.status(400).json({
                        error: 'Новых участников можно добавлять только из подтверждённых друзей',
                    })
                }
            }

            await client.query(`
                UPDATE lmsium_events
                SET
                    title = $1,
                    starts_at = $2,
                    ends_at = $3,
                    color = $4
                WHERE id = $5
            `, [
                title.trim(),
                start.toISOString(),
                end.toISOString(),
                color,
                eventId,
            ])

            await client.query(
                `DELETE FROM lmsium_event_participants
                 WHERE event_id = $1`,
                [eventId]
            )

            for (const participantId of participants) {
                await client.query(`
                    INSERT INTO lmsium_event_participants
                        (event_id, user_id)
                    VALUES ($1, $2)
                `, [eventId, participantId])
            }

            await client.query('COMMIT')

            res.json({ success: true, eventId })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium events PUT:', error)
            res.status(500).json({ error: 'Не удалось сохранить событие' })
        } finally {
            client.release()
        }
    })

    // Удаление события
    app.delete('/api/lmsium/events/:id', authMiddleware, async (req, res) => {
        const eventId = Number(req.params.id)

        if (!Number.isSafeInteger(eventId)) {
            return res.status(400).json({ error: 'Некорректный ID события' })
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const access = await client.query(`
                SELECT id
                FROM lmsium_events
                WHERE id = $1 AND (
                    created_by = $2 OR EXISTS (
                        SELECT 1
                        FROM lmsium_event_participants
                        WHERE event_id = $1 AND user_id = $2
                    )
                )
                FOR UPDATE
            `, [eventId, req.user.id])

            if (!access.rows.length) {
                await client.query('ROLLBACK')

                return res.status(404).json({
                    error: 'Событие не найдено или недоступно',
                })
            }

            await client.query(
                `DELETE FROM lmsium_event_participants
                 WHERE event_id = $1`,
                [eventId]
            )

            await client.query(
                'DELETE FROM lmsium_events WHERE id = $1',
                [eventId]
            )

            await client.query('COMMIT')

            res.json({ success: true })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium events DELETE:', error)
            res.status(500).json({ error: 'Не удалось удалить событие' })
        } finally {
            client.release()
        }
    })
}