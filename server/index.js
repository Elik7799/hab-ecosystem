
require("dotenv").config();

const { createApp } = require("./app");

async function startServer() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL не задан");
  }

  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET не задан");
  }

  const { httpServer, pool, io, jobs } = createApp();

  const port = Number(process.env.PORT) || 3001;

  // Запускаем HTTP-сервер и обрабатываем ошибку запуска.
  await new Promise((resolve, reject) => {
    const onError = (error) => {
      reject(error);
    };

    httpServer.once("error", onError);

    httpServer.listen(port, () => {
      httpServer.removeListener("error", onError);
      console.log(`Server on port ${port}`);
      resolve();
    });
  });

  let shuttingDown = false;
  let startupTimer = null;

  // Запускаем задачи независимо друг от друга:
  // ошибка одной задачи не блокирует остальные.
  const runJob = async (name, job) => {
    try {
      await job();
      console.log(`Background job completed: ${name}`);
    } catch (error) {
      console.error(`Background job failed: ${name}`, error);
    }
  };

  // Фоновые задачи запускаются через 10 секунд после старта.
  startupTimer = setTimeout(async () => {
    if (shuttingDown) return;

    await runJob(
      "cleanupFinishedLMSiumEvents",
      jobs.cleanupFinishedLMSiumEvents,
    );

    await runJob(
      "cleanupFinishedLMSiumTasks",
      jobs.cleanupFinishedLMSiumTasks,
    );

    await runJob(
      "cleanupOldMatchRooms",
      jobs.cleanupOldMatchRooms,
    );

    await runJob(
      "ensureUserMoviesExist",
      jobs.ensureUserMoviesExist,
    );

    await runJob(
      "checkAndUpdateYousiumOnStartup",
      jobs.checkAndUpdateYousiumOnStartup,
    );

    await runJob(
      "checkAndUpdateOnStartup",
      jobs.checkAndUpdateOnStartup,
    );
  }, 10000);

  // Корректное завершение сервера.
  const shutdown = async (signal) => {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(`${signal}: shutting down`);

    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }

    try {
      // Закрываем Socket.IO и HTTP-сервер.
      await new Promise((resolve, reject) => {
        io.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });

      // После закрытия соединений закрываем PostgreSQL pool.
      await pool.end();

      console.log("Server shutdown complete");
      process.exit(0);
    } catch (error) {
      console.error("Error during server shutdown:", error);
      process.exit(1);
    }
  };

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Server startup failed:", error);
    process.exit(1);
  });
}

module.exports = { startServer };
