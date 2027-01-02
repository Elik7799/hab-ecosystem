
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_DAYS = 30;
const REFRESH_COOKIE_NAME = "hab_refresh_token";
const REFRESH_COOKIE_PATH = "/api/auth";

function createRefreshToken() {
  return crypto.randomBytes(64).toString("base64url");
}

function hashRefreshToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getRefreshCookie(req) {
  const cookieHeader = req.headers.cookie || "";

  for (const item of cookieHeader.split(";")) {
    const separatorIndex = item.indexOf("=");

    if (separatorIndex === -1) continue;

    const name = item.slice(0, separatorIndex).trim();
    const value = item.slice(separatorIndex + 1).trim();

    if (name === REFRESH_COOKIE_NAME) {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }

  return null;
}

function getCookieOptions() {
  const allowedSameSite = new Set(["strict", "lax", "none"]);
  const configuredSameSite = (
    process.env.AUTH_COOKIE_SAME_SITE || "lax"
  ).toLowerCase();

  const sameSite = allowedSameSite.has(configuredSameSite)
    ? configuredSameSite
    : "lax";

  return {
    httpOnly: true,
    secure: process.env.AUTH_COOKIE_SECURE === "true",
    sameSite,
    path: REFRESH_COOKIE_PATH,
  };
}

function setRefreshCookie(res, token, expiresAt) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...getCookieOptions(),
    expires: expiresAt,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, getCookieOptions());
}

function createAccessToken(user, sessionId) {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      sid: sessionId,
      type: "access",
    },
    process.env.JWT_SECRET,
    {
      expiresIn: ACCESS_TOKEN_TTL,
    },
  );
}

function getRefreshExpiry() {
  return new Date(
    Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  );
}

