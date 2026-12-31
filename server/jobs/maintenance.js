module.exports = function createMaintenanceJobs({
  pool,
  upsertTmdbMovie,
  recalcStatusesForSeries,
}) {
  // ═════════════════════════ MATCH ROOM CLEANUP ═════════════════════════

  async function cleanupOldMatchRooms() {
    try {
      const r = await pool.query(`
      DELETE FROM match_rooms
      WHERE created_at < NOW() - INTERVAL '7 days'
         OR created_at IS NULL
      RETURNING id
    `);

      if (r.rows.length > 0) {
        console.log(
          `🧹 Match cleanup: удалено ${r.rows.length} старых комнат (и все связанные данные)`,
        );
      } else {
        console.log("🧹 Match cleanup: старых комнат нет");
      }
    } catch (err) {
      console.error("cleanupOldMatchRooms:", err.message);
    }
  }

  // ═════════════════════════ HYDRATE USER_MOVIES ═════════════════════════

  /**
   * Гарантирует, что все (movie_id, movie_type) из user_movies
   * существуют в movies. Для отсутствующих — подтягивает из TMDB.
   * Логирует каждый кейс.
   */
  async function ensureUserMoviesExist() {
    console.log("🔎 Проверка user_movies на сирот в movies...");

    try {
      const { rows } = await pool.query(`
      SELECT DISTINCT um.movie_id, um.movie_type
      FROM user_movies um
      LEFT JOIN movies m
        ON m.tmdb_id = um.movie_id AND m.type = um.movie_type
      WHERE m.id IS NULL
        AND um.movie_id IS NOT NULL
        AND um.movie_type IN ('FILM', 'TV_SERIES')
      ORDER BY um.movie_type, um.movie_id
    `);

      if (rows.length === 0) {
        console.log("✅ Сирот нет — все user_movies есть в movies");
        return;
      }

      console.log(
        `⚠️  Найдено ${rows.length} сирот в user_movies. Восстанавливаю...`,
      );

      let ok = 0;
      let fail = 0;

      for (let i = 0; i < rows.length; i++) {
        const { movie_id, movie_type } = rows[i];
        const prefix = `[${i + 1}/${rows.length}] ${movie_type}/${movie_id}`;

        try {
          await upsertTmdbMovie(movie_id, movie_type);

          const check = await pool.query(
            "SELECT 1 FROM movies WHERE tmdb_id = $1 AND type = $2",
            [movie_id, movie_type],
          );
          if (check.rows.length === 0) {
            console.log(
              `  ⚠️  ${prefix} — upsert прошёл, но строки в movies нет (TMDB не вернул?)`,
            );
            fail++;
          } else {
            console.log(`  ✅ ${prefix} — добавлен/обновлён`);
            ok++;
          }
        } catch (err) {
          console.log(`  ❌ ${prefix} — ошибка: ${err.message}`);
          fail++;
        }

        await new Promise((r) => setTimeout(r, 250));
      }

      console.log(`🏁 Восстановление user_movies: ✅ ${ok} / ❌ ${fail}`);
    } catch (err) {
      console.error("ensureUserMoviesExist:", err.message);
    }
  }

  // ═════════════════════════ BACKGROUND UPDATE ═════════════════════════

  async function updateOldMovies(batchSize = 41) {
    console.log(`🕒 Background update: batch=${batchSize}`);
    const startedAt = Date.now();

    try {
      const r = await pool.query(
        `
      SELECT tmdb_id, type FROM movies WHERE tmdb_id > 0
      ORDER BY COALESCE(last_checked_at, created_at) ASC
      LIMIT $1
    `,
        [batchSize],
      );

      if (r.rows.length === 0) {
        console.log("✅ Nothing to update");
        return;
      }

      const total = r.rows.length;
      console.log(`🕒 Обновляю ${total} записей...`);

      let ok = 0;
      let fail = 0;
      const processed = [];
      const seriesWithNewEpisodes = [];

      for (let i = 0; i < total; i++) {
        const row = r.rows[i];
        const idx = `[${i + 1}/${total}]`;
        const label = `${row.type}/${row.tmdb_id}`;

        let beforeCount = null;
        if (row.type === "TV_SERIES") {
          const before = await pool.query(
            `SELECT COUNT(*)::int AS c FROM tmdb_episodes
           WHERE movie_id = $1 AND movie_type = 'TV_SERIES'`,
            [row.tmdb_id],
          );
          beforeCount = before.rows[0].c;
        }

        try {
          await upsertTmdbMovie(row.tmdb_id, row.type);
          processed.push(row.tmdb_id);
          ok++;
          console.log(`  ✓ ${idx} ${label}`);

          if (row.type === "TV_SERIES" && beforeCount !== null) {
            const after = await pool.query(
              `SELECT COUNT(*)::int AS c FROM tmdb_episodes
             WHERE movie_id = $1 AND movie_type = 'TV_SERIES'`,
              [row.tmdb_id],
            );
            const afterCount = after.rows[0].c;
            if (afterCount > beforeCount) {
              console.log(`    ↳ новых серий: ${afterCount - beforeCount}`);
              seriesWithNewEpisodes.push(row.tmdb_id);
            }
          }
        } catch (err) {
          fail++;
          console.error(`  ❌ ${idx} ${label} — ${err.message}`);
        }

        if ((i + 1) % 25 === 0) {
          const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0);
          const pct = (((i + 1) / total) * 100).toFixed(0);
          console.log(
            `  ── прогресс ${i + 1}/${total} (${pct}%), прошло ${elapsed}s, ✅${ok} ❌${fail}`,
          );
        }

        await new Promise((r) => setTimeout(r, 250));
      }

      if (processed.length > 0) {
        await pool.query(
          "UPDATE movies SET last_checked_at_all = NOW() WHERE tmdb_id = ANY($1)",
          [processed],
        );
      }

      if (seriesWithNewEpisodes.length > 0) {
        console.log(
          `🔄 Пересчёт статусов для ${seriesWithNewEpisodes.length} сериалов с новыми сериями...`,
        );
        let totalChecked = 0;
        let totalChanged = 0;
        for (const tmdbId of seriesWithNewEpisodes) {
          const res = await recalcStatusesForSeries(tmdbId);
          totalChecked += res.checked;
          totalChanged += res.changed;
        }
        console.log(
          `🔄 Пересчитано: проверено ${totalChecked} пользовательских статусов, изменено ${totalChanged}`,
        );
      }

      const dur = ((Date.now() - startedAt) / 1000).toFixed(0);
      console.log(`🏁 Done: ✅ ${ok} / ❌ ${fail} за ${dur}s`);
    } catch (err) {
      console.error("updateOldMovies:", err);
    }
  }

  async function checkAndUpdateOnStartup() {
    try {
      //========================================================================

      // Вариант 1: пропуск <1ч, динамический batch
      // const FORCE_ALWAYS = false

      // Вариант 2: всегда запускать
      const FORCE_ALWAYS = true;

      let stavka = 15;
      let stavkamax = stavka * 24;
      //========================================================================

      const r = await pool.query(
        "SELECT MAX(last_checked_at_all) AS lu FROM movies",
      );
      const last = r.rows[0]?.lu;
      const now = Date.now();

      let batch = stavka;
      if (FORCE_ALWAYS) {
        console.log('🕒 Фон. обновление: режим "всегда", batch = ' + stavkamax);
        batch = stavkamax;
      } else if (!last) {
        console.log(
          "🕒 Фон. обновление: никогда не запускалось → batch = " + stavkamax,
        );
        batch = stavkamax;
      } else {
        const dh = (now - new Date(last).getTime()) / (1000 * 60 * 60);
        console.log(
          `🕒 Фон. обновление: последнее было ${dh.toFixed(2)}ч назад`,
        );
        if (dh < 1) {
          console.log("🕒 Прошло меньше 1ч — пропускаю (так задумано)");
          return;
        }
        if (dh >= 24) {
          batch = stavkamax;
          console.log(`🕒 Прошло ≥ 24ч → batch = ` + stavkamax);
        } else {
          batch = Math.min(stavkamax, Math.floor(dh * stavka));
          console.log(`🕒 batch=${batch} (${dh.toFixed(2)}ч × ${stavka})`);
        }
      }
      await updateOldMovies(batch);
    } catch (err) {
      console.error("checkAndUpdateOnStartup:", err);
    }
  }
  return {
    cleanupOldMatchRooms,
    ensureUserMoviesExist,
    updateOldMovies,
    checkAndUpdateOnStartup,
  };
};
