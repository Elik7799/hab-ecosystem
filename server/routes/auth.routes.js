module.exports = function register({ app, pool, authMiddleware }) {
  const bcrypt = require("bcrypt");
  const jwt = require("jsonwebtoken");
  // ═════════════════════════ AUTH ═════════════════════════

  app.post("/api/register", async (req, res) => {
    const { name, email, password } = req.body;
    try {
      const hash = await bcrypt.hash(password, 10);
      const r = await pool.query(
        "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email",
        [name, email, hash],
      );
      res.json(r.rows[0]);
    } catch (err) {
      if (err.code === "23505")
        return res.status(400).json({ error: "Email или ник уже заняты" });
      res.status(500).json({ error: "Ошибка регистрации" });
    }
  });

  app.post("/api/login", async (req, res) => {
    const { email, password } = req.body;
    try {
      const r = await pool.query("SELECT * FROM users WHERE email = $1", [
        email,
      ]);
      if (r.rows.length === 0)
        return res.status(400).json({ error: "Пользователь не найден" });
      const u = r.rows[0];
      if (!(await bcrypt.compare(password, u.password_hash))) {
        return res.status(400).json({ error: "Неверный пароль" });
      }
      const token = jwt.sign(
        { id: u.id, name: u.name },
        process.env.JWT_SECRET,
        { expiresIn: "30d" },
      );
      res.json({ token, user: { id: u.id, name: u.name, email: u.email } });
    } catch {
      res.status(500).json({ error: "Ошибка входа" });
    }
  });
};
