
module.exports = function createNotificationService({ pool, io, onlineUsers }) {
  function emitNotification(userId, data) {
    const sid = onlineUsers.get(userId)
    if (sid) io.to(sid).emit('notification', data)
  }
async function createNotification(userId, type, message, link = null) {
  try {
    await pool.query(
      'INSERT INTO notifications (user_id, type, message, link) VALUES ($1, $2, $3, $4)',
      [userId, type, message, link]
    )
    emitNotification(userId, { type, message, link })
  } catch (err) {
    console.error('createNotification:', err.message)
  }
}
  return { emitNotification, createNotification }
}
