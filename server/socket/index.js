const jwt = require("jsonwebtoken");

module.exports = function configureSocket({ io, pool }) {
  const onlineUsers = new Map();

  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error("Нет токена"));
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = decoded.id;
      socket.userName = decoded.name;
      next();
    } catch {
      next(new Error("Неверный токен"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.userId;
    onlineUsers.set(userId, socket.id);
    socket.broadcast.emit("user_online", { userId });
    socket.emit("online_users", Array.from(onlineUsers.keys()));
    socket.activeRooms = new Set();

    socket.on("match:join_room", ({ roomId }) => {
      socket.join(`match_room_${roomId}`);
      socket.activeRooms.add(roomId);
    });
    socket.on("match:leave_room", ({ roomId }) => {
      socket.leave(`match_room_${roomId}`);
      socket.activeRooms.delete(roomId);
    });

    socket.on("disconnect", async () => {
      onlineUsers.delete(userId);
      socket.broadcast.emit("user_offline", { userId });
      for (const roomId of socket.activeRooms) {
        try {
          const r = await pool.query(
            "SELECT id, status FROM match_rooms WHERE id = $1",
            [roomId],
          );
          if (r.rows.length === 0 || r.rows[0].status === "cancelled") continue;
          setTimeout(async () => {
            try {
              if (onlineUsers.has(userId)) return;
              const p = await pool.query(
                "SELECT * FROM match_participants WHERE room_id = $1 AND user_id = $2",
                [roomId, userId],
              );
              if (p.rows.length === 0) return;
              await pool.query(
                `UPDATE match_rooms SET status = 'cancelled', cancelled_by = $1, cancelled_at = NOW()
                 WHERE id = $2 AND status != 'cancelled'`,
                [userId, roomId],
              );
              io.to(`match_room_${roomId}`).emit("match:cancelled", {
                roomId,
                cancelledByName: socket.userName,
                reason: "disconnect",
              });
            } catch (err) {
              console.error("disconnect handler:", err.message);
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
