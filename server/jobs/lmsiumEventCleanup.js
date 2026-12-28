/**
 * Фоновая очистка завершённых событий LMSium.
 * Удаляет событие и его записи участников, если событие закончилось
 * более 24 часов назад.
 */
module.exports = function createLMSiumEventCleanup({ pool }) {
    async function cleanupFinishedLMSiumEvents() {
        const client = await pool.connect()

        try {
            await client.query('BEGIN')

            // Сначала удаляем участников, чтобы не зависеть
            // от наличия ON DELETE CASCADE во внешнем ключе.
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
                console.log('🧹 LMSium cleanup: старых завершённых событий нет')
            }

            return result.rows.length
        } catch (error) {
            await client.query('ROLLBACK')
            console.error('cleanupFinishedLMSiumEvents:', error.message)
            throw error
        } finally {
            client.release()
        }
    }

    return { cleanupFinishedLMSiumEvents }
}