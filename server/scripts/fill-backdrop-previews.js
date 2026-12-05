
require('dotenv').config()

const { Pool } = require('pg')
const fs = require('fs')
const path = require('path')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
})

const TMDB_TOKEN = process.env.TMDB_ACCESS_TOKEN
const TMDB_BASE = 'https://api.themoviedb.org/3'
const IMAGE_BASE = 'https://image.tmdb.org/t/p/w780'

const ERROR_LOG = path.join(
  __dirname,
  'fetch-missing-backdrops-errors.log'
)

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

async function tmdbFetch(url, retries = 3) {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${TMDB_TOKEN}`,
    },
  })

  if ((response.status === 429 || response.status >= 500) && retries > 0) {
    const retryAfter = Number(response.headers.get('retry-after')) || 3
    await delay(retryAfter * 1000)
    return tmdbFetch(url, retries - 1)
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(
      `TMDB HTTP ${response.status}: ${body.slice(0, 300)}`
    )
  }

  return response.json()
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('Не задан DATABASE_URL')
  }

  if (!TMDB_TOKEN) {
    throw new Error('Не задан TMDB_ACCESS_TOKEN')
  }

  console.log('Ищем записи без backdrop_url_preview...')

  // Берём только записи, у которых ещё нет горизонтального изображения.
  const result = await pool.query(`
    SELECT id, tmdb_id, type
    FROM movies
    WHERE backdrop_url_preview IS NULL
       OR BTRIM(backdrop_url_preview) = ''
    ORDER BY id
  `)

  const movies = result.rows

  console.log(`Найдено записей без изображения: ${movies.length}`)

  if (movies.length === 0) {
    console.log('Все записи уже имеют backdrop_url_preview.')
    return
  }

  let updated = 0
  let noBackdrop = 0
  let errors = 0
  let skipped = 0

  const errorLines = []

  for (let i = 0; i < movies.length; i++) {
    const movie = movies[i]
    const { id, tmdb_id: tmdbId, type } = movie

    const progress = `[${i + 1}/${movies.length}]`

    try {
      if (!tmdbId || !Number.isInteger(Number(tmdbId))) {
        throw new Error(`Некорректный TMDB ID: ${tmdbId}`)
      }

      let endpoint

      if (type === 'TV_SERIES') {
        endpoint = 'tv'
      } else if (type === 'FILM') {
        endpoint = 'movie'
      } else {
        throw new Error(`Неизвестный тип записи: ${type}`)
      }

      const data = await tmdbFetch(
        `${TMDB_BASE}/${endpoint}/${tmdbId}?language=ru-RU`
      )

      if (!data.backdrop_path) {
        noBackdrop++
        console.log(`${progress} — ${type}/${tmdbId}: backdrop отсутствует`)
        continue
      }

      const backdropUrlPreview =
        `${IMAGE_BASE}${data.backdrop_path}`

      // Обновляем только поле backdrop_url_preview.
      // Если другая операция уже заполнила его, не перезаписываем.
      const update = await pool.query(`
        UPDATE movies
        SET backdrop_url_preview = $1
        WHERE id = $2
          AND (
            backdrop_url_preview IS NULL
            OR BTRIM(backdrop_url_preview) = ''
          )
        RETURNING id
      `, [backdropUrlPreview, id])

      if (update.rowCount > 0) {
        updated++
        console.log(`${progress} ✓ ${type}/${tmdbId}`)
      } else {
        skipped++
        console.log(`${progress} — ${type}/${tmdbId}: уже заполнено`)
      }

      // Небольшая пауза между запросами.
      await delay(200)

    } catch (err) {
      errors++

      const message =
        `${type}/${tmdbId} (DB id: ${id}): ${err.message}`

      errorLines.push(message)

      console.log(`${progress} ✕ ${message}`)
    }
  }

  // Подробные ошибки сохраняются отдельно от консоли.
  if (errorLines.length > 0) {
    fs.writeFileSync(
      ERROR_LOG,
      errorLines.join('\n') + '\n',
      'utf8'
    )
  } else if (fs.existsSync(ERROR_LOG)) {
    fs.unlinkSync(ERROR_LOG)
  }

  console.log('\n========== РЕЗУЛЬТАТ ==========')
  console.log(`Найдено без изображения: ${movies.length}`)
  console.log(`Успешно заполнено:       ${updated}`)
  console.log(`Без backdrop в TMDB:     ${noBackdrop}`)
  console.log(`Пропущено:               ${skipped}`)
  console.log(`Ошибок:                  ${errors}`)
  console.log('================================')

  if (errors > 0) {
    console.log(`Подробности ошибок: ${ERROR_LOG}`)
  }
}

main()
  .catch(err => {
    console.error('Критическая ошибка:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
