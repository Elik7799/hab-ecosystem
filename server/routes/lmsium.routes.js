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

    const normalizeIds = (ids, currentUserId) => {
        if (!Array.isArray(ids)) return null

        const result = [...new Set(ids.map(Number))]
            .filter(id => id !== Number(currentUserId))

        if (!result.every(id => Number.isSafeInteger(id) && id > 0)) {
            return null
        }

        return result
    }

    const validateFriends = async (client, userId, participantIds) => {
        if (!participantIds.length) return true

        const result = await client.query(`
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
        `, [userId, participantIds])

        const accepted = new Set(
            result.rows.map(row => Number(row.friend_id))
        )

        return participantIds.every(id => accepted.has(id))
    }

    // =========================================================
    // EVENTS
    // =========================================================

    // Получение событий пользователя
    app.get('/api/lmsium/events', authMiddleware, async (req, res) => {
        const userId = req.user.id
        const { from, to } = req.query

        const isValidDate = value =>
            !value || !Number.isNaN(Date.parse(value))

        if (!isValidDate(from) || !isValidDate(to)) {
            return res.status(400).json({ error: 'Некорректная дата' })
        }

        try {
            const result = await pool.query(`
                SELECT
                    e.id,
                    e.title,
                    e.link,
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
                LEFT JOIN lmsium_event_participants ep
                    ON ep.event_id = e.id
                LEFT JOIN users participant
                    ON participant.id = ep.user_id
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
            res.status(500).json({
                error: 'Не удалось загрузить события',
            })
        }
    })

    // Создание одного или нескольких событий
    app.post('/api/lmsium/events', authMiddleware, async (req, res) => {
        const userId = req.user.id

        const {
            title,
            link,
            startsAt,
            endsAt,
            participantIds = [],
            color = '#16a34a',
            occurrences,
        } = req.body

        if (!title || !title.trim()) {
            return res.status(400).json({
                error: 'Введите название события',
            })
        }

        if (title.trim().length > 150) {
            return res.status(400).json({
                error: 'Название слишком длинное',
            })
        }

        let normalizedLink = link ? String(link).trim() : null

        if (normalizedLink) {
            try {
                if (!/^https?:\/\//i.test(normalizedLink)) {
                    normalizedLink = `https://${normalizedLink}`
                }

                const parsedLink = new URL(normalizedLink)

                if (!['http:', 'https:'].includes(parsedLink.protocol)) {
                    throw new Error('Unsupported URL protocol')
                }

                normalizedLink = parsedLink.toString()
            } catch {
                return res.status(400).json({
                    error: 'Некорректная ссылка',
                })
            }
        }

        const participants = normalizeIds(participantIds, userId)

        if (!participants) {
            return res.status(400).json({
                error: 'Некорректный список участников',
            })
        }

        if (!EVENT_COLORS.includes(color)) {
            return res.status(400).json({
                error: 'Некорректный цвет события',
            })
        }

        const eventDates =
            Array.isArray(occurrences) && occurrences.length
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

            const friendsValid = await validateFriends(
                client,
                userId,
                participants
            )

            if (!friendsValid) {
                await client.query('ROLLBACK')

                return res.status(400).json({
                    error: 'Можно приглашать только подтверждённых друзей',
                })
            }

            const createdEvents = []

            for (const occurrence of normalizedDates) {
                const eventResult = await client.query(`
                    INSERT INTO lmsium_events
                        (created_by, title, link, starts_at, ends_at, color)
                    VALUES ($1, $2, $3, $4, $5, $6)
                    RETURNING *
                `, [
                    userId,
                    title.trim(),
                    normalizedLink,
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

            res.status(500).json({
                error: 'Не удалось создать событие',
            })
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
            link,
            startsAt,
            endsAt,
            participantIds = [],
            color = '#16a34a',
        } = req.body

        if (!Number.isSafeInteger(eventId) || eventId <= 0) {
            return res.status(400).json({
                error: 'Некорректный ID события',
            })
        }

        if (!title || !title.trim() || title.trim().length > 150) {
            return res.status(400).json({
                error: 'Проверьте название события',
            })
        }

        let normalizedLink = link ? String(link).trim() : null

        if (normalizedLink) {
            try {
                if (!/^https?:\/\//i.test(normalizedLink)) {
                    normalizedLink = `https://${normalizedLink}`
                }

                const parsedLink = new URL(normalizedLink)

                if (!['http:', 'https:'].includes(parsedLink.protocol)) {
                    throw new Error('Unsupported URL protocol')
                }

                normalizedLink = parsedLink.toString()
            } catch {
                return res.status(400).json({
                    error: 'Некорректная ссылка',
                })
            }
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

        const participants = normalizeIds(participantIds, userId)

        if (!participants) {
            return res.status(400).json({
                error: 'Некорректный список участников',
            })
        }

        if (!EVENT_COLORS.includes(color)) {
            return res.status(400).json({
                error: 'Некорректный цвет события',
            })
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const access = await client.query(`
                SELECT id, created_by
                FROM lmsium_events
                WHERE id = $1
                  AND (
                      created_by = $2
                      OR EXISTS (
                          SELECT 1
                          FROM lmsium_event_participants
                          WHERE event_id = $1
                            AND user_id = $2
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

            const currentResult = await client.query(`
                SELECT user_id
                FROM lmsium_event_participants
                WHERE event_id = $1
            `, [eventId])

            const currentIds = new Set(
                currentResult.rows.map(row => Number(row.user_id))
            )

            const additions = participants.filter(
                id => !currentIds.has(id)
            )

            const friendsValid = await validateFriends(
                client,
                userId,
                additions
            )

            if (!friendsValid) {
                await client.query('ROLLBACK')

                return res.status(400).json({
                    error: 'Новых участников можно добавлять только из подтверждённых друзей',
                })
            }

            await client.query(`
                UPDATE lmsium_events
                SET
                    title = $1,
                    link = $2,
                    starts_at = $3,
                    ends_at = $4,
                    color = $5
                WHERE id = $6
            `, [
                title.trim(),
                normalizedLink,
                start.toISOString(),
                end.toISOString(),
                color,
                eventId,
            ])

            await client.query(`
                DELETE FROM lmsium_event_participants
                WHERE event_id = $1
            `, [eventId])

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

            res.status(500).json({
                error: 'Не удалось сохранить событие',
            })
        } finally {
            client.release()
        }
    })

    // Удаление события
    app.delete('/api/lmsium/events/:id', authMiddleware, async (req, res) => {
        const eventId = Number(req.params.id)

        if (!Number.isSafeInteger(eventId) || eventId <= 0) {
            return res.status(400).json({
                error: 'Некорректный ID события',
            })
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const access = await client.query(`
                SELECT id
                FROM lmsium_events
                WHERE id = $1
                  AND (
                      created_by = $2
                      OR EXISTS (
                          SELECT 1
                          FROM lmsium_event_participants
                          WHERE event_id = $1
                            AND user_id = $2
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

            await client.query(`
                DELETE FROM lmsium_event_participants
                WHERE event_id = $1
            `, [eventId])

            await client.query(`
                DELETE FROM lmsium_events
                WHERE id = $1
            `, [eventId])

            await client.query('COMMIT')

            res.json({ success: true })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium events DELETE:', error)

            res.status(500).json({
                error: 'Не удалось удалить событие',
            })
        } finally {
            client.release()
        }
    })

    // =========================================================
    // TASKS
    // =========================================================

    // Получение задач пользователя
    app.get('/api/lmsium/tasks', authMiddleware, async (req, res) => {
        const userId = req.user.id

        try {
            const result = await pool.query(`
                SELECT
                    t.id,
                    t.title,
                    t.deadline,
                    t.color,
                    t.created_by,
                    t.created_at,
                    t.completed_by_all_at,
                    EXISTS (
                        SELECT 1
                        FROM lmsium_task_completions tc
                        WHERE tc.task_id = t.id
                          AND tc.user_id = $1
                    ) AS completed_by_me,
                    owner.name AS creator_name,
                    COALESCE(
                        json_agg(
                            json_build_object(
                                'id', participant.id,
                                'name', participant.name
                            )
                        ) FILTER (WHERE participant.id IS NOT NULL),
                        '[]'
                    ) AS participants,
                    COALESCE(
                        json_agg(
                            json_build_object(
                                'user_id', completion.user_id,
                                'completed_at', completion.completed_at
                            )
                        ) FILTER (WHERE completion.user_id IS NOT NULL),
                        '[]'
                    ) AS completions
                FROM lmsium_tasks t
                JOIN users owner ON owner.id = t.created_by
                JOIN lmsium_task_participants mine
                    ON mine.task_id = t.id
                   AND mine.user_id = $1
                LEFT JOIN lmsium_task_participants tp
                    ON tp.task_id = t.id
                LEFT JOIN users participant
                    ON participant.id = tp.user_id
                LEFT JOIN lmsium_task_completions completion
                    ON completion.task_id = t.id
                   AND completion.user_id = participant.id
                WHERE
                    t.created_by = $1
                    OR EXISTS (
                        SELECT 1
                        FROM lmsium_task_participants mine2
                        WHERE mine2.task_id = t.id
                          AND mine2.user_id = $1
                    )
                GROUP BY t.id, owner.name
                ORDER BY
                    CASE WHEN t.completed_by_all_at IS NULL THEN 0 ELSE 1 END,
                    t.deadline ASC NULLS LAST,
                    t.created_at DESC
            `, [userId])

            const tasks = result.rows.map(task => ({
                ...task,
                participants: task.participants || [],
                completions: task.completions || [],
            }))

            res.json({ tasks })
        } catch (error) {
            console.error('LMSium tasks GET:', error)

            res.status(500).json({
                error: 'Не удалось загрузить задачи',
            })
        }
    })

    // Создание задачи
    app.post('/api/lmsium/tasks', authMiddleware, async (req, res) => {
        const userId = req.user.id

        const {
            title,
            deadline,
            participantIds = [],
            color = '#16a34a',
        } = req.body

        if (!title || !title.trim()) {
            return res.status(400).json({
                error: 'Введите название задачи',
            })
        }

        if (title.trim().length > 150) {
            return res.status(400).json({
                error: 'Название задачи слишком длинное',
            })
        }

        const participants = normalizeIds(participantIds, userId)

        if (!participants) {
            return res.status(400).json({
                error: 'Некорректный список участников',
            })
        }

        if (!TASK_COLORS.includes(color)) {
            return res.status(400).json({
                error: 'Некорректный цвет задачи',
            })
        }

        let normalizedDeadline = null

        if (deadline) {
            const parsedDeadline = new Date(deadline)

            if (Number.isNaN(parsedDeadline.getTime())) {
                return res.status(400).json({
                    error: 'Некорректный срок выполнения задачи',
                })
            }

            normalizedDeadline = parsedDeadline.toISOString()
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const friendsValid = await validateFriends(
                client,
                userId,
                participants
            )

            if (!friendsValid) {
                await client.query('ROLLBACK')

                return res.status(400).json({
                    error: 'Можно приглашать только подтверждённых друзей',
                })
            }

            const taskResult = await client.query(`
                INSERT INTO lmsium_tasks (
                    created_by,
                    title,
                    deadline,
                    color
                )
                VALUES ($1, $2, $3, $4)
                RETURNING *
            `, [
                userId,
                title.trim(),
                normalizedDeadline,
                color,
            ])

            const task = taskResult.rows[0]

            const allParticipants = [
                Number(userId),
                ...participants,
            ]

            for (const participantId of allParticipants) {
                await client.query(`
                    INSERT INTO lmsium_task_participants (
                        task_id,
                        user_id
                    )
                    VALUES ($1, $2)
                `, [task.id, participantId])
            }

            await client.query('COMMIT')

            res.status(201).json({
                task: {
                    ...task,
                    participants: allParticipants,
                    completions: [],
                    completed_by_me: false,
                },
            })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium tasks POST:', error)

            res.status(500).json({
                error: 'Не удалось создать задачу',
            })
        } finally {
            client.release()
        }
    })

    // Редактирование задачи
    app.put('/api/lmsium/tasks/:id', authMiddleware, async (req, res) => {
        const taskId = Number(req.params.id)
        const userId = req.user.id

        const {
            title,
            deadline,
            participantIds = [],
            color = '#16a34a',
        } = req.body

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return res.status(400).json({
                error: 'Некорректный ID задачи',
            })
        }

        if (!title || !title.trim() || title.trim().length > 150) {
            return res.status(400).json({
                error: 'Проверьте название задачи',
            })
        }

        const participants = normalizeIds(participantIds, userId)

        if (!participants) {
            return res.status(400).json({
                error: 'Некорректный список участников',
            })
        }

        if (!TASK_COLORS.includes(color)) {
            return res.status(400).json({
                error: 'Некорректный цвет задачи',
            })
        }

        let normalizedDeadline = null

        if (deadline) {
            const parsedDeadline = new Date(deadline)

            if (Number.isNaN(parsedDeadline.getTime())) {
                return res.status(400).json({
                    error: 'Некорректный срок выполнения задачи',
                })
            }

            normalizedDeadline = parsedDeadline.toISOString()
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const access = await client.query(`
                SELECT t.id
                FROM lmsium_tasks t
                WHERE t.id = $1
                  AND (
                      t.created_by = $2
                      OR EXISTS (
                          SELECT 1
                          FROM lmsium_task_participants tp
                          WHERE tp.task_id = t.id
                            AND tp.user_id = $2
                      )
                  )
                FOR UPDATE
            `, [taskId, userId])

            if (!access.rows.length) {
                await client.query('ROLLBACK')

                return res.status(404).json({
                    error: 'Задача не найдена или недоступна',
                })
            }

            const currentResult = await client.query(`
                SELECT user_id
                FROM lmsium_task_participants
                WHERE task_id = $1
            `, [taskId])

            const currentIds = new Set(
                currentResult.rows.map(row => Number(row.user_id))
            )

            const additions = participants.filter(
                id => !currentIds.has(id)
            )

            const friendsValid = await validateFriends(
                client,
                userId,
                additions
            )

            if (!friendsValid) {
                await client.query('ROLLBACK')

                return res.status(400).json({
                    error: 'Новых участников можно добавлять только из подтверждённых друзей',
                })
            }

            await client.query(`
                UPDATE lmsium_tasks
                SET
                    title = $1,
                    deadline = $2,
                    color = $3,
                    completed_by_all_at = NULL
                WHERE id = $4
            `, [
                title.trim(),
                normalizedDeadline,
                color,
                taskId,
            ])

            const allParticipants = [
                Number(userId),
                ...participants,
            ]

            // Удаляем завершения пользователей, которых убрали из задачи.
            await client.query(`
                DELETE FROM lmsium_task_completions
                WHERE task_id = $1
                  AND NOT (user_id = ANY($2::int[]))
            `, [taskId, allParticipants])

            // Удаляем участников, которых убрали из задачи.
            await client.query(`
                DELETE FROM lmsium_task_participants
                WHERE task_id = $1
                  AND NOT (user_id = ANY($2::int[]))
            `, [taskId, allParticipants])

            // Добавляем новых участников.
            for (const participantId of allParticipants) {
                await client.query(`
                    INSERT INTO lmsium_task_participants (
                        task_id,
                        user_id
                    )
                    VALUES ($1, $2)
                    ON CONFLICT (task_id, user_id) DO NOTHING
                `, [taskId, participantId])
            }

            // Если после изменения состава все оставшиеся участники
            // уже отметили задачу выполненной, запускаем отсчёт 24 часов.
            await client.query(`
                UPDATE lmsium_tasks t
                SET completed_by_all_at = NOW()
                WHERE t.id = $1
                  AND EXISTS (
                      SELECT 1
                      FROM lmsium_task_participants tp
                      WHERE tp.task_id = t.id
                  )
                  AND NOT EXISTS (
                      SELECT 1
                      FROM lmsium_task_participants tp
                      WHERE tp.task_id = t.id
                        AND NOT EXISTS (
                            SELECT 1
                            FROM lmsium_task_completions tc
                            WHERE tc.task_id = tp.task_id
                              AND tc.user_id = tp.user_id
                        )
                  )
            `, [taskId])

            await client.query('COMMIT')

            res.json({
                success: true,
                taskId,
            })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium tasks PUT:', error)

            res.status(500).json({
                error: 'Не удалось сохранить задачу',
            })
        } finally {
            client.release()
        }
    })

    // Отметить задачу выполненной или вернуть в работу
    app.put(
        '/api/lmsium/tasks/:id/completion',
        authMiddleware,
        async (req, res) => {
            const taskId = Number(req.params.id)
            const userId = req.user.id
            const completed = req.body.completed === true

            if (!Number.isSafeInteger(taskId) || taskId <= 0) {
                return res.status(400).json({
                    error: 'Некорректный ID задачи',
                })
            }

            const client = await pool.connect()

            try {
                await client.query('BEGIN')

                const access = await client.query(`
                    SELECT t.id
                    FROM lmsium_tasks t
                    JOIN lmsium_task_participants tp
                      ON tp.task_id = t.id
                    WHERE t.id = $1
                      AND tp.user_id = $2
                    FOR UPDATE OF t
                `, [taskId, userId])

                if (!access.rows.length) {
                    await client.query('ROLLBACK')

                    return res.status(404).json({
                        error: 'Задача не найдена или вы не являетесь участником',
                    })
                }

                if (completed) {
                    await client.query(`
                        INSERT INTO lmsium_task_completions (
                            task_id,
                            user_id,
                            completed_at
                        )
                        VALUES ($1, $2, NOW())
                        ON CONFLICT (task_id, user_id)
                        DO UPDATE SET completed_at = NOW()
                    `, [taskId, userId])
                } else {
                    await client.query(`
                        DELETE FROM lmsium_task_completions
                        WHERE task_id = $1
                          AND user_id = $2
                    `, [taskId, userId])
                }

                // Если все участники завершили задачу, фиксируем время.
                // Если хотя бы один не завершил — сбрасываем его.
                await client.query(`
                    UPDATE lmsium_tasks t
                    SET completed_by_all_at = CASE
                        WHEN EXISTS (
                            SELECT 1
                            FROM lmsium_task_participants tp
                            WHERE tp.task_id = t.id
                        )
                        AND NOT EXISTS (
                            SELECT 1
                            FROM lmsium_task_participants tp
                            WHERE tp.task_id = t.id
                              AND NOT EXISTS (
                                  SELECT 1
                                  FROM lmsium_task_completions tc
                                  WHERE tc.task_id = tp.task_id
                                    AND tc.user_id = tp.user_id
                              )
                        )
                        THEN COALESCE(t.completed_by_all_at, NOW())
                        ELSE NULL
                    END
                    WHERE t.id = $1
                `, [taskId])

                await client.query('COMMIT')

                res.json({
                    success: true,
                    completed,
                })
            } catch (error) {
                await client.query('ROLLBACK')
                console.error('LMSium task completion PUT:', error)

                res.status(500).json({
                    error: 'Не удалось обновить выполнение задачи',
                })
            } finally {
                client.release()
            }
        }
    )

    // Удаление задачи
    app.delete('/api/lmsium/tasks/:id', authMiddleware, async (req, res) => {
        const taskId = Number(req.params.id)
        const userId = req.user.id

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return res.status(400).json({
                error: 'Некорректный ID задачи',
            })
        }

        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            const access = await client.query(`
                SELECT t.id
                FROM lmsium_tasks t
                WHERE t.id = $1
                  AND (
                      t.created_by = $2
                      OR EXISTS (
                          SELECT 1
                          FROM lmsium_task_participants tp
                          WHERE tp.task_id = t.id
                            AND tp.user_id = $2
                      )
                  )
                FOR UPDATE
            `, [taskId, userId])

            if (!access.rows.length) {
                await client.query('ROLLBACK')

                return res.status(404).json({
                    error: 'Задача не найдена или недоступна',
                })
            }

            await client.query(`
                DELETE FROM lmsium_task_completions
                WHERE task_id = $1
            `, [taskId])

            await client.query(`
                DELETE FROM lmsium_task_participants
                WHERE task_id = $1
            `, [taskId])

            await client.query(`
                DELETE FROM lmsium_tasks
                WHERE id = $1
            `, [taskId])

            await client.query('COMMIT')

            res.json({ success: true })
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('LMSium tasks DELETE:', error)

            res.status(500).json({
                error: 'Не удалось удалить задачу',
            })
        } finally {
            client.release()
        }
    })
}