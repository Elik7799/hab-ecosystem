
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const http = require("http");
const { Server } = require("socket.io");

const createAuthMiddleware = require("./middleware/auth.middleware");
const configureSocket = require("./socket");

const createTmdbService = require("./services/tmdb.service");
const createSeriesService = require("./services/series.service");
const createYoutubeService = require("./services/youtube.service");
const createMaintenanceJobs = require("./jobs/maintenance");
const createYousiumBackgroundUpdater = require("./jobs/yousiumBackgroundUpdate");
const createLMSiumEventCleanup = require("./jobs/lmsiumEventCleanup");

const registerAuthRoutes = require("./routes/auth.routes");
const registerImportRoutes = require("./routes/import.routes");
const registerCatalogRoutes = require("./routes/catalog.routes");
const registerEpisodesRoutes = require("./routes/episodes.routes");
const registerStatusRoutes = require("./routes/status.routes");
const registerFriendsRoutes = require("./routes/friends.routes");
const registerUsersRoutes = require("./routes/users.routes");
const registerMatchRoutes = require("./routes/match.routes");
const registerYousiumRoutes = require("./routes/yousium.routes");
const registerLMSiumRoutes = require("./routes/lmsium.routes");

function createApp() {
  const app = express();

  // Render работает за reverse proxy.
  app.set("trust proxy", 1);

  // Разрешённые frontend origins.
  const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    process.env.FRONTEND_ORIGIN ||
    "https://hab-ecosystem.vercel.app,http://localhost:5173"
  )
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const corsOptions = {
    origin(origin, callback) {
      // Разрешаем запросы без Origin, например health checks.
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/+$/, "");

      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      return callback(new Error("CORS_ORIGIN_NOT_ALLOWED"));
    },

    credentials: true,
  };

  app.use(cors(corsOptions));
  app.use(express.json({ limit: "2mb" }));

  // PostgreSQL.
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DATABASE_SSL === "false"
        ? false
        : { rejectUnauthorized: false },
  });

  // Общая проверка access token и активной сессии.
  const authMiddleware = createAuthMiddleware({ pool });

  // HTTP и Socket.IO.
  const httpServer = http.createServer(app);

  const io = new Server(httpServer, {
    cors: corsOptions,
  });

  const { onlineUsers } = configureSocket({
    io,
    pool,
  });

  // Сервисы.
  const tmdb = createTmdbService({ pool });

  const series = createSeriesService({
    pool,
    getEpisodesFromDb: tmdb.getEpisodesFromDb,
  });

  const youtube = createYoutubeService();

  // Общие зависимости для маршрутов.
  const common = {
    app,
    pool,
    authMiddleware,
    io,
    onlineUsers,
    ...tmdb,
    ...series,
    youtube,
  };

  // API routes.
  registerAuthRoutes(common);
  registerImportRoutes(common);
  registerCatalogRoutes(common);
  registerEpisodesRoutes(common);
  registerStatusRoutes(common);
  registerFriendsRoutes(common);
  registerUsersRoutes(common);
  registerMatchRoutes(common);
  registerYousiumRoutes(common);
  registerLMSiumRoutes(common);

  // Health check.
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // JSON-обработка ошибок, включая ошибки CORS.
  app.use((err, _req, res, _next) => {
    if (err.message === "CORS_ORIGIN_NOT_ALLOWED") {
      return res.status(403).json({
        error: "Источник запроса не разрешён.",
      });
    }

    console.error("Server error:", err);

    return res.status(500).json({
      error: "Внутренняя ошибка сервера.",
    });
  });

  // Фоновые задачи.
  const maintenanceJobs = createMaintenanceJobs({
    pool,
    upsertTmdbMovie: tmdb.upsertTmdbMovie,
    recalcStatusesForSeries: series.recalcStatusesForSeries,
  });

  const yousiumJobs = createYousiumBackgroundUpdater({
    pool,
    youtube,
  });

  const lmsiumJobs = createLMSiumEventCleanup({
    pool,
  });

  const jobs = {
    ...maintenanceJobs,
    ...yousiumJobs,
    ...lmsiumJobs,
  };

  return {
    app,
    httpServer,
    pool,
    io,
    jobs,
  };
}

module.exports = { createApp };
