
const ALLOWED_CRITERIA = new Set([
  "common_want",
  "common_all",
  "all_want",
  "all_movies",
]);

const ALLOWED_VOTES = new Set(["yes", "no"]);

function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function getMovieType(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 20
  )
    ? value
    : null;
}

function getMovieId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function getRoomParticipant(pool, roomId, userId) {
  const result = await pool.query(
    `
      SELECT
        r.*,
        p.joined,
        p.responded,
        p.declined
      FROM match_rooms r
      JOIN match_participants p
        ON p.room_id = r.id
      WHERE r.id = $1
        AND p.user_id = $2
      LIMIT 1
    `,
    [roomId, userId],
  );

  return result.rows[0] || null;
}

async function getVotingParticipants(client, roomId) {
  const result = await client.query(
    `
      SELECT user_id
      FROM match_participants
      WHERE room_id = $1
        AND joined = TRUE
        AND declined = FALSE
    `,
    [roomId],
  );

  return result.rows.map((row) => row.user_id);
}

async function getMoviesForRound(pool, roomId, round) {
  const result = await pool.query(
    `
      SELECT
        m.movie_id AS "kinopoiskId",
        m.movie_id AS "tmdbId",
        m.movie_type AS "type",
        mv.name_ru AS "nameRu",
        mv.name_original AS "nameOriginal",
        mv.year,
        mv.poster_url_preview AS "posterUrlPreview"
      FROM match_movies m
      LEFT JOIN movies mv
        ON mv.tmdb_id = m.movie_id
        AND mv.type = m.movie_type
      WHERE m.room_id = $1
        AND m.round = $2
      ORDER BY m.id
    `,
    [roomId, round],
  );

  return result.rows;
}

