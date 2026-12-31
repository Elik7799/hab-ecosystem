module.exports = function register({ app, pool, authMiddleware, io }) {
  // ═════════════════════════ FRIENDS (без изменений) ═════════════════════════

  app.get("/api/users/search", authMiddleware, async (req, res) => {
    const { name } = req.query;
    if (!name) return res.status(400).json({ error: "Введите ник" });
    try {
      const r = await pool.query(
        "SELECT id, name FROM users WHERE name = $1 AND id != $2",
        [name, req.user.id],
      );
      if (r.rows.length === 0)
        return res.status(404).json({ error: "Не найден" });
      res.json(r.rows[0]);
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.get("/api/friends", authMiddleware, async (req, res) => {
    const userId = req.user.id;
    try {
      const friends = await pool.query(
        `
      SELECT u.id, u.name, f.id AS friendship_id, f.status
      FROM friendships f JOIN users u
        ON u.id = CASE WHEN f.user_id_1 = $1 THEN f.user_id_2 ELSE f.user_id_1 END
      WHERE (f.user_id_1 = $1 OR f.user_id_2 = $1) AND f.status = 'accepted'
    `,
        [userId],
      );
      const requests = await pool.query(
        `
      SELECT u.id, u.name, f.id AS friendship_id, f.status
      FROM friendships f JOIN users u ON u.id = f.user_id_1
      WHERE f.user_id_2 = $1 AND f.status = 'pending'
    `,
        [userId],
      );
      res.json({ friends: friends.rows, requests: requests.rows });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.post("/api/friends", authMiddleware, async (req, res) => {
    const { friendId } = req.body;
    const userId = req.user.id;
    if (userId === friendId)
      return res.status(400).json({ error: "Нельзя себя" });
    try {
      const ex = await pool.query(
        `
      SELECT * FROM friendships
      WHERE (user_id_1 = $1 AND user_id_2 = $2) OR (user_id_1 = $2 AND user_id_2 = $1)
    `,
        [userId, friendId],
      );
      if (ex.rows.length > 0)
        return res.status(400).json({ error: "Уже существует" });
      const r = await pool.query(
        `INSERT INTO friendships (user_id_1, user_id_2, status) VALUES ($1, $2, 'pending') RETURNING *`,
        [userId, friendId],
      );
      const sender = await pool.query("SELECT name FROM users WHERE id = $1", [
        userId,
      ]);
      io.emit("friends:updated", { userIds: [userId, friendId] });
      res.json(r.rows[0]);
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.patch("/api/friends/:id", authMiddleware, async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    try {
      const r = await pool.query(
        `UPDATE friendships SET status = 'accepted' WHERE id = $1 AND user_id_2 = $2 RETURNING *`,
        [id, userId],
      );
      if (r.rows.length === 0)
        return res.status(404).json({ error: "Не найдена" });
      const f = r.rows[0];
      const accepter = await pool.query(
        "SELECT name FROM users WHERE id = $1",
        [userId],
      );
      io.emit("friends:updated", { userIds: [f.user_id_1, f.user_id_2] });
      res.json(f);
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });

  app.delete("/api/friends/:id", authMiddleware, async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    try {
      const r = await pool.query(
        `DELETE FROM friendships WHERE id = $1 AND (user_id_1 = $2 OR user_id_2 = $2) RETURNING *`,
        [id, userId],
      );
      if (r.rows.length === 0) return res.status(404).json({ error: "Нет" });
      const f = r.rows[0];
      io.emit("friends:updated", { userIds: [f.user_id_1, f.user_id_2] });
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Ошибка" });
    }
  });
};
