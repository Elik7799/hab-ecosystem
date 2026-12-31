const TMDB_TOKEN = process.env.TMDB_ACCESS_TOKEN;
const TMDB_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/";

module.exports = function createTmdbService({ pool }) {
  // ═════════════════════════ TMDB HELPERS ═════════════════════════

  async function tmdbFetch(url, retries = 2) {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${TMDB_TOKEN}`,
      },
    });

    if (res.status === 429 && retries > 0) {
      const ra = parseInt(res.headers.get("retry-after") || "10");
      await new Promise((r) => setTimeout(r, ra * 1000));
      return tmdbFetch(url, retries - 1);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");

      let body = {};
      try {
        body = JSON.parse(text);
      } catch {}

      const error = new Error(`TMDB HTTP ${res.status}: ${text.slice(0, 200)}`);

      error.status = res.status;
      error.tmdbCode = body.status_code;

      throw error;
    }

    return res.json();
  }

  function pathTypeToDb(pt) {
    return pt === "tv" ? "TV_SERIES" : "FILM";
  }

  // ═════════════════════════ UPSERT ═════════════════════════

  async function upsertTmdbMovie(tmdbId, type) {
    if (!["FILM", "TV_SERIES"].includes(type)) {
      throw new Error(`Invalid movie type: ${type}`);
    }
    const isTV = type === "TV_SERIES";
    const endpoint = isTV ? "tv" : "movie";

    let data;

    try {
      data = await tmdbFetch(
        `${TMDB_BASE}/${endpoint}/${tmdbId}?language=ru-RU&append_to_response=external_ids`,
      );
    } catch (err) {
      // TMDB: объект не найден.
      // Сохраняем дату проверки, но не трогаем старые данные.
      if (err.status === 404 && err.tmdbCode === 34) {
        await pool.query(
          `
      UPDATE movies
      SET last_checked_at = NOW()
      WHERE tmdb_id = $1 AND type = $2
    `,
          [tmdbId, type],
        );

        console.log(
          `TMDB: ${type}/${tmdbId} не найден — дата проверки обновлена, старые данные сохранены`,
        );

        return {
          tmdbId,
          type,
          isTV,
          notFound: true,
        };
      }

      throw err;
    }

    const nameRu = data.title || data.name || "—";
    const nameOriginal = data.original_title || data.original_name || "—";
    const year =
      parseInt((data.release_date || data.first_air_date || "").slice(0, 4)) ||
      0;
    const posterUrl = data.poster_path
      ? `${IMAGE_BASE}w500${data.poster_path}`
      : null;
    const posterPreview = data.poster_path
      ? `${IMAGE_BASE}w200${data.poster_path}`
      : null;
    const backdropUrlPreview = data.backdrop_path
      ? `${IMAGE_BASE}w780${data.backdrop_path}`
      : null;
    const rating = data.vote_average || 0;
    const description = data.overview || "—";
    const filmLength = isTV
      ? data.episode_run_time?.[0] || 0
      : data.runtime || 0;
    const slogan = data.tagline || "—";
    const imdbId = data.external_ids?.imdb_id || null;

    await pool.query(
      `
    INSERT INTO movies
      (
        tmdb_id,
        type,
        name_ru,
        name_original,
        year,
        poster_url,
        poster_url_preview,
        backdrop_url_preview,
        rating_imdb,
        description,
        film_length,
        slogan,
        imdb_id,
        last_checked_at
      )
    VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13, NOW()
    )
    ON CONFLICT (tmdb_id, type) DO UPDATE SET
      name_ru = EXCLUDED.name_ru,
      name_original = EXCLUDED.name_original,
      year = EXCLUDED.year,
      poster_url = EXCLUDED.poster_url,
      poster_url_preview = EXCLUDED.poster_url_preview,
      backdrop_url_preview = EXCLUDED.backdrop_url_preview,
      rating_imdb = EXCLUDED.rating_imdb,
      description = EXCLUDED.description,
      film_length = EXCLUDED.film_length,
      slogan = EXCLUDED.slogan,
      imdb_id = COALESCE(EXCLUDED.imdb_id, movies.imdb_id),
      last_checked_at = NOW()
  `,
      [
        tmdbId,
        type,
        nameRu,
        nameOriginal,
        year,
        posterUrl,
        posterPreview,
        backdropUrlPreview,
        rating,
        description,
        filmLength,
        slogan,
        imdbId,
      ],
    );

    // Жанры
    await pool.query(
      "DELETE FROM movie_genres WHERE movie_id = $1 AND movie_type = $2",
      [tmdbId, type],
    );
    for (const g of data.genres || []) {
      await pool.query(
        `INSERT INTO movie_genres (movie_id, movie_type, genre) VALUES ($1, $2, $3)
       ON CONFLICT (movie_id, movie_type, genre) DO NOTHING`,
        [tmdbId, type, g.name],
      );
    }

    // Страны
    await pool.query(
      "DELETE FROM movie_countries WHERE movie_id = $1 AND movie_type = $2",
      [tmdbId, type],
    );
    for (const c of data.production_countries || []) {
      await pool.query(
        `INSERT INTO movie_countries (movie_id, movie_type, country) VALUES ($1, $2, $3)
       ON CONFLICT (movie_id, movie_type, country) DO NOTHING`,
        [tmdbId, type, c.name],
      );
    }

    if (isTV && data.seasons) {
      await syncTmdbSeasons(tmdbId, data.seasons);
    }

    await syncMovieRelations(tmdbId, type);

    return { tmdbId, type, isTV };
  }

  async function syncTmdbSeasons(tmdbId, seasons) {
    const valid = (seasons || []).filter((s) => s.season_number > 0);
    for (const season of valid) {
      try {
        const sd = await tmdbFetch(
          `${TMDB_BASE}/tv/${tmdbId}/season/${season.season_number}?language=ru-RU`,
        );
        for (const ep of sd.episodes || []) {
          if (ep.episode_number == null) continue;
          await pool.query(
            `
          INSERT INTO tmdb_episodes
            (movie_id, movie_type, season_number, episode_number, name_ru, air_date, overview, tmdb_episode_id)
          VALUES ($1, 'TV_SERIES', $2, $3, $4, $5, $6, $7)
          ON CONFLICT (movie_id, movie_type, season_number, episode_number) DO UPDATE SET
            name_ru = EXCLUDED.name_ru,
            air_date = EXCLUDED.air_date,
            overview = EXCLUDED.overview`,
            [
              tmdbId,
              ep.season_number,
              ep.episode_number,
              ep.name || null,
              ep.air_date || null,
              ep.overview || null,
              ep.id,
            ],
          );
        }
      } catch (err) {
        console.error(
          `Season ${season.season_number} for ${tmdbId}:`,
          err.message,
        );
      }
    }
  }

  async function getEpisodesFromDb(tmdbId, type) {
    if (type !== "TV_SERIES") return [];

    const m = await pool.query(
      "SELECT last_checked_at FROM movies WHERE tmdb_id = $1 AND type = $2",
      [tmdbId, type],
    );
    if (m.rows.length === 0) return [];

    const lastSync = m.rows[0].last_checked_at;
    const needsRefresh =
      !lastSync ||
      Date.now() - new Date(lastSync).getTime() > 7 * 24 * 60 * 60 * 1000;

    const existing = await pool.query(
      `SELECT season_number, episode_number, name_ru, air_date as release_date
     FROM tmdb_episodes WHERE movie_id = $1 AND movie_type = $2
     ORDER BY season_number, episode_number`,
      [tmdbId, type],
    );

    if (existing.rows.length === 0 || needsRefresh) {
      try {
        const syncResult = await upsertTmdbMovie(tmdbId, type);

        if (syncResult?.notFound) {
          return existing.rows;
        }

        const fresh = await pool.query(
          `SELECT season_number, episode_number, name_ru, air_date as release_date
         FROM tmdb_episodes WHERE movie_id = $1 AND movie_type = $2
         ORDER BY season_number, episode_number`,
          [tmdbId, type],
        );
        return fresh.rows;
      } catch (err) {
        console.error(`Refresh ${tmdbId}:`, err.message);
        return existing.rows;
      }
    }
    return existing.rows;
  }

  // ═════════════════════════ RELATIONS ═════════════════════════

  async function syncMovieRelations(tmdbId, type) {
    try {
      const ex = await pool.query(
        `SELECT 1 FROM movie_relations 
       WHERE movie_id = $1 AND movie_type = $2 
       AND created_at > NOW() - INTERVAL '7 days' LIMIT 1`,
        [tmdbId, type],
      );
      if (ex.rows.length > 0) return;
    } catch (e) {}
    const isTV = type === "TV_SERIES";
    const endpoint = isTV ? "tv" : "movie";
    const relatedType = isTV ? "TV_SERIES" : "FILM";

    try {
      const recData = await tmdbFetch(
        `${TMDB_BASE}/${endpoint}/${tmdbId}/recommendations?language=ru-RU&page=1`,
      );
      const simData = await tmdbFetch(
        `${TMDB_BASE}/${endpoint}/${tmdbId}/similar?language=ru-RU&page=1`,
      );

      let collectionParts = [];
      if (!isTV) {
        const details = await tmdbFetch(
          `${TMDB_BASE}/movie/${tmdbId}?language=ru-RU`,
        );
        if (details.belongs_to_collection) {
          const cd = await tmdbFetch(
            `${TMDB_BASE}/collection/${details.belongs_to_collection.id}?language=ru-RU`,
          );
          collectionParts = cd.parts || [];
        }
      }

      const all = [
        ...(recData.results || []).map((i) => ({
          ...i,
          relationType: "RECOMMENDATION",
          rtype: relatedType,
        })),
        ...(simData.results || []).map((i) => ({
          ...i,
          relationType: "SIMILAR",
          rtype: relatedType,
        })),
        ...collectionParts
          .filter((p) => p.id !== tmdbId)
          .map((i) => ({ ...i, relationType: "SEQUEL", rtype: "FILM" })),
      ];

      await pool.query(
        "DELETE FROM movie_relations WHERE movie_id = $1 AND movie_type = $2",
        [tmdbId, type],
      );

      for (const item of all) {
        if (!item.id || item.id === tmdbId) continue;
        const nr = item.title || item.name || "—";
        const no = item.original_title || item.original_name || "—";
        const yr =
          parseInt(
            (item.release_date || item.first_air_date || "").slice(0, 4),
          ) || 0;
        const pu = item.poster_path
          ? `${IMAGE_BASE}w500${item.poster_path}`
          : null;
        const pp = item.poster_path
          ? `${IMAGE_BASE}w200${item.poster_path}`
          : null;
        await pool.query(
          `
        INSERT INTO movie_relations
          (movie_id, movie_type, related_movie_id, related_movie_type, relation_type,
           name_ru, name_original, year, poster_url, poster_url_preview)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT DO NOTHING`,
          [
            tmdbId,
            type,
            item.id,
            item.rtype,
            item.relationType,
            nr,
            no,
            yr,
            pu,
            pp,
          ],
        );
      }
    } catch (err) {
      console.error(`syncMovieRelations ${tmdbId}:`, err.message);
    }
  }

  return {
    tmdbFetch,
    pathTypeToDb,
    upsertTmdbMovie,
    syncTmdbSeasons,
    getEpisodesFromDb,
    syncMovieRelations,
    TMDB_BASE,
    IMAGE_BASE,
  };
};
