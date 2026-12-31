const jwt = require("jsonwebtoken");
module.exports = function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: "Нет токена" });
  try {
    req.user = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: "Неверный токен" });
  }
};
