module.exports = function register({
  app,
  pool,
  authMiddleware,
  getEpisodesFromDb,
}) {
  // ═════════════════════════ MY SERIES / WATCHLIST ═════════════════════════

  app.get("/api/users/me/watching", authMiddleware, async (req, res) => {
    const userId = req.user.id;
    try {
      const movies = await pool.query(
        `
      SELECT m.tmdb_id AS "kinopoiskId", m.tmdb_id AS "tmdbId", m.type,
        m.name_ru AS "nameRu", m.name_original AS "nameOriginal",
        m.poster_url_preview AS "posterUrlPreview",
        m.backdrop_url_preview AS "backdropUrlPreview",
        m.year,
        um.status,
        um.last_watched_at AS "lastWatchedAt"
      FROM user_movies um
      JOIN movies m ON m.tmdb_id = um.movie_id AND m.type = um.movie_type
      WHERE um.user_id = $1
        AND m.type = 'TV_SERIES'
        AND um.status IN ('watching', 'watched')
      ORDER BY um.id DESC
    `,
        [userId],
      );

      const series = [];
      for (const movie of movies.rows) {
        const episodes = await getEpisodesFromDb(movie.tmdbId, "TV_SERIES");
        const aired = episodes.filter((e) =>
          e.release_date ? new Date(e.release_date) <= new Date() : false,
        );
        if (aired.length === 0) {
          continue;
        }

        const watched = await pool.query(
          `
        SELECT season_number, episode_number FROM user_episodes
        WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'
      `,
          [userId, movie.tmdbId],
        );
        const watchedSet = new Set(
          watched.rows.map((e) => `${e.season_number}-${e.episode_number}`),
        );

        if (watchedSet.size >= aired.length) {
          if (movie.status === "watching") {
            await pool.query(
              `UPDATE user_movies SET status = 'watched'
             WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'`,
              [userId, movie.tmdbId],
            );
          }
          continue;
        }

        if (movie.status === "watched") {
          await pool.query(
            `UPDATE user_movies SET status = 'watching'
           WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'`,
            [userId, movie.tmdbId],
          );
        }

        let next = null;
        for (const ep of aired) {
          if (!watchedSet.has(`${ep.season_number}-${ep.episode_number}`)) {
            next = ep;
            break;
          }
        }

        series.push({
          ...movie,
          status: "watching",
          nextSeason: next?.season_number ?? null,
          nextEpisode: next?.episode_number ?? null,
          nextEpisodeName: next?.name_ru ?? null,
          nextEpisodeDate: next?.release_date ?? null,
          remaining: aired.length - watchedSet.size,
          totalAired: aired.length,
          watchedCount: watchedSet.size,
        });
      }
      res.json({ series });
    } catch (err) {
      console.error("/users/me/watching:", err.message);
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get(
    "/api/users/me/watchlist-series",
    authMiddleware,
    async (req, res) => {
      const userId = req.user.id;
      try {
        const r = await pool.query(
          `
      SELECT m.tmdb_id AS "kinopoiskId", m.tmdb_id AS "tmdbId", m.type,
        m.name_ru AS "nameRu", m.name_original AS "nameOriginal", m.year,
        m.poster_url_preview AS "posterUrlPreview",
        m.backdrop_url_preview AS "backdropUrlPreview",
        m.rating_imdb AS "ratingKinopoisk", m.rating_imdb AS "ratingImdb",
        m.film_length AS "filmLength"
      FROM user_movies um
      JOIN movies m ON m.tmdb_id = um.movie_id AND m.type = um.movie_type
      WHERE um.user_id = $1 AND um.status = 'want_to_watch' AND m.type = 'TV_SERIES'
      ORDER BY um.id DESC
    `,
          [userId],
        );

        const series = [];
        for (const row of r.rows) {
          const episodes = await getEpisodesFromDb(row.tmdbId, "TV_SERIES");
          const aired = episodes.filter((e) =>
            e.release_date ? new Date(e.release_date) <= new Date() : false,
          );
          const wc = await pool.query(
            `
        SELECT COUNT(*) FROM user_episodes
        WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'
      `,
            [userId, row.tmdbId],
          );
          const watchedCount = parseInt(wc.rows[0].count);
          const remaining =
            watchedCount > 0
              ? Math.max(0, aired.length - watchedCount)
              : aired.length;
          series.push({
            ...row,
            episodesCount: aired.length,
            watchedCount,
            remaining,
          });
        }
        res.json({ series });
      } catch {
        res.status(500).json({ error: "Ошибка" });
      }
    },
  );

  app.get("/api/users/me/dropped", authMiddleware, async (req, res) => {
    const userId = req.user.id;
    try {
      const r = await pool.query(
        `
      SELECT m.tmdb_id AS "kinopoiskId", m.tmdb_id AS "tmdbId", m.type,
        m.name_ru AS "nameRu", m.name_original AS "nameOriginal", m.year,
        m.poster_url_preview AS "posterUrlPreview",
        m.backdrop_url_preview AS "backdropUrlPreview",
        m.rating_imdb AS "ratingKinopoisk", m.rating_imdb AS "ratingImdb",
        m.film_length AS "filmLength",
        um.last_watched_at AS "lastWatchedAt"
      FROM user_movies um
      JOIN movies m ON m.tmdb_id = um.movie_id AND m.type = um.movie_type
      WHERE um.user_id = $1 AND um.status = 'dropped' AND m.type = 'TV_SERIES'
      ORDER BY um.last_watched_at DESC NULLS LAST, um.id DESC
    `,
        [userId],
      );

      const series = [];
      for (const row of r.rows) {
        const episodes = await getEpisodesFromDb(row.tmdbId, "TV_SERIES");
        const aired = episodes.filter((e) =>
          e.release_date ? new Date(e.release_date) <= new Date() : false,
        );
        const wc = await pool.query(
          `
        SELECT COUNT(*) FROM user_episodes
        WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'
      `,
          [userId, row.tmdbId],
        );
        const watchedCount = parseInt(wc.rows[0].count);
        const remaining =
          watchedCount > 0
            ? Math.max(0, aired.length - watchedCount)
            : aired.length;
        series.push({
          ...row,
          episodesCount: aired.length,
          watchedCount,
          remaining,
        });
      }
      res.json({ series });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/users/me/watchlist", authMiddleware, async (req, res) => {
    try {
      const r = await pool.query(
        `
      SELECT m.tmdb_id AS "kinopoiskId", m.tmdb_id AS "tmdbId", m.type,
        m.name_ru AS "nameRu", m.name_original AS "nameOriginal", m.year,
        m.poster_url_preview AS "posterUrlPreview",
        m.backdrop_url_preview AS "backdropUrlPreview",
        m.rating_imdb AS "ratingKinopoisk", m.rating_imdb AS "ratingImdb",
        m.film_length AS "filmLength", m.description,
        um.id AS "watchlistId"
      FROM user_movies um
      JOIN movies m ON m.tmdb_id = um.movie_id AND m.type = um.movie_type
      WHERE um.user_id = $1 AND um.status = 'want_to_watch' AND m.type = 'FILM'
      ORDER BY um.id DESC
    `,
        [req.user.id],
      );
      res.json({ movies: r.rows });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  // ═════════════════════════ PROFILE ═════════════════════════

  app.get("/api/users/:id", authMiddleware, async (req, res) => {
    const { id } = req.params;
    const current = req.user.id;
    try {
      const u = await pool.query(
        "SELECT id, name, email, created_at FROM users WHERE id = $1",
        [id],
      );
      if (u.rows.length === 0)
        return res.status(404).json({ error: "Не найден" });
      const user = u.rows[0];

      const cnt = await pool.query(
        `
     SELECT
       COUNT(*) FILTER (WHERE status = 'watched')        AS watched,
       COUNT(*) FILTER (WHERE status = 'want_to_watch')  AS want_to_watch,
       COUNT(*) FILTER (WHERE status = 'dropped')        AS dropped
     FROM user_movies WHERE user_id = $1
`,
        [id],
      );
      const fr = await pool.query(
        `SELECT COUNT(*) FROM friendships
       WHERE (user_id_1 = $1 OR user_id_2 = $1) AND status = 'accepted'`,
        [id],
      );

      let friendshipStatus = "none",
        friendshipId = null,
        isFriend = false;
      if (current !== parseInt(id)) {
        const f = await pool.query(
          `
        SELECT id, user_id_1, user_id_2, status FROM friendships
        WHERE (user_id_1 = $1 AND user_id_2 = $2) OR (user_id_1 = $2 AND user_id_2 = $1)
        LIMIT 1
      `,
          [current, id],
        );
        if (f.rows.length > 0) {
          const fr2 = f.rows[0];
          friendshipId = fr2.id;
          if (fr2.status === "accepted") {
            friendshipStatus = "accepted";
            isFriend = true;
          } else if (fr2.status === "pending") {
            friendshipStatus =
              fr2.user_id_1 === current
                ? "pending_outgoing"
                : "pending_incoming";
          }
        }
      }

      res.json({
        user: {
          id: user.id,
          name: user.name,
          email: current === parseInt(id) ? user.email : undefined,
          created_at: user.created_at,
        },
        stats: {
          watched: parseInt(cnt.rows[0].watched),
          want_to_watch: parseInt(cnt.rows[0].want_to_watch),
          dropped: parseInt(cnt.rows[0].dropped),
          not_watched: 0,
          friends: parseInt(fr.rows[0].count),
        },
        isFriend,
        friendshipStatus,
        friendshipId,
        isOwn: current === parseInt(id),
      });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/users/:id/movies", authMiddleware, async (req, res) => {
    const { id } = req.params;
    const current = req.user.id;
    const { status } = req.query;
    try {
      let q = `
      SELECT mv.tmdb_id AS "kinopoiskId", mv.tmdb_id AS "tmdbId", mv.type,
        mv.name_ru AS "nameRu", mv.name_original AS "nameOriginal", mv.year,
        mv.poster_url_preview AS "posterUrlPreview",
        mv.backdrop_url_preview AS "backdropUrlPreview",
        um_owner.status AS status, um_me.status AS my_status
      FROM user_movies um_owner
      LEFT JOIN movies mv
        ON mv.tmdb_id = um_owner.movie_id AND mv.type = um_owner.movie_type
      LEFT JOIN user_movies um_me
        ON um_me.movie_id = um_owner.movie_id
        AND um_me.movie_type = um_owner.movie_type
        AND um_me.user_id = $2
      WHERE um_owner.user_id = $1
    `;
      const params = [id, current];
      if (status && status !== "all") {
        q += " AND um_owner.status = $3";
        params.push(status);
      }
      q += " ORDER BY um_owner.id DESC";
      const r = await pool.query(q, params);
      res.json({ movies: r.rows });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/users/:id/common", authMiddleware, async (req, res) => {
    const { id } = req.params;
    if (req.user.id === parseInt(id))
      return res.status(400).json({ error: "Себя нельзя" });
    try {
      const r = await pool.query(
        `
      SELECT mv.tmdb_id AS "kinopoiskId", mv.tmdb_id AS "tmdbId", mv.type,
        mv.name_ru AS "nameRu", mv.name_original AS "nameOriginal", mv.year,
        mv.poster_url_preview AS "posterUrlPreview",
        u1.status AS my_status, u2.status AS their_status
      FROM user_movies u1
      JOIN user_movies u2
        ON u2.movie_id = u1.movie_id
        AND u2.movie_type = u1.movie_type
        AND u2.user_id = $2
      LEFT JOIN movies mv
        ON mv.tmdb_id = u1.movie_id AND mv.type = u1.movie_type
      WHERE u1.user_id = $1 AND u1.status = 'want_to_watch' AND u2.status = 'want_to_watch'
      ORDER BY mv.year DESC
    `,
        [req.user.id, id],
      );
      res.json({ movies: r.rows });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });
};
