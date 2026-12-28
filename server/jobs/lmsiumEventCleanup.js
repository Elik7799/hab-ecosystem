
/**
 * Фоновая очистка LMSium.
 *
 * События:
 * Удаляются вместе с участниками, если закончились
 * более 24 часов назад.
 *
 * Задачи:
 * Удаляются, только если все участники отметили их выполненными
 * и после последней отметки прошло более 24 часов.
 */
module.exports = function createLMSiumCleanup({ pool }) {

    // ============================================================
    // ОЧИСТКА СОБЫТИЙ
    // ============================================================

    async function cleanupFinishedLMSiumEvents() {
        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            await client.query(`
                DELETE FROM lmsium_event_participants
                WHERE event_id IN (
                    SELECT id
                    FROM lmsium_events
                    WHERE ends_at < NOW() - INTERVAL '24 hours'
                )
            `)

            const result = await client.query(`
                DELETE FROM lmsium_events
                WHERE ends_at < NOW() - INTERVAL '24 hours'
                RETURNING id
            `)

            await client.query('COMMIT')

            if (result.rows.length > 0) {
                console.log(
                    `🧹 LMSium cleanup: удалено ${result.rows.length} событий, завершившихся более 24 часов назад`
                )
            } else {
                console.log(
                    '🧹 LMSium cleanup: старых завершённых событий нет'
                )
            }

            return result.rows.length
        } catch (error) {
            await client.query('ROLLBACK')
            console.error(
                'cleanupFinishedLMSiumEvents:',
                error.message
            )
            throw error
        } finally {
            client.release()
        }
    }


    // ============================================================
    // ОЧИСТКА ЗАДАЧ
    // ============================================================

    async function cleanupFinishedLMSiumTasks() {
        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            // Выбираем только задачи, которые:
            // 1. Имеют дату завершения всеми участниками.
            // 2. Были завершены более 24 часов назад.
            // 3. Имеют хотя бы одного участника.
            // 4. Все участники действительно имеют отметку выполнения.

            const completedTasks = await client.query(`
                SELECT t.id
                FROM lmsium_tasks t
                WHERE
                    t.completed_by_all_at IS NOT NULL

                    AND t.completed_by_all_at
                        <= NOW() - INTERVAL '24 hours'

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

                FOR UPDATE
            `)

            const taskIds = completedTasks.rows.map(
                (task) => task.id
            )

            if (taskIds.length === 0) {
                await client.query('COMMIT')

                console.log(
                    '🧹 LMSium cleanup: завершённых задач для удаления нет'
                )

                return 0
            }

            // Удаляем индивидуальные отметки выполнения.
            await client.query(`
                DELETE FROM lmsium_task_completions
                WHERE task_id = ANY($1::bigint[])
            `, [taskIds])

            // Удаляем участников задач.
            await client.query(`
                DELETE FROM lmsium_task_participants
                WHERE task_id = ANY($1::bigint[])
            `, [taskIds])

            // Удаляем сами задачи.
            const result = await client.query(`
                DELETE FROM lmsium_tasks
                WHERE id = ANY($1::bigint[])
                RETURNING id
            `, [taskIds])

            await client.query('COMMIT')

            console.log(
                `🧹 LMSium cleanup: удалено завершённых задач: ${result.rows.length}`
            )

            return result.rows.length

        } catch (error) {
            await client.query('ROLLBACK')

            console.error(
                'cleanupFinishedLMSiumTasks:',
                error.message
            )

            throw error
        } finally {
            client.release()
        }
    }


    // ============================================================
    // ЭКСПОРТ ФОНОВЫХ ЗАДАЧ
    // ============================================================

    return {
        cleanupFinishedLMSiumEvents,
        cleanupFinishedLMSiumTasks,
    }
}
