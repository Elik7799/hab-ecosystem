
module.exports = function register({ app, pool, authMiddleware, io }) {
  // ═════════════════════════ FRIENDS ═════════════════════════

  app.get("/api/users/search", authMiddleware, async (req, res) => {
    const { name } = req.query;

    if (!name || typeof name !== "string") {
      return res.status(400).json({ error: "Введите ник" });
    }

    try {
      const r = await pool.query(
        "SELECT id, name FROM users WHERE name = $1 AND id != $2",
        [name.trim(), req.user.id],
      );

      if (r.rows.length === 0) {
        return res.status(404).json({ error: "Не найден" });
      }

      return res.json(r.rows[0]);
    } catch (err) {
      console.error("GET /api/users/search:", err);
      return res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/friends", authMiddleware, async (req, res) => {
    const userId = req.user.id;

    try {
      const friends = await pool.query(
        `
        SELECT u.id, u.name, f.id AS friendship_id, f.status
        FROM friendships f
        JOIN users u
          ON u.id = CASE
            WHEN f.user_id_1 = $1 THEN f.user_id_2
            ELSE f.user_id_1
          END
        WHERE (f.user_id_1 = $1 OR f.user_id_2 = $1)
          AND f.status = 'accepted'
        `,
        [userId],
      );

      const requests = await pool.query(
        `
        SELECT u.id, u.name, f.id AS friendship_id, f.status
        FROM friendships f
        JOIN users u ON u.id = f.user_id_1
        WHERE f.user_id_2 = $1
          AND f.status = 'pending'
        `,
        [userId],
      );

      return res.json({
        friends: friends.rows,
        requests: requests.rows,
      });
    } catch (err) {
      console.error("GET /api/friends:", err);
      return res.status(500).json({ error: "Ошибка" });
    }
  });

  app.post("/api/friends", authMiddleware, async (req, res) => {
    const friendId = Number(req.body?.friendId);
    const userId = req.user.id;

    if (!Number.isSafeInteger(friendId) || friendId <= 0) {
      return res.status(400).json({ error: "Некорректный пользователь" });
    }

    if (userId === friendId) {
      return res.status(400).json({ error: "Нельзя себя" });
    }

    try {
      const target = await pool.query(
        "SELECT id FROM users WHERE id = $1",
        [friendId],
      );

      if (target.rows.length === 0) {
        return res.status(404).json({ error: "Пользователь не найден" });
      }

      const existing = await pool.query(
        `
        SELECT id, status
        FROM friendships
        WHERE (user_id_1 = $1 AND user_id_2 = $2)
           OR (user_id_1 = $2 AND user_id_2 = $1)
        LIMIT 1
        `,
        [userId, friendId],
      );

      if (existing.rows.length > 0) {
        return res.status(400).json({ error: "Уже существует" });
      }

      const result = await pool.query(
        `
        INSERT INTO friendships (user_id_1, user_id_2, status)
        VALUES ($1, $2, 'pending')
        RETURNING *
        `,
        [userId, friendId],
      );

      io.to(`user_${userId}`).emit("friends:updated", {
        userIds: [userId, friendId],
      });

      io.to(`user_${friendId}`).emit("friends:updated", {
        userIds: [userId, friendId],
      });

      return res.json(result.rows[0]);
    } catch (err) {
      console.error("POST /api/friends:", err);

      if (err.code === "23505") {
        return res.status(400).json({ error: "Уже существует" });
      }

      return res.status(500).json({ error: "Ошибка" });
    }
  });

  app.patch("/api/friends/:id", authMiddleware, async (req, res) => {
    const friendshipId = Number(req.params.id);
    const userId = req.user.id;

    if (!Number.isSafeInteger(friendshipId) || friendshipId <= 0) {
      return res.status(400).json({ error: "Некорректный запрос" });
    }

    try {
      const result = await pool.query(
        `
        UPDATE friendships
        SET status = 'accepted'
        WHERE id = $1
          AND user_id_2 = $2
          AND status = 'pending'
        RETURNING *
        `,
        [friendshipId, userId],
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Не найдена" });
      }

      const friendship = result.rows[0];

      io.to(`user_${friendship.user_id_1}`).emit("friends:updated", {
        userIds: [friendship.user_id_1, friendship.user_id_2],
      });

      io.to(`user_${friendship.user_id_2}`).emit("friends:updated", {
        userIds: [friendship.user_id_1, friendship.user_id_2],
      });

      return res.json(friendship);
    } catch (err) {
      console.error("PATCH /api/friends/:id:", err);
      return res.status(500).json({ error: "Ошибка" });
    }
  });

  app.delete("/api/friends/:id", authMiddleware, async (req, res) => {
    const friendshipId = Number(req.params.id);
    const userId = req.user.id;

    if (!Number.isSafeInteger(friendshipId) || friendshipId <= 0) {
      return res.status(400).json({ error: "Некорректный запрос" });
    }

    try {
      const result = await pool.query(
        `
        DELETE FROM friendships
        WHERE id = $1
          AND (user_id_1 = $2 OR user_id_2 = $2)
        RETURNING *
        `,
        [friendshipId, userId],
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Нет" });
      }

      const friendship = result.rows[0];

      io.to(`user_${friendship.user_id_1}`).emit("friends:updated", {
        userIds: [friendship.user_id_1, friendship.user_id_2],
      });

      io.to(`user_${friendship.user_id_2}`).emit("friends:updated", {
        userIds: [friendship.user_id_1, friendship.user_id_2],
      });

      return res.json({ success: true });
    } catch (err) {
      console.error("DELETE /api/friends/:id:", err);
      return res.status(500).json({ error: "Ошибка" });
    }
  });
};
