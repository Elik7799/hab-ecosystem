module.exports = function register({ app, pool, authMiddleware }) {
// ═════════════════════════ NOTIFICATIONS ═════════════════════════

app.get('/api/notifications', authMiddleware, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT id, type, message, link, read, created_at FROM notifications
      WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50
    `, [req.user.id])
    const u = await pool.query(
      'SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read = FALSE',
      [req.user.id]
    )
    res.json({ notifications: r.rows, unreadCount: parseInt(u.rows[0].count) })
  } catch { res.status(500).json({ error: 'Ошибка' }) }
})

app.patch('/api/notifications/:id/read', authMiddleware, async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    )
    res.json({ success: true })
  } catch { res.status(500).json({ error: 'Ошибка' }) }
})

app.patch('/api/notifications/read-all', authMiddleware, async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE',
      [req.user.id]
    )
    res.json({ success: true })
  } catch { res.status(500).json({ error: 'Ошибка' }) }
})

}