module.exports = function register({ app, pool, authMiddleware, io }) {
  // Регистрация.
  app.post("/api/register", async (req, res) => {
    const { name, email, password } = req.body || {};

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      password.length < 6
    ) {
      return res.status(400).json({
        error: "Проверьте имя, email и пароль (минимум 6 символов)",
      });
    }

    try {
      const hash = await bcrypt.hash(password, 10);

      const result = await pool.query(
        `INSERT INTO users (name, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, name, email`,
        [name.trim(), email.trim(), hash],
      );

      return res.json(result.rows[0]);
    } catch (err) {
      if (err.code === "23505") {
        return res.status(400).json({
          error: "Email или ник уже заняты",
        });
      }

      console.error("Registration error:", err.message);

      return res.status(500).json({
        error: "Ошибка регистрации",
      });
    }
  });

  // Вход: создаём отдельную сессию устройства.
  app.post("/api/login", async (req, res) => {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        error: "Введите email и пароль",
      });
    }

    try {
      const result = await pool.query(
        `SELECT id, name, email, password_hash
         FROM users
         WHERE email = $1
         LIMIT 1`,
        [email.trim()],
      );

      if (result.rows.length === 0) {
        return res.status(400).json({
          error: "Пользователь не найден",
        });
      }

      const user = result.rows[0];

      const passwordMatches = await bcrypt.compare(
        password,
        user.password_hash,
      );

      if (!passwordMatches) {
        return res.status(400).json({
          error: "Неверный пароль",
        });
      }

      const sessionId = crypto.randomUUID();
      const refreshToken = createRefreshToken();
      const refreshTokenHash = hashRefreshToken(refreshToken);
      const expiresAt = getRefreshExpiry();

      await pool.query(
        `INSERT INTO auth_sessions (
           id,
           user_id,
           refresh_token_hash,
           user_agent,
           ip_address,
           expires_at
         )
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          sessionId,
          user.id,
          refreshTokenHash,
          req.get("user-agent") || null,
          req.ip || null,
          expiresAt,
        ],
      );

      const accessToken = createAccessToken(user, sessionId);

      setRefreshCookie(res, refreshToken, expiresAt);

      return res.json({
        accessToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
        },
      });
    } catch (err) {
      console.error("Login error:", err.message);

      return res.status(500).json({
        error: "Ошибка входа",
      });
    }
  });

  // Обновление access token и ротация refresh token.
  app.post("/api/auth/refresh", async (req, res) => {
    const oldRefreshToken = getRefreshCookie(req);

    if (!oldRefreshToken) {
      clearRefreshCookie(res);

      return res.status(401).json({
        error: "Сессия не найдена",
      });
    }

    const oldHash = hashRefreshToken(oldRefreshToken);
    const newRefreshToken = createRefreshToken();
    const newHash = hashRefreshToken(newRefreshToken);
    const newExpiresAt = getRefreshExpiry();

    let client;

    try {
      client = await pool.connect();

      await client.query("BEGIN");

      const sessionResult = await client.query(
        `UPDATE auth_sessions
         SET refresh_token_hash = $1,
             last_used_at = NOW(),
             expires_at = $2
         WHERE refresh_token_hash = $3
           AND revoked_at IS NULL
           AND expires_at > NOW()
         RETURNING id, user_id`,
        [newHash, newExpiresAt, oldHash],
      );

      if (sessionResult.rows.length === 0) {
        await client.query("ROLLBACK");
        clearRefreshCookie(res);

        return res.status(401).json({
          error: "Сессия недействительна или завершена",
        });
      }

      const session = sessionResult.rows[0];

      const userResult = await client.query(
        `SELECT id, name, email
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [session.user_id],
      );

      if (userResult.rows.length === 0) {
        await client.query("ROLLBACK");
        clearRefreshCookie(res);

        return res.status(401).json({
          error: "Пользователь не найден",
        });
      }

      await client.query("COMMIT");

      const user = userResult.rows[0];
      const accessToken = createAccessToken(user, session.id);

      setRefreshCookie(res, newRefreshToken, newExpiresAt);

      return res.json({
        accessToken,
        user,
      });
    } catch (err) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // Транзакция могла уже завершиться.
        }
      }

      console.error("Refresh error:", err.message);

      return res.status(500).json({
        error: "Ошибка обновления сессии",
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  });

  // Информация о текущем пользователе.
  app.get("/api/auth/me", authMiddleware, async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT id, name, email
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [req.user.id],
      );

      if (result.rows.length === 0) {
        return res.status(401).json({
          error: "Пользователь не найден",
        });
      }

      return res.json({
        user: result.rows[0],
      });
    } catch (err) {
      console.error("Auth me error:", err.message);

      return res.status(500).json({
        error: "Ошибка получения пользователя",
      });
    }
  });

  // Выход: завершаем только сессию текущего устройства.
  app.post("/api/auth/logout", async (req, res) => {
    const refreshToken = getRefreshCookie(req);

    try {
      let sessionId = null;

      if (refreshToken) {
        const result = await pool.query(
          `UPDATE auth_sessions
           SET revoked_at = NOW(),
               revoked_reason = 'logout'
           WHERE refresh_token_hash = $1
             AND revoked_at IS NULL
           RETURNING id`,
          [hashRefreshToken(refreshToken)],
        );

        sessionId = result.rows[0]?.id || null;
      }

      if (!sessionId) {
        const header = req.headers.authorization;

        if (header && header.startsWith("Bearer ")) {
          try {
            const decoded = jwt.verify(
              header.slice(7).trim(),
              process.env.JWT_SECRET,
              { ignoreExpiration: true },
            );

            if (
              decoded.type === "access" &&
              decoded.sid &&
              decoded.id
            ) {
              sessionId = decoded.sid;

              await pool.query(
                `UPDATE auth_sessions
                 SET revoked_at = NOW(),
                     revoked_reason = 'logout'
                 WHERE id = $1
                   AND user_id = $2
                   AND revoked_at IS NULL`,
                [sessionId, decoded.id],
              );
            }
          } catch {
            // Logout доступен даже с повреждённым токеном.
          }
        }
      }

      if (sessionId && io) {
        io.to(`auth_session_${sessionId}`).emit("auth:revoked");
      }

      clearRefreshCookie(res);

      return res.json({ ok: true });
    } catch (err) {
      console.error("Logout error:", err.message);

      clearRefreshCookie(res);

      return res.status(500).json({
        error: "Ошибка выхода",
      });
    }
  });
};
