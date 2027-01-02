
const jwt = require("jsonwebtoken");

module.exports = function configureSocket({ io, pool }) {
  // userId -> Set(socket.id)
  const onlineUsers = new Map();

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;

    if (!token) {
      const error = new Error("Отсутствует access token");
      error.data = { code: "AUTH_TOKEN_MISSING" };
      return next(error);
    }

    let decoded;

    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      const error = new Error("Недействительный access token");

      error.data = {
        code:
          err.name === "TokenExpiredError"
            ? "AUTH_TOKEN_EXPIRED"
            : "AUTH_TOKEN_INVALID",
      };

      return next(error);
    }

    if (
      !decoded.id ||
      !decoded.sid ||
      decoded.type !== "access"
    ) {
      const error = new Error("Недействительный access token");

      error.data = { code: "AUTH_TOKEN_INVALID" };

      return next(error);
    }

    try {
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
        const error = new Error("Сессия завершена");

        error.data = { code: "AUTH_SESSION_REVOKED" };

        return next(error);
      }

      socket.userId = decoded.id;
      socket.userName = decoded.name;
      socket.sessionId = decoded.sid;

      return next();
    } catch (err) {
      console.error("Socket authentication database error:", err);

      const error = new Error("Ошибка проверки сессии");

      error.data = { code: "AUTH_SERVER_ERROR" };

      return next(error);
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.userId;
    const sessionId = socket.sessionId;

    // Комната пользователя: уведомления о дружбе на всех устройствах.
    socket.join(`user_${userId}`);

    // Комната конкретной сессии: отзыв авторизации на устройстве.
    socket.join(`auth_session_${sessionId}`);

    const wasOffline = !onlineUsers.has(userId);

    if (wasOffline) {
      onlineUsers.set(userId, new Set());
    }

    onlineUsers.get(userId).add(socket.id);

    if (wasOffline) {
      socket.broadcast.emit("user_online", { userId });
    }

    socket.emit("online_users", Array.from(onlineUsers.keys()));

    socket.activeRooms = new Set();

    socket.on("match:join_room", async ({ roomId } = {}) => {
      const parsedRoomId = Number(roomId);

      if (
        !Number.isSafeInteger(parsedRoomId) ||
        parsedRoomId <= 0
      ) {
        return;
      }

      try {
        const accessResult = await pool.query(
          `SELECT r.id
       FROM match_rooms r
       INNER JOIN match_participants p
         ON p.room_id = r.id
       WHERE r.id = $1
         AND p.user_id = $2
         AND p.joined = TRUE
         AND p.declined = FALSE
         AND r.status != 'cancelled'
       LIMIT 1`,
          [parsedRoomId, userId],
        );

        if (accessResult.rows.length === 0) {
          socket.emit("match:error", {
            roomId: parsedRoomId,
            message: "Нет доступа к игровой комнате",
          });

          return;
        }

        socket.join(`match_room_${parsedRoomId}`);
        socket.activeRooms.add(parsedRoomId);
      } catch (err) {
        console.error("match:join_room error:", err);

        socket.emit("match:error", {
          roomId: parsedRoomId,
          message: "Не удалось подключиться к игровой комнате",
        });
      }
    });

socket.on("match:leave_room", ({ roomId } = {}) => {
  const parsedRoomId = Number(roomId);

  if (
    !Number.isSafeInteger(parsedRoomId) ||
    parsedRoomId <= 0
  ) {
    return;
  }

  socket.leave(`match_room_${parsedRoomId}`);
  socket.activeRooms.delete(parsedRoomId);
});

    socket.on("disconnect", async () => {
      const userSockets = onlineUsers.get(userId);

      if (userSockets) {
        userSockets.delete(socket.id);

        if (userSockets.size === 0) {
          onlineUsers.delete(userId);

          socket.broadcast.emit("user_offline", { userId });
        }
      }

      for (const roomId of socket.activeRooms) {
        try {
          const roomResult = await pool.query(
            `SELECT id, status
             FROM match_rooms
             WHERE id = $1`,
            [roomId],
          );

          if (
            roomResult.rows.length === 0 ||
            roomResult.rows[0].status === "cancelled"
          ) {
            continue;
          }

          setTimeout(async () => {
            try {
              // Если пользователь подключён хотя бы в одной вкладке,
              // не отменяем его игровую комнату.
              if (onlineUsers.has(userId)) return;

              const participantResult = await pool.query(
                `SELECT *
                 FROM match_participants
                 WHERE room_id = $1
                   AND user_id = $2`,
                [roomId, userId],
              );

              if (participantResult.rows.length === 0) return;

              const updateResult = await pool.query(
                `UPDATE match_rooms
                 SET status = 'cancelled',
                     cancelled_by = $1,
                     cancelled_at = NOW()
                 WHERE id = $2
                   AND status != 'cancelled'
                 RETURNING id`,
                [userId, roomId],
              );

              if (updateResult.rows.length === 0) return;

              io.to(`match_room_${roomId}`).emit("match:cancelled", {
                roomId,
                cancelledByName: socket.userName,
                reason: "disconnect",
              });
            } catch (err) {
              console.error(
                "disconnect timeout handler:",
                err.message,
              );
            }
          }, 30000);
        } catch (err) {
          console.error("disconnect room lookup:", err.message);
        }
      }
    });
  });

  return { onlineUsers };
};
