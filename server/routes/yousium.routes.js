const express = require("express");

module.exports = function registerYousiumRoutes({
  app,
  pool,
  authMiddleware,
  youtube,
}) {
  const router = express.Router();

  const isValidChannelId = (channelId) =>
    /^UC[a-zA-Z0-9_-]{20,}$/.test(String(channelId || ""));

  const withTransaction = async (callback) => {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      const result = await callback(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };

  // Блокировка операций с одним каналом на время транзакции.
  const lockChannel = async (client, channelId) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      channelId,
    ]);
  };

  // Сохранение информации о канале и его роликах.
  async function saveChannelSnapshot(client, snapshot) {
    const c = snapshot.channel;

    await client.query(
      `INSERT INTO public.yousium_channels
        (channel_id, title, description, custom_url, thumbnail_url,
         banner_url, country, published_at, subscriber_count,
         video_count, view_count, uploads_playlist_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
       ON CONFLICT (channel_id) DO UPDATE SET
         title=EXCLUDED.title,
         description=EXCLUDED.description,
         custom_url=EXCLUDED.custom_url,
         thumbnail_url=EXCLUDED.thumbnail_url,
         banner_url=EXCLUDED.banner_url,
         country=EXCLUDED.country,
         published_at=EXCLUDED.published_at,
         subscriber_count=EXCLUDED.subscriber_count,
         video_count=EXCLUDED.video_count,
         view_count=EXCLUDED.view_count,
         uploads_playlist_id=EXCLUDED.uploads_playlist_id,
         updated_at=NOW()`,
      [
        c.channelId,
        c.title,
        c.description,
        c.customUrl,
        c.thumbnailUrl,
        c.bannerUrl,
        c.country,
        c.publishedAt,
        c.subscriberCount,
        c.videoCount,
        c.viewCount,
        c.uploadsPlaylistId,
      ],
    );

    for (const v of snapshot.videos || []) {
      await client.query(
        `INSERT INTO public.yousium_videos
          (video_id, channel_id, title, description, thumbnail_url,
           published_at, duration_seconds, category_id, view_count,
           like_count, comment_count, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
         ON CONFLICT (video_id) DO UPDATE SET
           channel_id=EXCLUDED.channel_id,
           title=EXCLUDED.title,
           description=EXCLUDED.description,
           thumbnail_url=EXCLUDED.thumbnail_url,
           published_at=EXCLUDED.published_at,
           duration_seconds=EXCLUDED.duration_seconds,
           category_id=EXCLUDED.category_id,
           view_count=EXCLUDED.view_count,
           like_count=EXCLUDED.like_count,
           comment_count=EXCLUDED.comment_count,
           updated_at=NOW()`,
        [
          v.videoId,
          c.channelId,
          v.title,
          v.description,
          v.thumbnailUrl,
          v.publishedAt,
          v.durationSeconds,
          v.categoryId,
          v.viewCount,
          v.likeCount,
          v.commentCount,
        ],
      );
    }
  }

  // Добавление пользователя к каналу.
  // YouTube вызывается только тогда, когда канала ещё нет в БД.
  async function ensureUserChannel(
    userId,
    channelId,
    addedVia = "subscription",
  ) {
    const existing = await pool.query(
      `SELECT 1
       FROM public.yousium_channels
       WHERE channel_id=$1`,
      [channelId],
    );

    // Если канал уже сохранён, повторно YouTube не запрашиваем.
    let snapshot = null;

    if (!existing.rowCount) {
      snapshot = await youtube.getFullChannelSnapshot(channelId);
    }

    return withTransaction(async (client) => {
      await lockChannel(client, channelId);

      // Повторная проверка нужна на случай параллельной подписки.
      const saved = await client.query(
        `SELECT 1
         FROM public.yousium_channels
         WHERE channel_id=$1`,
        [channelId],
      );

      if (!saved.rowCount) {
        if (!snapshot) {
          throw new Error("Не удалось получить данные канала YouTube");
        }

        await saveChannelSnapshot(client, snapshot);
      }

      await client.query(
        `INSERT INTO public.yousium_user_channels
          (user_id, channel_id, added_via, status)
         VALUES ($1,$2,$3,'watching')
         ON CONFLICT (user_id, channel_id) DO NOTHING`,
        [userId, channelId, addedVia],
      );

      const result = await client.query(
        `SELECT status
         FROM public.yousium_user_channels
         WHERE user_id=$1 AND channel_id=$2`,
        [userId, channelId],
      );

      return result.rows[0]?.status || "watching";
    });
  }

  // Главная: показываем каналы пользователя обоих статусов.
  router.get("/channels", async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
           c.channel_id AS "channelId",
           c.title,
           c.description,
           c.custom_url AS "customUrl",
           c.thumbnail_url AS "thumbnailUrl",
           c.banner_url AS "bannerUrl",
           c.subscriber_count AS "subscriberCount",
           c.video_count AS "videoCount",
           uc.status,
           uc.added_via AS "addedVia",
           uc.created_at AS "addedAt",
           COUNT(v.video_id)
             FILTER (WHERE uv.video_id IS NOT NULL)::int
             AS "markedVideoCount"
         FROM public.yousium_user_channels uc
         JOIN public.yousium_channels c
           ON c.channel_id=uc.channel_id
         LEFT JOIN public.yousium_user_videos uv
           ON uv.user_id=uc.user_id
         LEFT JOIN public.yousium_videos v
           ON v.video_id=uv.video_id
           AND v.channel_id=c.channel_id
         WHERE uc.user_id=$1
         GROUP BY
           c.channel_id,
           uc.status,
           uc.added_via,
           uc.created_at
         ORDER BY uc.created_at DESC, c.title ASC`,
        [req.user.id],
      );

      res.json({ channels: result.rows });
    } catch (error) {
      console.error("[YouSium] GET channels:", error);

      res.status(500).json({
        error: "Не удалось загрузить каналы",
      });
    }
  });

  // Поиск только каналов.
  router.get("/search", async (req, res) => {
    const query = String(req.query.query || "").trim();

    if (query.length < 2) {
      return res.status(400).json({
        error: "Введите минимум 2 символа для поиска",
      });
    }

    if (query.length > 100) {
      return res.status(400).json({
        error: "Поисковый запрос слишком длинный",
      });
    }

    try {
      res.set("Cache-Control", "private, max-age=30");

      const result = await youtube.searchChannels({
        query,
        maxResults: 20,
      });

      res.json(result);
    } catch (error) {
      console.error("[YouSium] Search:", error.message);

      res.status(error.status || 502).json({
        error: error.message || "Ошибка поиска YouTube",
      });
    }
  });

  // Страница канала.
  // Если канал есть в БД — отдаём данные из БД.
  // Если канала нет — получаем предварительный просмотр из YouTube,
  // ничего не сохраняя в БД.
  router.get("/channel/:channelId", async (req, res) => {
    const channelId = String(req.params.channelId || "");

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    try {
      const membership = await pool.query(
        `SELECT status
         FROM public.yousium_user_channels
         WHERE user_id=$1 AND channel_id=$2`,
        [req.user.id, channelId],
      );

      const saved = await pool.query(
        `SELECT *
         FROM public.yousium_channels
         WHERE channel_id=$1`,
        [channelId],
      );

      let channel;
      let videos;
      let nextPageToken = null;

      // Канал найден в БД — используем сохранённые данные.
      // Наличие подписки текущего пользователя не имеет значения.
      if (saved.rows[0]) {
        const row = saved.rows[0];

        channel = {
          channelId: row.channel_id,
          title: row.title,
          description: row.description,
          customUrl: row.custom_url,
          thumbnailUrl: row.thumbnail_url,
          bannerUrl: row.banner_url,
          country: row.country,
          publishedAt: row.published_at,
          subscriberCount: row.subscriber_count,
          videoCount: row.video_count,
          viewCount: row.view_count,
        };

        const videoRows = await pool.query(
          `SELECT
             v.video_id AS "videoId",
             v.title,
             v.description,
             v.thumbnail_url AS "thumbnailUrl",
             v.published_at AS "publishedAt",
             v.duration_seconds AS "durationSeconds",
             v.category_id AS "categoryId",
             v.view_count AS "viewCount",
             v.like_count AS "likeCount",
             v.comment_count AS "commentCount",
             (uv.video_id IS NOT NULL) AS marked
           FROM public.yousium_videos v
           LEFT JOIN public.yousium_user_videos uv
             ON uv.video_id=v.video_id
             AND uv.user_id=$2
           WHERE v.channel_id=$1
           ORDER BY v.published_at DESC NULLS LAST`,
          [channelId, req.user.id],
        );

        videos = videoRows.rows;
      } else {
        // Канала нет в БД — только просмотр через YouTube API.
        const preview = await youtube.getChannelPreview(channelId, {
          pageToken: req.query.pageToken,
        });

        channel = preview.channel;
        videos = preview.videos;
        nextPageToken = preview.nextPageToken;
      }

      // Получаем все отметки текущего пользователя для этого канала.
      const markedRows = await pool.query(
        `SELECT uv.video_id
         FROM public.yousium_user_videos uv
         JOIN public.yousium_videos v
           ON v.video_id=uv.video_id
         WHERE uv.user_id=$1 AND v.channel_id=$2`,
        [req.user.id, channelId],
      );

      res.json({
        channel,
        videos,
        nextPageToken,
        status: membership.rows[0]?.status || null,
        markedVideoIds: markedRows.rows.map((row) => row.video_id),
      });
    } catch (error) {
      console.error("[YouSium] GET channel:", error);

      res.status(error.status || 500).json({
        error: error.message || "Не удалось загрузить канал",
      });
    }
  });

  // Подписка на канал.
  router.post("/channel/:channelId/subscribe", async (req, res) => {
    const channelId = String(req.params.channelId || "");

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    try {
      const status = await ensureUserChannel(
        req.user.id,
        channelId,
        "subscription",
      );

      res.json({
        ok: true,
        status,
      });
    } catch (error) {
      console.error("[YouSium] Subscribe:", error);

      res.status(error.status || 502).json({
        error: error.message || "Не удалось подписаться на канал",
      });
    }
  });

  // Изменение статуса: watching / stopped.
  router.patch("/channel/:channelId/status", async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const status = req.body?.status;

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    if (!["watching", "stopped"].includes(status)) {
      return res.status(400).json({
        error: "Недопустимый статус канала",
      });
    }

    try {
      const result = await withTransaction(async (client) => {
        await lockChannel(client, channelId);

        const member = await client.query(
          `SELECT 1
           FROM public.yousium_user_channels
           WHERE user_id=$1 AND channel_id=$2
           FOR UPDATE`,
          [req.user.id, channelId],
        );

        if (!member.rowCount) {
          return {
            error: "Вы не подписаны на этот канал",
            code: 404,
          };
        }

        if (status === "stopped") {
          const marks = await client.query(
            `SELECT COUNT(*)::int AS count
             FROM public.yousium_user_videos uv
             JOIN public.yousium_videos v
               ON v.video_id=uv.video_id
             WHERE uv.user_id=$1 AND v.channel_id=$2`,
            [req.user.id, channelId],
          );

          if (!marks.rows[0].count) {
            return {
              error:
                "Отметьте хотя бы один ролик, чтобы изменить статус на «Перестал смотреть».",
              code: 409,
            };
          }
        }

        await client.query(
          `UPDATE public.yousium_user_channels
           SET status=$3
           WHERE user_id=$1 AND channel_id=$2`,
          [req.user.id, channelId, status],
        );

        return { status };
      });

      if (result.error) {
        return res.status(result.code).json({
          error: result.error,
        });
      }

      res.json({
        ok: true,
        status: result.status,
      });
    } catch (error) {
      console.error("[YouSium] Status:", error);

      res.status(500).json({
        error: "Не удалось изменить статус канала",
      });
    }
  });

  // Отписка.
  // Если это последняя подписка на канал — удаляем все его данные.
  router.delete("/channel/:channelId/subscribe", async (req, res) => {
    const channelId = String(req.params.channelId || "");

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    try {
      const result = await withTransaction(async (client) => {
        await lockChannel(client, channelId);

        const membership = await client.query(
          `SELECT 1
           FROM public.yousium_user_channels
           WHERE user_id=$1 AND channel_id=$2
           FOR UPDATE`,
          [req.user.id, channelId],
        );

        if (!membership.rowCount) {
          return {
            error: "Вы не подписаны на этот канал",
            code: 404,
          };
        }

        const marks = await client.query(
          `SELECT COUNT(*)::int AS count
           FROM public.yousium_user_videos uv
           JOIN public.yousium_videos v
             ON v.video_id=uv.video_id
           WHERE uv.user_id=$1 AND v.channel_id=$2`,
          [req.user.id, channelId],
        );

        if (marks.rows[0].count > 0) {
          return {
            error: `Нельзя отписаться: у вас отмечено роликов — ${marks.rows[0].count}. Сначала снимите отметки просмотренных роликов.`,
            code: 409,
          };
        }

        await client.query(
          `DELETE FROM public.yousium_user_channels
           WHERE user_id=$1 AND channel_id=$2`,
          [req.user.id, channelId],
        );

        const remaining = await client.query(
          `SELECT COUNT(*)::int AS count
           FROM public.yousium_user_channels
           WHERE channel_id=$1`,
          [channelId],
        );

        const noSubscribers = remaining.rows[0].count === 0;

        if (noSubscribers) {
          // Удаляем отметки всех пользователей этого канала.
          await client.query(
            `DELETE FROM public.yousium_user_videos uv
             USING public.yousium_videos v
             WHERE uv.video_id=v.video_id
               AND v.channel_id=$1`,
            [channelId],
          );

          // Удаляем ролики канала.
          await client.query(
            `DELETE FROM public.yousium_videos
             WHERE channel_id=$1`,
            [channelId],
          );

          // Удаляем сам канал.
          await client.query(
            `DELETE FROM public.yousium_channels
             WHERE channel_id=$1`,
            [channelId],
          );
        }

        return {
          ok: true,
          deletedChannel: noSubscribers,
        };
      });

      if (result.error) {
        return res.status(result.code).json({
          error: result.error,
        });
      }

      res.json(result);
    } catch (error) {
      console.error("[YouSium] Unsubscribe:", error);

      res.status(500).json({
        error: "Не удалось отписаться от канала",
      });
    }
  });

  // Отметка или снятие отметки с выбранных видео.
  router.post("/channel/:channelId/videos/mark", async (req, res) => {
    const channelId = String(req.params.channelId || "");

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    const videoIds = Array.isArray(req.body?.videoIds)
      ? [...new Set(req.body.videoIds.map(String))]
      : [];

    const watched = req.body?.watched !== false;

    if (!videoIds.length || videoIds.length > 500) {
      return res.status(400).json({
        error: "Передан некорректный список роликов",
      });
    }

    try {
      const member = await pool.query(
        `SELECT 1
         FROM public.yousium_user_channels
         WHERE user_id=$1 AND channel_id=$2`,
        [req.user.id, channelId],
      );

      if (!member.rowCount) {
        await ensureUserChannel(req.user.id, channelId, "video_mark");
      }

      const result = await withTransaction(async (client) => {
        await lockChannel(client, channelId);

        const valid = await client.query(
          `SELECT video_id
           FROM public.yousium_videos
           WHERE channel_id=$1
             AND video_id=ANY($2::varchar[])`,
          [channelId, videoIds],
        );

        if (!valid.rowCount) {
          return {
            error: "Ролики не найдены в базе канала",
            code: 404,
          };
        }

        const validIds = valid.rows.map((row) => row.video_id);

        if (watched) {
          await client.query(
            `INSERT INTO public.yousium_user_videos
              (user_id, video_id)
             SELECT $1, unnest($2::varchar[])
             ON CONFLICT (user_id, video_id) DO NOTHING`,
            [req.user.id, validIds],
          );

          await client.query(
            `UPDATE public.yousium_user_channels
             SET status='watching'
             WHERE user_id=$1 AND channel_id=$2`,
            [req.user.id, channelId],
          );
        } else {
          await client.query(
            `DELETE FROM public.yousium_user_videos
             WHERE user_id=$1
               AND video_id=ANY($2::varchar[])`,
            [req.user.id, validIds],
          );
        }

        const count = await client.query(
          `SELECT COUNT(*)::int AS count
           FROM public.yousium_user_videos uv
           JOIN public.yousium_videos v
             ON v.video_id=uv.video_id
           WHERE uv.user_id=$1 AND v.channel_id=$2`,
          [req.user.id, channelId],
        );

        return {
          ok: true,
          markedVideoCount: count.rows[0].count,
          status: watched ? "watching" : undefined,
        };
      });

      if (result.error) {
        return res.status(result.code).json({
          error: result.error,
        });
      }

      res.json(result);
    } catch (error) {
      console.error("[YouSium] Mark videos:", error);

      res.status(error.status || 500).json({
        error: error.message || "Не удалось сохранить отметки",
      });
    }
  });

  // Отметить все сохранённые ролики канала.
  router.post("/channel/:channelId/videos/mark-all", async (req, res) => {
    const channelId = String(req.params.channelId || "");

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    try {
      const member = await pool.query(
        `SELECT 1
         FROM public.yousium_user_channels
         WHERE user_id=$1 AND channel_id=$2`,
        [req.user.id, channelId],
      );

      if (!member.rowCount) {
        await ensureUserChannel(req.user.id, channelId, "video_mark");
      }

      const result = await withTransaction(async (client) => {
        await lockChannel(client, channelId);

        await client.query(
          `INSERT INTO public.yousium_user_videos (user_id, video_id)
           SELECT $1, video_id
           FROM public.yousium_videos
           WHERE channel_id=$2
           ON CONFLICT (user_id, video_id) DO NOTHING`,
          [req.user.id, channelId],
        );

        await client.query(
          `UPDATE public.yousium_user_channels
           SET status='watching'
           WHERE user_id=$1 AND channel_id=$2`,
          [req.user.id, channelId],
        );

        const count = await client.query(
          `SELECT COUNT(*)::int AS count
           FROM public.yousium_user_videos uv
           JOIN public.yousium_videos v
             ON v.video_id=uv.video_id
           WHERE uv.user_id=$1 AND v.channel_id=$2`,
          [req.user.id, channelId],
        );

        return {
          ok: true,
          markedVideoCount: count.rows[0].count,
        };
      });

      res.json(result);
    } catch (error) {
      console.error("[YouSium] Mark all:", error);

      res.status(error.status || 500).json({
        error: error.message || "Не удалось отметить канал",
      });
    }
  });

  // Снять все отметки пользователя в конкретном канале.
  router.delete("/channel/:channelId/videos/mark-all", async (req, res) => {
    const channelId = String(req.params.channelId || "");

    if (!isValidChannelId(channelId)) {
      return res.status(400).json({
        error: "Некорректный ID канала",
      });
    }

    try {
      const result = await pool.query(
        `DELETE FROM public.yousium_user_videos uv
         USING public.yousium_videos v
         WHERE uv.video_id=v.video_id
           AND uv.user_id=$1
           AND v.channel_id=$2
         RETURNING uv.video_id`,
        [req.user.id, channelId],
      );

      res.json({
        ok: true,
        removedCount: result.rowCount,
      });
    } catch (error) {
      console.error("[YouSium] Unmark all:", error);

      res.status(500).json({
        error: "Не удалось снять все отметки канала",
      });
    }
  });

  // Каналы, которые пользователь сейчас смотрит.
  // Сортировка и пагинация выполняются на сервере.

  router.get("/watching", async (req, res) => {
    const allowedSorts = {
      last_watched_desc: '"lastWatchedAt" DESC NULLS LAST',
      next_date_desc: '"nextVideoDate" DESC NULLS LAST',
      next_date_asc: '"nextVideoDate" ASC NULLS LAST',
      remaining_asc: "remaining ASC",
      remaining_desc: "remaining DESC",
    };

    const sort = allowedSorts[req.query.sort]
      ? req.query.sort
      : "last_watched_desc";

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 10),
    );

    const offset = (page - 1) * limit;
    const orderBy = allowedSorts[sort];

    try {
      // Считаем только каналы, где есть
      // хотя бы один непросмотренный ролик.
      const countResult = await pool.query(
        `
            SELECT COUNT(*)::int AS total
            FROM public.yousium_user_channels uc
            WHERE uc.user_id = $1
              AND uc.status = 'watching'
              AND EXISTS (
                  SELECT 1
                  FROM public.yousium_videos v
                  LEFT JOIN public.yousium_user_videos uv
                    ON uv.video_id = v.video_id
                   AND uv.user_id = uc.user_id
                  WHERE v.channel_id = uc.channel_id
                    AND uv.video_id IS NULL
              )
            `,
        [req.user.id],
      );

      const total = countResult.rows[0].total;
      const totalPages = Math.ceil(total / limit);

      const result = await pool.query(
        `
            WITH channel_stats AS (
                SELECT
                    c.channel_id AS "channelId",
                    c.title,
                    c.custom_url AS "customUrl",
                    c.thumbnail_url AS "thumbnailUrl",
                    uc.status,

                    COUNT(v.video_id)::int
                        AS "totalVideoCount",

                    COUNT(v.video_id) FILTER (
                        WHERE uv.video_id IS NOT NULL
                    )::int AS "watchedCount",

                    COUNT(v.video_id) FILTER (
                        WHERE v.video_id IS NOT NULL
                          AND uv.video_id IS NULL
                    )::int AS remaining,

                    MAX(uv.watched_at)
                        AS "lastWatchedAt"

                FROM public.yousium_user_channels uc

                JOIN public.yousium_channels c
                  ON c.channel_id = uc.channel_id

                LEFT JOIN public.yousium_videos v
                  ON v.channel_id = c.channel_id

                LEFT JOIN public.yousium_user_videos uv
                  ON uv.video_id = v.video_id
                 AND uv.user_id = uc.user_id

                WHERE uc.user_id = $1
                  AND uc.status = 'watching'

                GROUP BY
                    c.channel_id,
                    c.title,
                    c.custom_url,
                    c.thumbnail_url,
                    uc.status

                HAVING COUNT(v.video_id) FILTER (
                    WHERE v.video_id IS NOT NULL
                      AND uv.video_id IS NULL
                ) > 0
            )

            SELECT
                cs.*,

                next_video.video_id
                    AS "nextVideoId",

                next_video.title
                    AS "nextVideoTitle",

                next_video.published_at
                    AS "nextVideoDate",

                next_video.thumbnail_url
                    AS "nextVideoThumbnailUrl"

            FROM channel_stats cs

            JOIN LATERAL (
                SELECT
                    v.video_id,
                    v.title,
                    v.published_at,
                    v.thumbnail_url

                FROM public.yousium_videos v

                LEFT JOIN public.yousium_user_videos uv
                  ON uv.video_id = v.video_id
                 AND uv.user_id = $1

                WHERE v.channel_id = cs."channelId"
                  AND uv.video_id IS NULL

                ORDER BY
                    v.published_at ASC NULLS LAST,
                    v.video_id ASC

                LIMIT 1
            ) next_video ON true

            ORDER BY ${orderBy}

            LIMIT $2 OFFSET $3
            `,
        [req.user.id, limit, offset],
      );

      res.json({
        channels: result.rows,
        total,
        page,
        limit,
        totalPages,
        sort,
      });
    } catch (error) {
      console.error("[YouSium] GET watching:", error);

      res.status(500).json({
        error: "Не удалось загрузить список каналов",
      });
    }
  });

  app.use("/api/yousium", authMiddleware, router);
};
