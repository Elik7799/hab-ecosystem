module.exports = function register({
  app,
  pool,
  authMiddleware,
  onlineUsers,
  io,
}) {
  // ═════════════════════════ MATCH ═════════════════════════

  app.post("/api/match/rooms", authMiddleware, async (req, res) => {
    const { friendIds, criterion } = req.body;
    if (!friendIds || friendIds.length === 0)
      return res.status(400).json({ error: "Выберите друга" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const rr = await client.query(
        `
      INSERT INTO match_rooms (organizer_id, criterion, status, current_round)
      VALUES ($1, $2, 'waiting', 1) RETURNING *
    `,
        [req.user.id, criterion],
      );
      const room = rr.rows[0];
      await client.query(
        `
      INSERT INTO match_participants (room_id, user_id, joined, responded)
      VALUES ($1, $2, TRUE, TRUE)
    `,
        [room.id, req.user.id],
      );
      for (const fid of friendIds) {
        await client.query(
          `
        INSERT INTO match_participants (room_id, user_id, joined, responded)
        VALUES ($1, $2, FALSE, FALSE)
      `,
          [room.id, fid],
        );
      }
      await client.query("COMMIT");

      const org = await pool.query("SELECT name FROM users WHERE id = $1", [
        req.user.id,
      ]);
      for (const fid of friendIds) {
        const fs = onlineUsers.get(fid);
        if (fs)
          io.to(fs).emit("match:invite", {
            roomId: room.id,
            organizerName: org.rows[0]?.name,
          });
      }
      res.json(room);
    } catch {
      await client.query("ROLLBACK");
      res.status(500).json({ error: "Ошибка" });
    } finally {
      client.release();
    }
  });

  app.get("/api/match/rooms", authMiddleware, async (req, res) => {
    try {
      const r = await pool.query(
        `
      SELECT r.id AS room_id, r.criterion, r.status, r.created_at,
        u.name AS organizer_name, u.id AS organizer_id
      FROM match_rooms r
      JOIN match_participants p ON p.room_id = r.id
      JOIN users u ON u.id = r.organizer_id
      WHERE p.user_id = $1 AND p.responded = FALSE AND r.status = 'waiting'
      ORDER BY r.created_at DESC
    `,
        [req.user.id],
      );
      res.json({ invitations: r.rows });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/match/rooms/:id/movies", authMiddleware, async (req, res) => {
    try {
      const rr = await pool.query(
        "SELECT current_round FROM match_rooms WHERE id = $1",
        [req.params.id],
      );
      if (rr.rows.length === 0)
        return res.status(404).json({ error: "Не найдена" });
      const round = rr.rows[0].current_round;
      const r = await pool.query(
        `
      SELECT m.movie_id AS "kinopoiskId", m.movie_id AS "tmdbId", m.movie_type AS "type",
        mv.name_ru AS "nameRu", mv.name_original AS "nameOriginal",
        mv.year, mv.poster_url_preview AS "posterUrlPreview"
      FROM match_movies m
      LEFT JOIN movies mv
        ON mv.tmdb_id = m.movie_id AND mv.type = m.movie_type
      WHERE m.room_id = $1 AND m.round = $2
    `,
        [req.params.id, round],
      );
      res.json({ movies: r.rows, round });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/match/rooms/:id", authMiddleware, async (req, res) => {
    try {
      const rr = await pool.query(
        `
      SELECT r.*, u.name AS organizer_name
      FROM match_rooms r JOIN users u ON u.id = r.organizer_id
      WHERE r.id = $1
    `,
        [req.params.id],
      );
      if (rr.rows.length === 0)
        return res.status(404).json({ error: "Не найдена" });
      const part = await pool.query(
        `
      SELECT p.user_id AS id, u.name, p.joined, p.responded, p.declined,
        (p.user_id = r.organizer_id) AS is_organizer
      FROM match_participants p
      JOIN users u ON u.id = p.user_id
      JOIN match_rooms r ON r.id = p.room_id
      WHERE p.room_id = $1
      ORDER BY is_organizer DESC
    `,
        [req.params.id],
      );
      res.json({ room: rr.rows[0], participants: part.rows });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.patch(
    "/api/match/rooms/:id/respond",
    authMiddleware,
    async (req, res) => {
      const { accept } = req.body;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const upd = await client.query(
          `
      UPDATE match_participants
      SET responded = TRUE, declined = $1, joined = $2
      WHERE room_id = $3 AND user_id = $4 RETURNING *
    `,
          [!accept, accept, req.params.id, req.user.id],
        );
        if (upd.rows.length === 0) {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "Нет" });
        }
        if (!accept) {
          await client.query(
            `
        UPDATE match_rooms SET status = 'cancelled', cancelled_by = $1, cancelled_at = NOW()
        WHERE id = $2
      `,
            [req.user.id, req.params.id],
          );
          const decliner = await client.query(
            "SELECT name FROM users WHERE id = $1",
            [req.user.id],
          );
          const room = await client.query(
            "SELECT organizer_id FROM match_rooms WHERE id = $1",
            [req.params.id],
          );
        }
        await client.query("COMMIT");
        io.to(`match_room_${req.params.id}`).emit("match:updated", {
          roomId: req.params.id,
        });
        res.json({ success: true, accepted: accept });
      } catch {
        await client.query("ROLLBACK");
        res.status(500).json({ error: "Ошибка" });
      } finally {
        client.release();
      }
    },
  );

  app.post("/api/match/rooms/:id/round", authMiddleware, async (req, res) => {
    try {
      const rr = await pool.query("SELECT * FROM match_rooms WHERE id = $1", [
        req.params.id,
      ]);
      if (rr.rows.length === 0)
        return res.status(404).json({ error: "Не найдена" });
      const room = rr.rows[0];
      if (room.organizer_id !== req.user.id)
        return res.status(403).json({ error: "Только организатор" });
      if (room.status === "cancelled")
        return res.status(400).json({ error: "Закрыта" });

      if (room.current_round === 1) {
        const notResp = await pool.query(
          `SELECT COUNT(*) FROM match_participants WHERE room_id = $1 AND responded = FALSE`,
          [req.params.id],
        );
        if (parseInt(notResp.rows[0].count) > 0)
          return res.status(400).json({ error: "Не все приняли" });
      }

      const parts = await pool.query(
        "SELECT user_id FROM match_participants WHERE room_id = $1",
        [req.params.id],
      );
      const pids = parts.rows.map((p) => p.user_id);
      let mq,
        params = [];

      if (room.current_round === 1) {
        params.push(pids);
        switch (room.criterion) {
          case "common_want":
            mq = `SELECT movie_id, movie_type FROM user_movies
                WHERE user_id = ANY($1) AND status = 'want_to_watch'
                GROUP BY movie_id, movie_type
                HAVING COUNT(DISTINCT user_id) = $2`;
            params.push(pids.length);
            break;
          case "common_all":
            mq = `SELECT movie_id, movie_type FROM user_movies
                WHERE user_id = ANY($1)
                GROUP BY movie_id, movie_type
                HAVING COUNT(DISTINCT user_id) = $2`;
            params.push(pids.length);
            break;
          case "all_want":
            mq = `SELECT DISTINCT movie_id, movie_type FROM user_movies
                WHERE user_id = ANY($1) AND status = 'want_to_watch'`;
            break;
          default:
            mq = `SELECT DISTINCT movie_id, movie_type FROM user_movies WHERE user_id = ANY($1)`;
        }
      } else {
        const prev = await pool.query(
          `
        SELECT movie_id, movie_type FROM match_votes
        WHERE room_id = $1 AND round = $2 AND vote = 'yes'
        GROUP BY movie_id, movie_type
        HAVING COUNT(DISTINCT user_id) = $3
      `,
          [req.params.id, room.current_round - 1, pids.length],
        );
        if (prev.rows.length === 0)
          return res.json({ movies: [], round: room.current_round });
        for (const row of prev.rows) {
          await pool.query(
            `
          INSERT INTO match_movies (room_id, movie_id, movie_type, round)
          VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING
        `,
            [req.params.id, row.movie_id, row.movie_type, room.current_round],
          );
        }
        mq = `SELECT movie_id, movie_type FROM match_movies WHERE room_id = $1 AND round = $2`;
        params.push(req.params.id, room.current_round);
      }

      if (room.current_round === 1) {
        const movs = await pool.query(mq, params);
        if (movs.rows.length === 0) return res.json({ movies: [], round: 1 });
        for (const row of movs.rows) {
          await pool.query(
            `
          INSERT INTO match_movies (room_id, movie_id, movie_type, round)
          VALUES ($1, $2, $3, 1) ON CONFLICT DO NOTHING
        `,
            [req.params.id, row.movie_id, row.movie_type],
          );
        }
      }

      await pool.query(
        `UPDATE match_rooms SET status = 'voting' WHERE id = $1`,
        [req.params.id],
      );
      const md = await pool.query(
        `
      SELECT m.movie_id AS "kinopoiskId", m.movie_id AS "tmdbId", m.movie_type AS "type",
        mv.name_ru AS "nameRu", mv.name_original AS "nameOriginal",
        mv.year, mv.poster_url_preview AS "posterUrlPreview"
      FROM match_movies m
      LEFT JOIN movies mv ON mv.tmdb_id = m.movie_id AND mv.type = m.movie_type
      WHERE m.room_id = $1 AND m.round = $2
    `,
        [req.params.id, room.current_round],
      );
      io.to(`match_room_${req.params.id}`).emit("match:round_started", {
        roomId: req.params.id,
        round: room.current_round,
      });
      res.json({ movies: md.rows, round: room.current_round });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.post("/api/match/rooms/:id/vote", authMiddleware, async (req, res) => {
    const { movieId, movieType, vote } = req.body;
    if (!["yes", "no"].includes(vote))
      return res.status(400).json({ error: "Неверный голос" });
    try {
      const rr = await pool.query(
        "SELECT current_round FROM match_rooms WHERE id = $1",
        [req.params.id],
      );
      const round = rr.rows[0]?.current_round || 1;
      await pool.query(
        `
      INSERT INTO match_votes (room_id, movie_id, movie_type, user_id, vote, round)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (room_id, movie_id, user_id, round) DO UPDATE SET vote = EXCLUDED.vote
    `,
        [req.params.id, movieId, movieType, req.user.id, vote, round],
      );
      io.to(`match_room_${req.params.id}`).emit("match:vote", {
        roomId: req.params.id,
        movieId,
        userId: req.user.id,
      });
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get(
    "/api/match/rooms/:id/votes/:movieId",
    authMiddleware,
    async (req, res) => {
      try {
        const rr = await pool.query(
          "SELECT current_round FROM match_rooms WHERE id = $1",
          [req.params.id],
        );
        const round = rr.rows[0]?.current_round || 1;
        const tot = await pool.query(
          "SELECT COUNT(*) FROM match_participants WHERE room_id = $1",
          [req.params.id],
        );
        const v = await pool.query(
          `
      SELECT COUNT(DISTINCT user_id) FROM match_votes
      WHERE room_id = $1 AND movie_id = $2 AND round = $3
    `,
          [req.params.id, req.params.movieId, round],
        );
        const totalP = parseInt(tot.rows[0].count);
        const voted = parseInt(v.rows[0].count);
        res.json({
          allVoted: voted === totalP,
          votedCount: voted,
          totalParticipants: totalP,
        });
      } catch {
        res.status(500).json({ error: "Ошибка" });
      }
    },
  );

  app.get("/api/match/rooms/:id/results", authMiddleware, async (req, res) => {
    try {
      const rr = await pool.query(
        "SELECT current_round FROM match_rooms WHERE id = $1",
        [req.params.id],
      );
      const round = rr.rows[0]?.current_round || 1;
      const tot = await pool.query(
        "SELECT COUNT(*) FROM match_participants WHERE room_id = $1",
        [req.params.id],
      );
      const totalP = parseInt(tot.rows[0].count);

      const r = await pool.query(
        `
      SELECT m.movie_id AS "kinopoiskId", m.movie_id AS "tmdbId", m.movie_type AS "type",
        mv.name_ru AS "nameRu", mv.name_original AS "nameOriginal",
        mv.year, mv.poster_url_preview AS "posterUrlPreview"
      FROM match_movies m
      LEFT JOIN match_votes v
        ON v.room_id = m.room_id AND v.movie_id = m.movie_id
        AND v.movie_type = m.movie_type AND v.round = $2
      LEFT JOIN movies mv ON mv.tmdb_id = m.movie_id AND mv.type = m.movie_type
      WHERE m.room_id = $1 AND m.round = $2
      GROUP BY m.movie_id, m.movie_type, mv.name_ru, mv.name_original, mv.year, mv.poster_url_preview
      HAVING COUNT(CASE WHEN v.vote = 'yes' THEN 1 END) = $3
    `,
        [req.params.id, round, totalP],
      );
      res.json({ approved: r.rows, round });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.post(
    "/api/match/rooms/:id/next-round",
    authMiddleware,
    async (req, res) => {
      try {
        const rr = await pool.query("SELECT * FROM match_rooms WHERE id = $1", [
          req.params.id,
        ]);
        const room = rr.rows[0];
        if (room.organizer_id !== req.user.id)
          return res.status(403).json({ error: "Только организатор" });
        const newRound = room.current_round + 1;
        const parts = await pool.query(
          "SELECT user_id FROM match_participants WHERE room_id = $1",
          [req.params.id],
        );

        const approved = await pool.query(
          `
      SELECT movie_id, movie_type FROM match_votes
      WHERE room_id = $1 AND round = $2 AND vote = 'yes'
      GROUP BY movie_id, movie_type
      HAVING COUNT(DISTINCT user_id) = $3
    `,
          [req.params.id, room.current_round, parts.rows.length],
        );
        if (approved.rows.length === 0)
          return res.status(400).json({ error: "Нет одобренных" });

        for (const row of approved.rows) {
          await pool.query(
            `
        INSERT INTO match_movies (room_id, movie_id, movie_type, round)
        VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING
      `,
            [req.params.id, row.movie_id, row.movie_type, newRound],
          );
        }
        await pool.query(
          `UPDATE match_rooms SET current_round = $1, status = 'voting' WHERE id = $2`,
          [newRound, req.params.id],
        );

        const md = await pool.query(
          `
      SELECT m.movie_id AS "kinopoiskId", m.movie_id AS "tmdbId", m.movie_type AS "type",
        mv.name_ru AS "nameRu", mv.name_original AS "nameOriginal",
        mv.year, mv.poster_url_preview AS "posterUrlPreview"
      FROM match_movies m
      LEFT JOIN movies mv ON mv.tmdb_id = m.movie_id AND mv.type = m.movie_type
      WHERE m.room_id = $1 AND m.round = $2
    `,
          [req.params.id, newRound],
        );
        io.to(`match_room_${req.params.id}`).emit("match:round_started", {
          roomId: req.params.id,
          round: newRound,
        });
        res.json({ success: true, round: newRound, movies: md.rows });
      } catch {
        res.status(500).json({ error: "Ошибка" });
      }
    },
  );

  app.patch("/api/match/rooms/:id/cancel", authMiddleware, async (req, res) => {
    try {
      const p = await pool.query(
        "SELECT * FROM match_participants WHERE room_id = $1 AND user_id = $2",
        [req.params.id, req.user.id],
      );
      if (p.rows.length === 0)
        return res.status(403).json({ error: "Вы не участник" });
      await pool.query(
        `UPDATE match_rooms SET status = 'cancelled', cancelled_by = $1, cancelled_at = NOW() WHERE id = $2`,
        [req.user.id, req.params.id],
      );
      const canceller = await pool.query(
        "SELECT name FROM users WHERE id = $1",
        [req.user.id],
      );
      const others = await pool.query(
        "SELECT user_id FROM match_participants WHERE room_id = $1 AND user_id != $2",
        [req.params.id, req.user.id],
      );
      io.to(`match_room_${req.params.id}`).emit("match:cancelled", {
        roomId: req.params.id,
        cancelledByName: canceller.rows[0]?.name,
      });
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });
};
