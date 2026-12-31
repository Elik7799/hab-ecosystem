module.exports = function register({
  app,
  pool,
  authMiddleware,
  upsertTmdbMovie,
  getEpisodesFromDb,
  recalcUserSeriesStatus,
}) {
  // ═════════════════════════ STATUS ═════════════════════════

  app.post("/api/movies/bulk-statuses", authMiddleware, async (req, res) => {
    const { refs } = req.body;
    if (!Array.isArray(refs) || refs.length === 0)
      return res.json({ statuses: {} });
    try {
      const ids = refs.map((r) => r.tmdbId);
      const r = await pool.query(
        `SELECT movie_id, movie_type, status FROM user_movies
       WHERE user_id = $1 AND movie_id = ANY($2)`,
        [req.user.id, ids],
      );
      const statuses = {};
      r.rows.forEach((row) => {
        statuses[`${row.movie_id}:${row.movie_type}`] = row.status;
      });
      res.json({ statuses });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  async function getStatus(req, res, dbType) {
    const tmdbId = parseInt(req.params.id);
    const userId = req.user.id;
    try {
      const r = await pool.query(
        "SELECT status FROM user_movies WHERE user_id = $1 AND movie_id = $2 AND movie_type = $3",
        [userId, tmdbId, dbType],
      );
      let currentStatus = r.rows[0]?.status || "not_watched";

      if (
        dbType === "TV_SERIES" &&
        (currentStatus === "watching" || currentStatus === "watched")
      ) {
        const res2 = await recalcUserSeriesStatus(userId, tmdbId);
        if (res2.changed) currentStatus = res2.newStatus;
      }

      res.json({ status: currentStatus });
    } catch (err) {
      console.error("getStatus:", err.message);
      res.status(500).json({ error: "Ошибка" });
    }
  }

  async function setStatus(req, res, dbType) {
    const tmdbId = parseInt(req.params.id);
    const { status } = req.body;
    const userId = req.user.id;

    if (status === "not_watched") {
      try {
        const watched = await pool.query(
          `SELECT COUNT(*) FROM user_episodes
         WHERE user_id = $1 AND movie_id = $2 AND movie_type = $3`,
          [userId, tmdbId, dbType],
        );
        if (parseInt(watched.rows[0].count) > 0) {
          return res
            .status(400)
            .json({ error: "Нельзя сбросить, пока отмечены серии" });
        }
        await pool.query(
          "DELETE FROM user_movies WHERE user_id = $1 AND movie_id = $2 AND movie_type = $3",
          [userId, tmdbId, dbType],
        );
        return res.json({ status: "not_watched" });
      } catch (err) {
        console.error("setStatus(not_watched):", err.message);
        return res.status(500).json({ error: "Ошибка" });
      }
    }

    const allowed = ["want_to_watch", "watched", "watching", "dropped"];
    if (!allowed.includes(status))
      return res.status(400).json({ error: "Неверный статус" });

    if (dbType === "FILM" && (status === "watching" || status === "dropped")) {
      return res.status(400).json({ error: "Этот статус только для сериалов" });
    }
    if (dbType === "TV_SERIES" && status === "watched") {
      return res
        .status(400)
        .json({ error: "Сериалы нельзя отметить напрямую" });
    }

    try {
      const exists = await pool.query(
        "SELECT 1 FROM movies WHERE tmdb_id = $1 AND type = $2",
        [tmdbId, dbType],
      );
      if (exists.rows.length === 0) {
        await upsertTmdbMovie(tmdbId, dbType);
      }

      const r = await pool.query(
        `
      INSERT INTO user_movies (user_id, movie_id, movie_type, status, last_watched_at)
      VALUES (
        $1, $2, $3::varchar(20),
        $4::varchar(20),
        CASE WHEN $4::varchar(20) IN ('watching', 'dropped') THEN NOW() ELSE NULL END
      )
      ON CONFLICT (user_id, movie_id, movie_type) DO UPDATE SET
        status = EXCLUDED.status,
        last_watched_at = CASE
          WHEN EXCLUDED.status IN ('watching', 'dropped')
            THEN COALESCE(user_movies.last_watched_at, NOW())
          ELSE NULL
        END
      RETURNING *
    `,
        [userId, tmdbId, dbType, status],
      );
      res.json(r.rows[0]);
    } catch (err) {
      console.error("setStatus:", err.message);
      res.status(500).json({ error: "Ошибка сохранения", detail: err.message });
    }
  }

  app.get("/api/movies/movie/:id", authMiddleware, (req, res) =>
    getStatus(req, res, "FILM"),
  );
  app.get("/api/movies/tv/:id", authMiddleware, (req, res) =>
    getStatus(req, res, "TV_SERIES"),
  );
  app.post("/api/movies/movie/:id", authMiddleware, (req, res) =>
    setStatus(req, res, "FILM"),
  );
  app.post("/api/movies/tv/:id", authMiddleware, (req, res) =>
    setStatus(req, res, "TV_SERIES"),
  );
};
