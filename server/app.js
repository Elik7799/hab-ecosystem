
const express = require('express')
const cors = require('cors')
const { Pool } = require('pg')
const http = require('http')
const { Server } = require('socket.io')

const authMiddleware = require('./middleware/auth.middleware')
const configureSocket = require('./socket')
const createTmdbService = require('./services/tmdb.service')
const createSeriesService = require('./services/series.service')
const createNotificationService = require('./services/notifications.service')
const createYoutubeService = require('./services/youtube.service')
const createMaintenanceJobs = require('./jobs/maintenance')
const createYousiumBackgroundUpdater = require('./jobs/yousiumBackgroundUpdate')
const createLMSiumEventCleanup = require('./jobs/lmsiumEventCleanup')

const registerAuthRoutes = require('./routes/auth.routes')
const registerImportRoutes = require('./routes/import.routes')
const registerCatalogRoutes = require('./routes/catalog.routes')
const registerEpisodesRoutes = require('./routes/episodes.routes')
const registerStatusRoutes = require('./routes/status.routes')
const registerFriendsRoutes = require('./routes/friends.routes')
const registerNotificationsRoutes = require('./routes/notifications.routes')
const registerUsersRoutes = require('./routes/users.routes')
const registerMatchRoutes = require('./routes/match.routes')
const registerYousiumRoutes = require('./routes/yousium.routes')
const registerLMSiumRoutes = require('./routes/lmsium.routes')

function createApp() {
  const app = express()
  app.use(cors())
  app.use(express.json())

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false'
      ? false
      : { rejectUnauthorized: false },
  })

  const httpServer = http.createServer(app)

  const io = new Server(httpServer, {
    cors: {
      origin: process.env.SOCKET_CORS_ORIGIN || '*',
      credentials: true,
    },
  })

  const { onlineUsers } = configureSocket({ io, pool })

  const tmdb = createTmdbService({ pool })

  const series = createSeriesService({
    pool,
    getEpisodesFromDb: tmdb.getEpisodesFromDb,
  })

  const notifications = createNotificationService({
    pool,
    io,
    onlineUsers,
  })

  const youtube = createYoutubeService()

  const common = {
    app,
    pool,
    authMiddleware,
    io,
    onlineUsers,
    ...tmdb,
    ...series,
    ...notifications,
    youtube,
  }

  registerAuthRoutes(common)
  registerImportRoutes(common)
  registerCatalogRoutes(common)
  registerEpisodesRoutes(common)
  registerStatusRoutes(common)
  registerFriendsRoutes(common)
  registerNotificationsRoutes(common)
  registerUsersRoutes(common)
  registerMatchRoutes(common)
  registerYousiumRoutes(common)
  registerLMSiumRoutes(common)

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

  const maintenanceJobs = createMaintenanceJobs({
    pool,
    upsertTmdbMovie: tmdb.upsertTmdbMovie,
    recalcStatusesForSeries: series.recalcStatusesForSeries,
  })

  const yousiumJobs = createYousiumBackgroundUpdater({ pool, youtube })
  const lmsiumJobs = createLMSiumEventCleanup({ pool })
  const jobs = { ...maintenanceJobs, ...yousiumJobs, ...lmsiumJobs }

  return { app, httpServer, pool, io, jobs }
}

module.exports = { createApp }