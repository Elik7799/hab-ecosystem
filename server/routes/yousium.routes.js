module.exports = function registerYousiumRoutes({ app, pool, authMiddleware, youtube }) {
  // Каналы, которые пользователь уже добавил в свою коллекцию.
  app.get('/api/yousium/channels', authMiddleware, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
           c.channel_id AS "channelId",
           c.title,
           c.description,
           c.custom_url AS "customUrl",
           c.thumbnail_url AS "thumbnailUrl",
           c.subscriber_count AS "subscriberCount",
           uc.added_via AS "addedVia",
           uc.created_at AS "addedAt"
         FROM public.yousium_user_channels uc
         JOIN public.yousium_channels c ON c.channel_id = uc.channel_id
         WHERE uc.user_id = $1
         ORDER BY uc.created_at DESC, c.title ASC`,
        [req.user.id]
      )
      res.json({ channels: result.rows })
    } catch (error) {
      console.error('[YouSium] Ошибка загрузки каналов:', error)
      res.status(500).json({ error: 'Не удалось загрузить сохранённые каналы' })
    }
  })

  // Поиск только каналов. В Neon результаты этого запроса не записываются.
  app.get('/api/yousium/search', authMiddleware, async (req, res) => {
    const query = String(req.query.query || '').trim()
    if (query.length < 2) {
      return res.status(400).json({ error: 'Введите минимум 2 символа для поиска' })
    }
    if (query.length > 100) {
      return res.status(400).json({ error: 'Поисковый запрос слишком длинный' })
    }

    try {
      const data = await youtube.searchChannels({ query, maxResults: 20 })
      res.set('Cache-Control', 'private, max-age=30')
      res.json(data)
    } catch (error) {
      console.error('[YouSium] Ошибка поиска каналов:', error.message)
      res.status(error.status || 502).json({ error: error.message || 'Ошибка поиска YouTube' })
    }
  })
}
