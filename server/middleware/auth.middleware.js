
const jwt = require("jsonwebtoken");

module.exports = function createAuthMiddleware({ pool }) {
  return async function authMiddleware(req, res, next) {
    const header = req.headers.authorization;

    if (!header || !header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Требуется авторизация" });
    }

    const token = header.slice(7).trim();

    if (!token) {
      return res.status(401).json({ error: "Требуется авторизация" });
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      if (!decoded.id || !decoded.sid || decoded.type !== "access") {
        return res.status(401).json({ error: "Недействительный токен" });
      }

      const session = await pool.query(
        `SELECT id
         FROM auth_sessions
         WHERE id = $1
           AND user_id = $2
           AND revoked_at IS NULL
           AND expires_at > NOW()
         LIMIT 1`,
        [decoded.sid, decoded.id],
      );

      if (session.rows.length === 0) {
        return res.status(401).json({ error: "Сессия завершена" });
      }

      req.user = {
        id: decoded.id,
        name: decoded.name,
        sid: decoded.sid,
      };

      return next();
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({ error: "Срок действия токена истёк" });
      }

      if (err.name === "JsonWebTokenError") {
        return res.status(401).json({ error: "Недействительный токен" });
      }

      console.error("Auth middleware error:", err.message);
      return res.status(500).json({ error: "Ошибка проверки авторизации" });
    }
  };
};
