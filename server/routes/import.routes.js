module.exports = function register({ app, pool, authMiddleware }) {
  const multer = require("multer");
  const upload = multer({ storage: multer.memoryStorage() });
  // ═════════════════════════ IMPORT ═════════════════════════

  app.post(
    "/api/import/upload",
    authMiddleware,
    upload.single("file"),
    async (req, res) => {
      const file = req.file;
      const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
      const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
      if (!file) return res.status(400).json({ error: "Файл не загружен" });
      const ext = file.originalname.split(".").pop().toLowerCase();
      if (ext !== "xlsx")
        return res.status(400).json({ error: "Только .xlsx" });
      const magic = file.buffer.slice(0, 4).toString("hex").toUpperCase();
      if (magic !== "504B0304")
        return res.status(400).json({ error: "Файл поврежден" });
      if (!TELEGRAM_TOKEN || !CHAT_ID)
        return res.status(500).json({ error: "Telegram не настроен" });
      try {
        const fd = new FormData();
        fd.append("chat_id", CHAT_ID);
        fd.append("caption", `Новый импорт от #${req.user.id}`);
        const blob = new Blob([file.buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        fd.append("document", blob, file.originalname);
        const r = await fetch(
          `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendDocument`,
          {
            method: "POST",
            body: fd,
          },
        );
        const data = await r.json();
        if (!data.ok) throw new Error(data.description || "Telegram error");
        res.json({ success: true });
      } catch {
        res.status(500).json({ error: "Не удалось отправить файл" });
      }
    },
  );

  app.post("/api/feedback", async (req, res) => {
    try {
      const { message } = req.body || {};

      if (typeof message !== "string" || message.trim().length < 10) {
        return res.status(400).json({
          error: "Минимум 10 символов",
        });
      }

      if (message.trim().length > 3000) {
        return res.status(400).json({
          error: "Сообщение слишком длинное",
        });
      }

      const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
      const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

      if (!TELEGRAM_TOKEN || !CHAT_ID) {
        return res.status(500).json({
          error: "Telegram не настроен",
        });
      }

      const text = `📩 НОВОЕ СООБЩЕНИЕ ИЗ HAB\n\n${message.trim()}`;

      const telegramResponse = await fetch(
        `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            chat_id: CHAT_ID,
            text,
          }),
        },
      );

      const data = await telegramResponse.json();

      if (!telegramResponse.ok || !data.ok) {
        console.error("Telegram feedback error:", data);

        return res.status(502).json({
          error: "Не удалось отправить сообщение",
        });
      }

      return res.json({ success: true });
    } catch (error) {
      console.error("Feedback error:", error);

      return res.status(500).json({
        error: "Ошибка отправки сообщения",
      });
    }
  });
};
