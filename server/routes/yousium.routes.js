module.exports = function registerYousiumRoutes({
  app,
  pool,
  authMiddleware,
  youtube,
}) {
  // Каналы пользователя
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
        JOIN public.yousium_channels c
          ON c.channel_id = uc.channel_id
        WHERE uc.user_id = $1
        ORDER BY uc.created_at DESC, c.title ASC`,
        [req.user.id]
      )

      res.json({ channels: result.rows })
    } catch (error) {
      console.error('[YouSium] Ошибка загрузки каналов:', error)

      res.status(500).json({
        error: 'Не удалось загрузить сохранённые каналы',
      })
    }
  })

  // Поиск YouTube-каналов
  app.get('/api/yousium/search', authMiddleware, async (req, res) => {
    const query = String(req.query.query || '').trim()

    if (query.length < 2) {
      return res.status(400).json({
        error: 'Введите минимум 2 символа для поиска',
      })
    }

    if (query.length > 100) {
      return res.status(400).json({
        error: 'Поисковый запрос слишком длинный',
      })
    }

    try {
      const data = await youtube.searchChannels({
        query,
        maxResults: 20,
      })

      res.set('Cache-Control', 'private, max-age=30')
      res.json(data)
    } catch (error) {
      console.error('[YouSium] Ошибка поиска каналов:', error.message)

      res.status(error.status || 502).json({
        error: error.message || 'Ошибка поиска YouTube',
      })
    }
  })

  // Информация о канале и его видео
  app.get(
    '/api/yousium/channel/:channelId',
    authMiddleware,
    async (req, res) => {
      const channelId = String(req.params.channelId || '').trim()

      if (!/^UC[a-zA-Z0-9_-]{20,}$/.test(channelId)) {
        return res.status(400).json({
          error: 'Некорректный идентификатор YouTube-канала',
        })
      }

      const pageToken = req.query.pageToken
        ? String(req.query.pageToken)
        : undefined

      try {
        const data = await youtube.getChannelPage(channelId, {
          pageToken,
          maxResults: 50,
        })

        res.set('Cache-Control', 'private, max-age=60')
        res.json(data)
      } catch (error) {
        console.error('[YouSium] Ошибка загрузки канала:', error.message)

        res.status(error.status || 502).json({
          error: error.message || 'Не удалось загрузить канал',
        })
      }
    }
  )
}