module.exports = function register({
  app,
  pool,
  authMiddleware,
  io,
}) {
  // =========================================================
  // CREATE ROOM
  // =========================================================

  app.post("/api/match/rooms", authMiddleware, async (req, res) => {
    const { friendIds, criterion } = req.body || {};

    if (
      !Array.isArray(friendIds) ||
      friendIds.length === 0 ||
      friendIds.length > 30
    ) {
      return res.status(400).json({
        error: "Выберите от 1 до 30 друзей",
      });
    }

    if (!ALLOWED_CRITERIA.has(criterion)) {
      return res.status(400).json({
        error: "Неверный критерий",
      });
    }

    const ids = friendIds.map(parseId);

    if (ids.some((id) => id === null)) {
      return res.status(400).json({
        error: "Некорректный список друзей",
      });
    }

    if (new Set(ids).size !== ids.length) {
      return res.status(400).json({
        error: "В списке есть повторяющиеся друзья",
      });
    }

    if (ids.includes(req.user.id)) {
      return res.status(400).json({
        error: "Нельзя пригласить самого себя",
      });
    }

    const client = await pool.connect();
    let room;

    try {
      await client.query("BEGIN");

      // Проверяем, что все приглашённые действительно друзья.
      // Запись дружбы может быть направленной в любую сторону.
      const friendsResult = await client.query(
        `
          SELECT
            user_id_1,
            user_id_2
          FROM friendships
          WHERE status = 'accepted'
            AND (
              (
                user_id_1 = $1
                AND user_id_2 = ANY($2::integer[])
              )
              OR
              (
                user_id_2 = $1
                AND user_id_1 = ANY($2::integer[])
              )
            )
        `,
        [req.user.id, ids],
      );

      const acceptedIds = new Set(
        friendsResult.rows.map((row) =>
          row.user_id_1 === req.user.id
            ? row.user_id_2
            : row.user_id_1,
        ),
      );

      if (ids.some((id) => !acceptedIds.has(id))) {
        await client.query("ROLLBACK");

        return res.status(403).json({
          error: "Приглашать можно только друзей",
        });
      }

      const roomResult = await client.query(
        `
          INSERT INTO match_rooms (
            organizer_id,
            criterion,
            status,
            current_round
          )
          VALUES ($1, $2, 'waiting', 1)
          RETURNING *
        `,
        [req.user.id, criterion],
      );

      room = roomResult.rows[0];

      await client.query(
        `
          INSERT INTO match_participants (
            room_id,
            user_id,
            joined,
            responded
          )
          VALUES ($1, $2, TRUE, TRUE)
        `,
        [room.id, req.user.id],
      );

      for (const friendId of ids) {
        await client.query(
          `
            INSERT INTO match_participants (
              room_id,
              user_id,
              joined,
              responded
            )
            VALUES ($1, $2, FALSE, FALSE)
          `,
          [room.id, friendId],
        );
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("MATCH CREATE ERROR:", error);

      return res.status(500).json({
        error: "Не удалось создать комнату",
      });
    } finally {
      client.release();
    }

    try {
      const organizer = await pool.query(
        "SELECT name FROM users WHERE id = $1",
        [req.user.id],
      );

      for (const friendId of ids) {
        io.to(`user_${friendId}`).emit("match:invite", {
          roomId: room.id,
          organizerName: organizer.rows[0]?.name,
        });
      }
    } catch (error) {
      // Комната уже создана. Ошибка уведомления
      // не должна превращать успешное создание в ошибку.
      console.error("MATCH INVITE NOTIFICATION ERROR:", error);
    }

    return res.json(room);
  });

  // =========================================================
  // INVITATIONS
  // =========================================================

  app.get("/api/match/rooms", authMiddleware, async (req, res) => {
    try {
      const result = await pool.query(
        `
          SELECT
            r.id AS room_id,
            r.criterion,
            r.status,
            r.created_at,
            u.name AS organizer_name,
            u.id AS organizer_id
          FROM match_rooms r
          JOIN match_participants p
            ON p.room_id = r.id
          JOIN users u
            ON u.id = r.organizer_id
          WHERE p.user_id = $1
            AND p.responded = FALSE
            AND p.declined = FALSE
            AND r.status = 'waiting'
          ORDER BY r.created_at DESC
        `,
        [req.user.id],
      );

      return res.json({
        invitations: result.rows,
      });
    } catch (error) {
      console.error("MATCH INVITATIONS ERROR:", error);

      return res.status(500).json({
        error: "Не удалось загрузить приглашения",
      });
    }
  });

  // =========================================================
  // ROOM DETAILS
  // =========================================================

  app.get("/api/match/rooms/:id", authMiddleware, async (req, res) => {
    const roomId = parseId(req.params.id);

    if (!roomId) {
      return res.status(400).json({
        error: "Некорректный ID комнаты",
      });
    }

    try {
      const access = await getRoomParticipant(
        pool,
        roomId,
        req.user.id,
      );

      if (!access) {
        return res.status(403).json({
          error: "Вы не участник комнаты",
        });
      }

      const roomResult = await pool.query(
        `
          SELECT
            r.*,
            u.name AS organizer_name
          FROM match_rooms r
          JOIN users u
            ON u.id = r.organizer_id
          WHERE r.id = $1
        `,
        [roomId],
      );

      if (roomResult.rows.length === 0) {
        return res.status(404).json({
          error: "Комната не найдена",
        });
      }

      const participantsResult = await pool.query(
        `
          SELECT
            p.user_id AS id,
            u.name,
            p.joined,
            p.responded,
            p.declined,
            (p.user_id = r.organizer_id) AS is_organizer
          FROM match_participants p
          JOIN users u
            ON u.id = p.user_id
          JOIN match_rooms r
            ON r.id = p.room_id
          WHERE p.room_id = $1
          ORDER BY is_organizer DESC, p.id ASC
        `,
        [roomId],
      );

      return res.json({
        room: roomResult.rows[0],
        participants: participantsResult.rows,
      });
    } catch (error) {
      console.error("MATCH ROOM DETAILS ERROR:", error);

      return res.status(500).json({
        error: "Не удалось загрузить комнату",
      });
    }
  });

  // =========================================================
  // RESPOND TO INVITATION
  // =========================================================

  app.patch(
    "/api/match/rooms/:id/respond",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);
      const { accept } = req.body || {};

      if (!roomId || typeof accept !== "boolean") {
        return res.status(400).json({
          error: "Некорректный ответ на приглашение",
        });
      }

      const client = await pool.connect();
      let cancelled = false;
      let cancelledByName = null;

      try {
        await client.query("BEGIN");

        const roomResult = await client.query(
          `
            SELECT *
            FROM match_rooms
            WHERE id = $1
            FOR UPDATE
          `,
          [roomId],
        );

        if (roomResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(404).json({
            error: "Комната не найдена",
          });
        }

        const room = roomResult.rows[0];

        if (room.status !== "waiting") {
          await client.query("ROLLBACK");

          return res.status(409).json({
            error: "Приглашение больше неактуально",
          });
        }

        const participantResult = await client.query(
          `
            SELECT *
            FROM match_participants
            WHERE room_id = $1
              AND user_id = $2
            FOR UPDATE
          `,
          [roomId, req.user.id],
        );

        const participant = participantResult.rows[0];

        if (!participant || participant.responded) {
          await client.query("ROLLBACK");

          return res.status(409).json({
            error: "Приглашение уже обработано или недоступно",
          });
        }

        await client.query(
          `
            UPDATE match_participants
            SET
              responded = TRUE,
              declined = $1,
              joined = $2
            WHERE room_id = $3
              AND user_id = $4
          `,
          [!accept, accept, roomId, req.user.id],
        );

        if (!accept) {
          await client.query(
            `
              UPDATE match_rooms
              SET
                status = 'cancelled',
                cancelled_by = $1,
                cancelled_at = NOW()
              WHERE id = $2
                AND status = 'waiting'
            `,
            [req.user.id, roomId],
          );

          const nameResult = await client.query(
            "SELECT name FROM users WHERE id = $1",
            [req.user.id],
          );

          cancelledByName = nameResult.rows[0]?.name || null;
          cancelled = true;
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        console.error("MATCH RESPOND ERROR:", error);

        return res.status(500).json({
          error: "Не удалось обработать приглашение",
        });
      } finally {
        client.release();
      }

      if (cancelled) {
        io.to(`match_room_${roomId}`).emit("match:cancelled", {
          roomId,
          cancelledByName,
          reason: "declined",
        });
      } else {
        io.to(`match_room_${roomId}`).emit("match:updated", {
          roomId,
        });
      }

      return res.json({
        success: true,
        accepted: accept,
      });
    },
  );

  // =========================================================
  // GET MOVIES FOR CURRENT ROUND
  // =========================================================

  app.get(
    "/api/match/rooms/:id/movies",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);

      if (!roomId) {
        return res.status(400).json({
          error: "Некорректный ID комнаты",
        });
      }

      try {
        const access = await getRoomParticipant(
          pool,
          roomId,
          req.user.id,
        );

        if (!access) {
          return res.status(403).json({
            error: "Вы не участник комнаты",
          });
        }

        if (!access.joined || access.declined) {
          return res.status(403).json({
            error: "Вы не присоединились к комнате",
          });
        }

        const movies = await getMoviesForRound(
          pool,
          roomId,
          access.current_round,
        );

        return res.json({
          movies,
          round: access.current_round,
        });
      } catch (error) {
        console.error("MATCH MOVIES ERROR:", error);

        return res.status(500).json({
          error: "Не удалось загрузить фильмы",
        });
      }
    },
  );

  // =========================================================
  // START FIRST ROUND
  // =========================================================

  app.post(
    "/api/match/rooms/:id/round",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);

      if (!roomId) {
        return res.status(400).json({
          error: "Некорректный ID комнаты",
        });
      }

      const client = await pool.connect();
      let round = null;
      let movies = null;

      try {
        await client.query("BEGIN");

        const roomResult = await client.query(
          `
            SELECT *
            FROM match_rooms
            WHERE id = $1
            FOR UPDATE
          `,
          [roomId],
        );

        if (roomResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(404).json({
            error: "Комната не найдена",
          });
        }

        const room = roomResult.rows[0];

        if (room.organizer_id !== req.user.id) {
          await client.query("ROLLBACK");

          return res.status(403).json({
            error: "Только организатор может начать раунд",
          });
        }

        if (room.status === "cancelled") {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "Комната закрыта",
          });
        }

        if (room.status !== "waiting" || room.current_round !== 1) {
          await client.query("ROLLBACK");

          return res.status(409).json({
            error: "Первый раунд уже запущен",
          });
        }

        const participants = await client.query(
          `
            SELECT user_id
            FROM match_participants
            WHERE room_id = $1
              AND responded = TRUE
              AND joined = TRUE
              AND declined = FALSE
          `,
          [roomId],
        );

        const allParticipants = await client.query(
          `
            SELECT COUNT(*)::integer AS total
            FROM match_participants
            WHERE room_id = $1
          `,
          [roomId],
        );

        const participantIds = participants.rows.map(
          (row) => row.user_id,
        );

        if (
          participantIds.length !==
          allParticipants.rows[0].total
        ) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "Не все участники приняли приглашение",
          });
        }

        if (participantIds.length < 2) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "Недостаточно участников",
          });
        }

        let movieQuery;

        switch (room.criterion) {
          case "common_want":
            movieQuery = await client.query(
              `
                SELECT
                  movie_id,
                  movie_type
                FROM user_movies
                WHERE user_id = ANY($1::integer[])
                  AND status = 'want_to_watch'
                GROUP BY movie_id, movie_type
                HAVING COUNT(DISTINCT user_id) = $2
              `,
              [participantIds, participantIds.length],
            );
            break;

          case "common_all":
            movieQuery = await client.query(
              `
                SELECT
                  movie_id,
                  movie_type
                FROM user_movies
                WHERE user_id = ANY($1::integer[])
                GROUP BY movie_id, movie_type
                HAVING COUNT(DISTINCT user_id) = $2
              `,
              [participantIds, participantIds.length],
            );
            break;

          case "all_want":
            movieQuery = await client.query(
              `
                SELECT DISTINCT
                  movie_id,
                  movie_type
                FROM user_movies
                WHERE user_id = ANY($1::integer[])
                  AND status = 'want_to_watch'
              `,
              [participantIds],
            );
            break;

          case "all_movies":
            movieQuery = await client.query(
              `
                SELECT DISTINCT
                  movie_id,
                  movie_type
                FROM user_movies
                WHERE user_id = ANY($1::integer[])
              `,
              [participantIds],
            );
            break;

          default:
            await client.query("ROLLBACK");

            return res.status(400).json({
              error: "Неизвестный критерий комнаты",
            });
        }

        if (movieQuery.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.json({
            movies: [],
            round: 1,
          });
        }

        for (const movie of movieQuery.rows) {
          await client.query(
            `
              INSERT INTO match_movies (
                room_id,
                movie_id,
                movie_type,
                round
              )
              SELECT $1, $2, $3, 1
              WHERE NOT EXISTS (
                SELECT 1
                FROM match_movies
                WHERE room_id = $1
                  AND movie_id = $2
                  AND movie_type = $3
                  AND round = 1
              )
            `,
            [roomId, movie.movie_id, movie.movie_type],
          );
        }

        await client.query(
          `
            UPDATE match_rooms
            SET status = 'voting'
            WHERE id = $1
          `,
          [roomId],
        );

        movies = await getMoviesForRound(
          client,
          roomId,
          1,
        );

        round = 1;

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        console.error("MATCH START ROUND ERROR:", error);

        return res.status(500).json({
          error: "Не удалось начать голосование",
        });
      } finally {
        client.release();
      }

      io.to(`match_room_${roomId}`).emit("match:round_started", {
        roomId,
        round,
      });

      return res.json({
        movies,
        round,
      });
    },
  );

  // =========================================================
  // VOTE
  // =========================================================

  app.post(
    "/api/match/rooms/:id/vote",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);
      const { movieId: rawMovieId, movieType, vote } = req.body || {};

      const movieId = getMovieId(rawMovieId);
      const type = getMovieType(movieType);

      if (!roomId || !movieId || !type) {
        return res.status(400).json({
          error: "Некорректные данные фильма",
        });
      }

      if (!ALLOWED_VOTES.has(vote)) {
        return res.status(400).json({
          error: "Неверный голос",
        });
      }

      const client = await pool.connect();
      let currentRound;

      try {
        await client.query("BEGIN");

        // Блокировка комнаты сериализует голосование
        // и не позволяет двум запросам одного пользователя
        // одновременно создать две записи.
        const roomResult = await client.query(
          `
            SELECT *
            FROM match_rooms
            WHERE id = $1
            FOR UPDATE
          `,
          [roomId],
        );

        if (roomResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(404).json({
            error: "Комната не найдена",
          });
        }

        const room = roomResult.rows[0];

        if (room.status !== "voting") {
          await client.query("ROLLBACK");

          return res.status(409).json({
            error: "Голосование сейчас недоступно",
          });
        }

        const participantResult = await client.query(
          `
            SELECT joined, declined
            FROM match_participants
            WHERE room_id = $1
              AND user_id = $2
          `,
          [roomId, req.user.id],
        );

        const participant = participantResult.rows[0];

        if (
          !participant ||
          !participant.joined ||
          participant.declined
        ) {
          await client.query("ROLLBACK");

          return res.status(403).json({
            error: "Вы не участник голосования",
          });
        }

        const movieResult = await client.query(
          `
            SELECT id
            FROM match_movies
            WHERE room_id = $1
              AND round = $2
              AND movie_id = $3
              AND movie_type = $4
            LIMIT 1
          `,
          [roomId, room.current_round, movieId, type],
        );

        if (movieResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "Фильм не относится к текущему раунду",
          });
        }

        const existingVote = await client.query(
          `
            SELECT id
            FROM match_votes
            WHERE room_id = $1
              AND user_id = $2
              AND round = $3
              AND movie_id = $4
              AND movie_type = $5
            LIMIT 1
          `,
          [
            roomId,
            req.user.id,
            room.current_round,
            movieId,
            type,
          ],
        );

        if (existingVote.rows.length > 0) {
          await client.query(
            `
              UPDATE match_votes
              SET vote = $1
              WHERE id = $2
            `,
            [vote, existingVote.rows[0].id],
          );
        } else {
          await client.query(
            `
              INSERT INTO match_votes (
                room_id,
                movie_id,
                movie_type,
                user_id,
                vote,
                round
              )
              VALUES ($1, $2, $3, $4, $5, $6)
            `,
            [
              roomId,
              movieId,
              type,
              req.user.id,
              vote,
              room.current_round,
            ],
          );
        }

        currentRound = room.current_round;

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        console.error("MATCH VOTE ERROR:", error);

        return res.status(500).json({
          error: "Не удалось сохранить голос",
        });
      } finally {
        client.release();
      }

      io.to(`match_room_${roomId}`).emit("match:vote", {
        roomId,
        movieId,
        userId: req.user.id,
      });

      return res.json({
        success: true,
      });
    },
  );

  // =========================================================
  // VOTE PROGRESS FOR ONE MOVIE
  // =========================================================

  app.get(
    "/api/match/rooms/:id/votes/:movieId",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);
      const movieId = getMovieId(req.params.movieId);

      if (!roomId || !movieId) {
        return res.status(400).json({
          error: "Некорректные параметры",
        });
      }

      try {
        const access = await getRoomParticipant(
          pool,
          roomId,
          req.user.id,
        );

        if (!access) {
          return res.status(403).json({
            error: "Вы не участник комнаты",
          });
        }

        const movie = await pool.query(
          `
            SELECT id, movie_type
            FROM match_movies
            WHERE room_id = $1
              AND round = $2
              AND movie_id = $3
            LIMIT 1
          `,
          [roomId, access.current_round, movieId],
        );

        if (movie.rows.length === 0) {
          return res.status(404).json({
            error: "Фильм не найден в текущем раунде",
          });
        }

        const totalResult = await pool.query(
          `
            SELECT COUNT(*)::integer AS total
            FROM match_participants
            WHERE room_id = $1
              AND joined = TRUE
              AND declined = FALSE
          `,
          [roomId],
        );

        const votedResult = await pool.query(
          `
            SELECT COUNT(DISTINCT user_id)::integer AS total
            FROM match_votes
            WHERE room_id = $1
              AND movie_id = $2
              AND movie_type = $3
              AND round = $4
          `,
          [
            roomId,
            movieId,
            movie.rows[0].movie_type,
            access.current_round,
          ],
        );

        const totalParticipants = totalResult.rows[0].total;
        const votedCount = votedResult.rows[0].total;

        return res.json({
          allVoted:
            totalParticipants > 0 &&
            votedCount === totalParticipants,
          votedCount,
          totalParticipants,
        });
      } catch (error) {
        console.error("MATCH VOTE PROGRESS ERROR:", error);

        return res.status(500).json({
          error: "Не удалось проверить голоса",
        });
      }
    },
  );

  // =========================================================
  // RESULTS
  // =========================================================

  app.get(
    "/api/match/rooms/:id/results",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);

      if (!roomId) {
        return res.status(400).json({
          error: "Некорректный ID комнаты",
        });
      }

      try {
        const access = await getRoomParticipant(
          pool,
          roomId,
          req.user.id,
        );

        if (!access) {
          return res.status(403).json({
            error: "Вы не участник комнаты",
          });
        }

        if (access.status !== "voting") {
          return res.status(409).json({
            error: "Голосование не активно",
          });
        }

        const totalResult = await pool.query(
          `
            SELECT COUNT(*)::integer AS total
            FROM match_participants
            WHERE room_id = $1
              AND joined = TRUE
              AND declined = FALSE
          `,
          [roomId],
        );

        const totalParticipants = totalResult.rows[0].total;

        if (totalParticipants < 2) {
          return res.status(409).json({
            error: "Недостаточно участников",
          });
        }

        // Результат возвращается только после того,
        // как каждый участник проголосовал за каждый фильм.
        const incomplete = await pool.query(
          `
            SELECT EXISTS (
              SELECT 1
              FROM match_movies m
              WHERE m.room_id = $1
                AND m.round = $2
                AND (
                  SELECT COUNT(DISTINCT v.user_id)
                  FROM match_votes v
                  WHERE v.room_id = m.room_id
                    AND v.movie_id = m.movie_id
                    AND v.movie_type = m.movie_type
                    AND v.round = m.round
                ) < $3
            ) AS has_incomplete
          `,
          [
            roomId,
            access.current_round,
            totalParticipants,
          ],
        );

        if (incomplete.rows[0].has_incomplete) {
          return res.status(409).json({
            error: "Не все участники проголосовали",
          });
        }

        const result = await pool.query(
          `
            SELECT
              m.movie_id AS "kinopoiskId",
              m.movie_id AS "tmdbId",
              m.movie_type AS "type",
              mv.name_ru AS "nameRu",
              mv.name_original AS "nameOriginal",
              mv.year,
              mv.poster_url_preview AS "posterUrlPreview"
            FROM match_movies m
            LEFT JOIN movies mv
              ON mv.tmdb_id = m.movie_id
              AND mv.type = m.movie_type
            JOIN match_votes v
              ON v.room_id = m.room_id
              AND v.movie_id = m.movie_id
              AND v.movie_type = m.movie_type
              AND v.round = m.round
            WHERE m.room_id = $1
              AND m.round = $2
            GROUP BY
              m.id,
              m.movie_id,
              m.movie_type,
              mv.name_ru,
              mv.name_original,
              mv.year,
              mv.poster_url_preview
            HAVING COUNT(
              DISTINCT CASE
                WHEN v.vote = 'yes' THEN v.user_id
              END
            ) = $3
            ORDER BY m.id
          `,
          [
            roomId,
            access.current_round,
            totalParticipants,
          ],
        );

        return res.json({
          approved: result.rows,
          round: access.current_round,
        });
      } catch (error) {
        console.error("MATCH RESULTS ERROR:", error);

        return res.status(500).json({
          error: "Не удалось загрузить результаты",
        });
      }
    },
  );

  // =========================================================
  // NEXT ROUND
  // =========================================================

  app.post(
    "/api/match/rooms/:id/next-round",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);

      if (!roomId) {
        return res.status(400).json({
          error: "Некорректный ID комнаты",
        });
      }

      const client = await pool.connect();
      let newRound;
      let movies;

      try {
        await client.query("BEGIN");

        const roomResult = await client.query(
          `
            SELECT *
            FROM match_rooms
            WHERE id = $1
            FOR UPDATE
          `,
          [roomId],
        );

        if (roomResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(404).json({
            error: "Комната не найдена",
          });
        }

        const room = roomResult.rows[0];

        if (room.organizer_id !== req.user.id) {
          await client.query("ROLLBACK");

          return res.status(403).json({
            error: "Только организатор может начать следующий раунд",
          });
        }

        if (room.status !== "voting") {
          await client.query("ROLLBACK");

          return res.status(409).json({
            error: "Комната не находится в режиме голосования",
          });
        }

        const participantIds = await getVotingParticipants(
          client,
          roomId,
        );

        if (participantIds.length < 2) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "Недостаточно участников",
          });
        }

        const totalMoviesResult = await client.query(
          `
            SELECT COUNT(*)::integer AS total
            FROM match_movies
            WHERE room_id = $1
              AND round = $2
          `,
          [roomId, room.current_round],
        );

        const totalMovies = totalMoviesResult.rows[0].total;

        if (totalMovies === 0) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "В текущем раунде нет фильмов",
          });
        }

        const incomplete = await client.query(
          `
            SELECT EXISTS (
              SELECT 1
              FROM match_movies m
              WHERE m.room_id = $1
                AND m.round = $2
                AND (
                  SELECT COUNT(DISTINCT v.user_id)
                  FROM match_votes v
                  WHERE v.room_id = m.room_id
                    AND v.movie_id = m.movie_id
                    AND v.movie_type = m.movie_type
                    AND v.round = m.round
                ) < $3
            ) AS has_incomplete
          `,
          [
            roomId,
            room.current_round,
            participantIds.length,
          ],
        );

        if (incomplete.rows[0].has_incomplete) {
          await client.query("ROLLBACK");

          return res.status(409).json({
            error: "Не все участники проголосовали",
          });
        }

        const approved = await client.query(
          `
            SELECT
              movie_id,
              movie_type
            FROM match_votes
            WHERE room_id = $1
              AND round = $2
              AND vote = 'yes'
            GROUP BY movie_id, movie_type
            HAVING COUNT(DISTINCT user_id) = $3
          `,
          [
            roomId,
            room.current_round,
            participantIds.length,
          ],
        );

        if (approved.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            error: "Нет одобренных фильмов",
          });
        }

        newRound = room.current_round + 1;

        for (const movie of approved.rows) {
          await client.query(
            `
              INSERT INTO match_movies (
                room_id,
                movie_id,
                movie_type,
                round
              )
              SELECT $1, $2, $3, $4
              WHERE NOT EXISTS (
                SELECT 1
                FROM match_movies
                WHERE room_id = $1
                  AND movie_id = $2
                  AND movie_type = $3
                  AND round = $4
              )
            `,
            [
              roomId,
              movie.movie_id,
              movie.movie_type,
              newRound,
            ],
          );
        }

        await client.query(
          `
            UPDATE match_rooms
            SET current_round = $1
            WHERE id = $2
          `,
          [newRound, roomId],
        );

        movies = await getMoviesForRound(
          client,
          roomId,
          newRound,
        );

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        console.error("MATCH NEXT ROUND ERROR:", error);

        return res.status(500).json({
          error: "Не удалось начать следующий раунд",
        });
      } finally {
        client.release();
      }

      io.to(`match_room_${roomId}`).emit("match:round_started", {
        roomId,
        round: newRound,
      });

      return res.json({
        success: true,
        round: newRound,
        movies,
      });
    },
  );

  // =========================================================
  // CANCEL ROOM
  // =========================================================

  app.patch(
    "/api/match/rooms/:id/cancel",
    authMiddleware,
    async (req, res) => {
      const roomId = parseId(req.params.id);

      if (!roomId) {
        return res.status(400).json({
          error: "Некорректный ID комнаты",
        });
      }

      const client = await pool.connect();
      let cancelledByName = null;
      let alreadyCancelled = false;

      try {
        await client.query("BEGIN");

        const roomResult = await client.query(
          `
            SELECT *
            FROM match_rooms
            WHERE id = $1
            FOR UPDATE
          `,
          [roomId],
        );

        if (roomResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(404).json({
            error: "Комната не найдена",
          });
        }

        const participantResult = await client.query(
          `
            SELECT id
            FROM match_participants
            WHERE room_id = $1
              AND user_id = $2
          `,
          [roomId, req.user.id],
        );

        if (participantResult.rows.length === 0) {
          await client.query("ROLLBACK");

          return res.status(403).json({
            error: "Вы не участник комнаты",
          });
        }

        const room = roomResult.rows[0];

        if (room.status === "cancelled") {
          alreadyCancelled = true;
        } else {
          await client.query(
            `
              UPDATE match_rooms
              SET
                status = 'cancelled',
                cancelled_by = $1,
                cancelled_at = NOW()
              WHERE id = $2
            `,
            [req.user.id, roomId],
          );

          const nameResult = await client.query(
            "SELECT name FROM users WHERE id = $1",
            [req.user.id],
          );

          cancelledByName = nameResult.rows[0]?.name || null;
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        console.error("MATCH CANCEL ERROR:", error);

        return res.status(500).json({
          error: "Не удалось отменить комнату",
        });
      } finally {
        client.release();
      }

      if (!alreadyCancelled) {
        io.to(`match_room_${roomId}`).emit("match:cancelled", {
          roomId,
          cancelledByName,
          reason: "cancelled",
        });
      }

      return res.json({
        success: true,
      });
    },
  );
};
