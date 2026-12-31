module.exports = function createSeriesService({ pool, getEpisodesFromDb }) {
  // ═════════════════════════ EPISODES ═════════════════════════

  async function recalcStatus(tmdbId, userId, force = false) {
    await getEpisodesFromDb(tmdbId, "TV_SERIES");
    const res = await recalcUserSeriesStatus(userId, tmdbId, force);
    return res.newStatus;
  }

  async function recalcUserSeriesStatus(userId, tmdbId, force = false) {
    const cur = await pool.query(
      `SELECT status FROM user_movies
     WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'`,
      [userId, tmdbId],
    );
    const oldStatus = cur.rows[0]?.status || "not_watched";

    const episodes = await pool.query(
      `SELECT season_number, episode_number, air_date
     FROM tmdb_episodes
     WHERE movie_id = $1 AND movie_type = 'TV_SERIES'`,
      [tmdbId],
    );
    const now = new Date();
    const airedCount = episodes.rows.filter(
      (e) => e.air_date && new Date(e.air_date) <= now,
    ).length;

    const watched = await pool.query(
      `SELECT COUNT(*)::int AS c FROM user_episodes
     WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'`,
      [userId, tmdbId],
    );
    const watchedCount = watched.rows[0].c;

    // ── FORCE: Пользователь только что поставил отметку ──
    if (force && watchedCount > 0) {
      const newStatus =
        airedCount > 0 && watchedCount >= airedCount ? "watched" : "watching";
      if (oldStatus === newStatus && cur.rows.length > 0) {
        return { changed: false, newStatus, oldStatus };
      }
      await pool.query(
        `INSERT INTO user_movies (user_id, movie_id, movie_type, status, last_watched_at)
       VALUES ($1, $2, 'TV_SERIES', $3, NOW())
       ON CONFLICT (user_id, movie_id, movie_type) DO UPDATE SET
         status = EXCLUDED.status,
         last_watched_at = COALESCE(user_movies.last_watched_at, NOW())`,
        [userId, tmdbId, newStatus],
      );
      return { changed: true, newStatus, oldStatus };
    }

    // ── Уважаем ручные статусы ──
    if (
      oldStatus === "dropped" ||
      oldStatus === "want_to_watch" ||
      oldStatus === "not_watched"
    ) {
      return { changed: false, newStatus: oldStatus, oldStatus };
    }

    if (cur.rows.length === 0) {
      return {
        changed: false,
        newStatus: "not_watched",
        oldStatus: "not_watched",
      };
    }

    // ── ГЛАВНЫЙ ФИКС ──
    // Если ни одна серия не отмечена, НЕ сбрасываем в not_watched,
    // а оставляем статус, каким он был (например, watching).
    if (watchedCount === 0) {
      return { changed: false, newStatus: oldStatus, oldStatus };
    }

    // ── Если отмечены какие-то серии ──
    let newStatus = oldStatus;
    if (airedCount > 0 && watchedCount >= airedCount) {
      newStatus = "watched";
    } else if (
      airedCount > 0 &&
      watchedCount > 0 &&
      watchedCount < airedCount
    ) {
      newStatus = "watching";
    }

    if (newStatus !== oldStatus) {
      await pool.query(
        `UPDATE user_movies SET status = $1
       WHERE user_id = $2 AND movie_id = $3 AND movie_type = 'TV_SERIES'`,
        [newStatus, userId, tmdbId],
      );
      return { changed: true, newStatus, oldStatus };
    }
    return { changed: false, newStatus: oldStatus, oldStatus };
  }
  /**
   * Пересчитывает статусы ВСЕХ пользователей, у которых сериал в watching/watched.
   * Используется в таргетированном батче после глобального обновления.
   */
  async function recalcStatusesForSeries(tmdbId) {
    try {
      const users = await pool.query(
        `SELECT user_id FROM user_movies
       WHERE movie_id = $1 AND movie_type = 'TV_SERIES'
         AND status IN ('watching', 'watched')`,
        [tmdbId],
      );
      if (users.rows.length === 0) return { checked: 0, changed: 0 };

      let changed = 0;
      for (const row of users.rows) {
        const res = await recalcUserSeriesStatus(row.user_id, tmdbId);
        if (res.changed) changed++;
      }
      return { checked: users.rows.length, changed };
    } catch (err) {
      console.error(`recalcStatusesForSeries ${tmdbId}:`, err.message);
      return { checked: 0, changed: 0 };
    }
  }

  return { recalcStatus, recalcUserSeriesStatus, recalcStatusesForSeries };
};
