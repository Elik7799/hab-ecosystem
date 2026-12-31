module.exports = function register({
  app,
  pool,
  authMiddleware,
  recalcStatus,
}) {
  app.post("/api/episodes/toggle", authMiddleware, async (req, res) => {
    const { movieId, seasonNumber, episodeNumber, watched } = req.body;
    const userId = req.user.id;
    try {
      if (watched) {
        await pool.query(
          `
        INSERT INTO user_episodes (user_id, movie_id, movie_type, season_number, episode_number)
        VALUES ($1, $2, 'TV_SERIES', $3, $4)
        ON CONFLICT (user_id, movie_id, movie_type, season_number, episode_number) DO NOTHING
      `,
          [userId, movieId, seasonNumber, episodeNumber],
        );
      } else {
        await pool.query(
          `
        DELETE FROM user_episodes
        WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'
          AND season_number = $3 AND episode_number = $4
      `,
          [userId, movieId, seasonNumber, episodeNumber],
        );
      }
      const newStatus = await recalcStatus(movieId, userId, watched === true);
      res.json({ success: true, newStatus });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка отметки серии" });
    }
  });

  app.post("/api/episodes/bulk-toggle", authMiddleware, async (req, res) => {
    const { movieId, seasonNumber, episodes, watched } = req.body;
    const userId = req.user.id;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const ep of episodes) {
        if (watched) {
          await client.query(
            `
          INSERT INTO user_episodes (user_id, movie_id, movie_type, season_number, episode_number)
          VALUES ($1, $2, 'TV_SERIES', $3, $4)
          ON CONFLICT (user_id, movie_id, movie_type, season_number, episode_number) DO NOTHING
        `,
            [userId, movieId, seasonNumber, ep.episode_number],
          );
        } else {
          await client.query(
            `
          DELETE FROM user_episodes
          WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'
            AND season_number = $3 AND episode_number = $4
        `,
            [userId, movieId, seasonNumber, ep.episode_number],
          );
        }
      }
      await client.query("COMMIT");
      const newStatus = await recalcStatus(movieId, userId, watched === true);
      res.json({ success: true, newStatus });
    } catch (err) {
      await client.query("ROLLBACK");
      res.status(500).json({ error: "Ошибка" });
    } finally {
      client.release();
    }
  });
};
