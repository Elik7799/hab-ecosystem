const DAILY_QUOTA_LIMIT = 8000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createYousiumBackgroundUpdater({ pool, youtube }) {
  let running = false;

  async function saveSnapshot(snapshot) {
    const client = await pool.connect();
    const channelId = snapshot.channel.channelId;

    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        channelId,
      ]);

      const c = snapshot.channel;
      await client.query(
        `INSERT INTO public.yousium_channels
          (channel_id, title, description, custom_url, thumbnail_url,
           banner_url, country, published_at, subscriber_count,
           video_count, view_count, uploads_playlist_id, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
         ON CONFLICT (channel_id) DO UPDATE SET
           title=EXCLUDED.title, description=EXCLUDED.description,
           custom_url=EXCLUDED.custom_url, thumbnail_url=EXCLUDED.thumbnail_url,
           banner_url=EXCLUDED.banner_url, country=EXCLUDED.country,
           published_at=EXCLUDED.published_at, subscriber_count=EXCLUDED.subscriber_count,
           video_count=EXCLUDED.video_count, view_count=EXCLUDED.view_count,
           uploads_playlist_id=EXCLUDED.uploads_playlist_id`,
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

      const ids = snapshot.videos.map((v) => v.videoId);
      for (const v of snapshot.videos) {
        await client.query(
          `INSERT INTO public.yousium_videos
            (video_id, channel_id, title, description, thumbnail_url,
             published_at, duration_seconds, category_id, view_count,
             like_count, comment_count, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
           ON CONFLICT (video_id) DO UPDATE SET
             channel_id=EXCLUDED.channel_id, title=EXCLUDED.title,
             description=EXCLUDED.description, thumbnail_url=EXCLUDED.thumbnail_url,
             published_at=EXCLUDED.published_at, duration_seconds=EXCLUDED.duration_seconds,
             category_id=EXCLUDED.category_id, view_count=EXCLUDED.view_count,
             like_count=EXCLUDED.like_count, comment_count=EXCLUDED.comment_count,
             updated_at=NOW()`,
          [
            v.videoId,
            channelId,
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

      // Удаляем только ролики, которых больше нет в полном снимке YouTube.
      // Отметки пользователей для существующих video_id не затрагиваются.
      // Для действительно удалённых роликов отметки удаляются FK ON DELETE CASCADE.
      if (ids.length) {
        await client.query(
          `DELETE FROM public.yousium_videos
           WHERE channel_id=$1
             AND NOT (video_id::text = ANY($2::text[]))`,
          [channelId, ids],
        );
      } else {
        // Пустой список допустим только после успешной полной загрузки снимка.
        await client.query(
          "DELETE FROM public.yousium_videos WHERE channel_id=$1",
          [channelId],
        );
      }

      await client.query(
        "UPDATE public.yousium_channels SET updated_at=NOW() WHERE channel_id=$1",
        [channelId],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async function checkAndUpdateYousiumOnStartup() {
    if (running) {
      console.log(
        "[YouSium] ⏭️ Обновление уже выполняется — пропускаю повторный запуск",
      );
      return;
    }

    running = true;
    const startedAt = Date.now();
    const quota = { used: 0 };
    let ok = 0;
    let fail = 0;

    console.log("\\n══════════════ YOUSIUM BACKGROUND UPDATE ══════════════");
    try {
      const latest = await pool.query(
        `SELECT MAX(updated_at) AS last_updated, COUNT(*)::int AS channel_count
         FROM public.yousium_channels`,
      );
      const lastUpdated = latest.rows[0]?.last_updated;
      const count = Number(latest.rows[0]?.channel_count || 0);

      if (!count) {
        console.log("[YouSium] 📭 Нет сохранённых каналов — обновлять нечего");
        return;
      }

      if (!lastUpdated) {
        console.log(
          "[YouSium] 🕒 Обновление ещё никогда не выполнялось: updated_at везде NULL",
        );
      } else {
        const hours = (Date.now() - new Date(lastUpdated).getTime()) / 3600000;
        console.log(
          `[YouSium] 🕒 Последнее обновление: ${hours.toFixed(2)} ч назад`,
        );
        if (hours < 24) {
          console.log("[YouSium] ⏭️ Прошло меньше 24 часов — пропускаю");
          return;
        }
      }

      const result = await pool.query(
        `SELECT channel_id, title, updated_at
         FROM public.yousium_channels
         ORDER BY updated_at ASC NULLS FIRST, channel_id ASC`,
      );
      const channels = result.rows;

      console.log(`[YouSium] 📺 Каналов в очереди: ${channels.length}`);
      console.log(`[YouSium] 🔋 Квота: максимум ${DAILY_QUOTA_LIMIT}`);
      console.log("[YouSium] 🔄 Сначала NULL updated_at, затем самые старые");

      for (let i = 0; i < channels.length; i++) {
        const channel = channels[i];
        const quotaBefore = quota.used;
        const onQuotaRequest = (cost, endpoint) => {
          if (quota.used + cost > DAILY_QUOTA_LIMIT) {
            const error = new Error(
              `Лимит ${DAILY_QUOTA_LIMIT} достигнут; запрос ${endpoint} требует ещё ${cost} (использовано ${quota.used})`,
            );
            error.code = "YOUSIUM_QUOTA_LIMIT";
            throw error;
          }
          quota.used += cost;
        };

        console.log(
          `\\n[${i + 1}/${channels.length}] ${channel.title || channel.channel_id}`,
        );
        console.log(`  🆔 ${channel.channel_id}`);
        console.log(
          `  🕒 updated_at: ${channel.updated_at || "NULL — высший приоритет"}`,
        );

        try {
          const snapshot = await youtube.getFullChannelSnapshot(
            channel.channel_id,
            { onQuotaRequest },
          );
          await saveSnapshot(snapshot);
          ok++;
          console.log(`  📹 Видео: ${snapshot.videos.length}`);
          console.log(`  🔋 Квота: ${quota.used - quotaBefore}`);
          console.log("  ✅ Канал и все видео обновлены");
        } catch (error) {
          if (error.code === "YOUSIUM_QUOTA_LIMIT") {
            console.log(`  🛑 ${error.message}`);
            break;
          }
          fail++;
          console.error(`  ❌ Ошибка: ${error.message}`);
          if (/quota/i.test(error.message)) {
            console.error(
              "  🛑 YouTube сообщил об исчерпании квоты — останавливаю задачу",
            );
            break;
          }
        }
        await sleep(100);
      }

      console.log("\\n[YouSium] 🏁 Обновление завершено");
      console.log(`[YouSium] ✅ Успешно: ${ok} / ❌ Ошибок: ${fail}`);
      console.log(`[YouSium] 🔋 Потрачено: ${quota.used}/${DAILY_QUOTA_LIMIT}`);
      console.log(
        `[YouSium] ⏱️ Время: ${((Date.now() - startedAt) / 1000).toFixed(1)} сек.`,
      );
    } catch (error) {
      console.error("[YouSium] checkAndUpdateYousiumOnStartup:", error);
    } finally {
      running = false;
      console.log("══════════════════════════════════════════════════════\\n");
    }
  }

  return { checkAndUpdateYousiumOnStartup };
}

module.exports = createYousiumBackgroundUpdater;
