require("dotenv").config();

const { createApp } = require("./app");

async function startServer() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL не задан");
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET не задан");

  const { httpServer, pool, jobs } = createApp();
  const port = Number(process.env.PORT) || 3001;

  httpServer.listen(port, () => {
    console.log(`Server on port ${port}`);
  });

  // Фоновые задачи запускаются после старта HTTP-сервера и не блокируют его.
  setTimeout(async () => {
    await jobs.cleanupFinishedLMSiumEvents();
    await jobs.cleanupFinishedLMSiumTasks();
    await jobs.cleanupOldMatchRooms();
    await jobs.ensureUserMoviesExist();
    await jobs.checkAndUpdateYousiumOnStartup();
    await jobs.checkAndUpdateOnStartup();
  }, 10000);

  const shutdown = async (signal) => {
    console.log(`${signal}: shutting down`);
    httpServer.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Server startup failed:", err);
    process.exit(1);
  });
}

module.exports = { startServer };
