module.exports = function register({
  app,
  pool,
  authMiddleware,
  tmdbFetch,
  TMDB_BASE,
  IMAGE_BASE,
  upsertTmdbMovie,
  syncMovieRelations,
  getEpisodesFromDb,
}) {
  // ═════════════════════════ MAIN / SEARCH ═════════════════════════

  app.get("/api/kinopoisk/main", authMiddleware, async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const category = req.query.category || "MARVEL";
    const typeFilter = req.query.type || "ALL";
    const userId = req.user.id;

    try {
      if (category === "MARVEL") {
        const limit = parseInt(req.query.limit) || 20;
        const offset = (page - 1) * limit;
        let countQ =
          "SELECT COUNT(*) FROM main_movies mm JOIN movies m ON m.id = mm.movie_id";
        let dataQ = `
        SELECT m.tmdb_id AS "kinopoiskId", m.tmdb_id AS "tmdbId", m.type,
          m.name_ru AS "nameRu", m.name_original AS "nameOriginal",
          m.year, m.poster_url AS "posterUrl", m.poster_url_preview AS "posterUrlPreview",
          m.backdrop_url_preview AS "backdropUrlPreview",
          m.rating_imdb AS "ratingKinopoisk", m.rating_imdb AS "ratingImdb",
          m.description, m.film_length AS "filmLength", m.slogan,
          COALESCE(um.status, 'not_watched') AS status
        FROM main_movies mm JOIN movies m ON m.id = mm.movie_id
        LEFT JOIN user_movies um
          ON um.movie_id = m.tmdb_id AND um.movie_type = m.type AND um.user_id = $3`;
        const params = [limit, offset, userId];
        const countParams = [];
        if (typeFilter !== "ALL") {
          dataQ += " WHERE m.type = $4";
          countQ += " WHERE m.type = $1";
          params.push(typeFilter);
          countParams.push(typeFilter);
        }
        dataQ += " ORDER BY mm.position ASC LIMIT $1 OFFSET $2";
        const cr = await pool.query(countQ, countParams);
        const total = parseInt(cr.rows[0].count);
        const result = await pool.query(dataQ, params);
        return res.json({
          items: result.rows,
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasMore: offset + result.rows.length < total,
        });
      }

      let endpoint;
      switch (category) {
        case "TOP_POPULAR_ALL":
          endpoint = "/trending/all/week";
          break;
        case "TOP_POPULAR_MOVIES":
          endpoint = "/movie/popular";
          break;
        case "POPULAR_SERIES":
          endpoint = "/tv/popular";
          break;
        case "TOP_250_TV_SHOWS":
          endpoint = "/tv/top_rated";
          break;
        case "TOP_250_MOVIES":
          endpoint = "/movie/top_rated";
          break;
        default:
          endpoint = "/movie/popular";
      }

      const data = await tmdbFetch(
        `${TMDB_BASE}${endpoint}?page=${page}&language=ru-RU`,
      );
      let items = data.results || [];
      if (typeFilter !== "ALL") {
        items = items.filter((i) => {
          const t = i.media_type === "tv" ? "TV_SERIES" : "FILM";
          return t === typeFilter;
        });
      }

      const refs = items.map((i) => ({
        id: i.id,
        type: i.media_type === "tv" ? "TV_SERIES" : "FILM",
      }));
      const statusMap = {};
      if (refs.length > 0) {
        const ids = refs.map((r) => r.id);
        const sr = await pool.query(
          `SELECT movie_id, movie_type, status FROM user_movies
         WHERE user_id = $1 AND movie_id = ANY($2)`,
          [userId, ids],
        );
        sr.rows.forEach((r) => {
          statusMap[`${r.movie_id}:${r.movie_type}`] = r.status;
        });
      }

      const responseItems = items.map((item) => {
        const isTV = item.media_type === "tv" || !!item.first_air_date;
        const type = isTV ? "TV_SERIES" : "FILM";
        return {
          kinopoiskId: item.id,
          tmdbId: item.id,
          nameRu: item.title || item.name || "—",
          nameOriginal: item.original_title || item.original_name || "—",
          year:
            parseInt(
              (item.release_date || item.first_air_date || "").slice(0, 4),
            ) || 0,
          type,
          posterUrl: item.poster_path
            ? `${IMAGE_BASE}w500${item.poster_path}`
            : null,
          posterUrlPreview: item.poster_path
            ? `${IMAGE_BASE}w200${item.poster_path}`
            : null,
          backdropUrlPreview: item.backdrop_path
            ? `${IMAGE_BASE}w780${item.backdrop_path}`
            : null,
          ratingKinopoisk: item.vote_average || 0,
          ratingImdb: item.vote_average || 0,
          description: item.overview || "—",
          status: statusMap[`${item.id}:${type}`] || "not_watched",
        };
      });

      res.json({
        items: responseItems,
        page,
        totalPages: data.total_pages || 1,
        hasMore: page < (data.total_pages || 1),
        total: data.total_results || 0,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка загрузки" });
    }
  });

  // ═════════════════════════ FUZZY SEARCH ═════════════════════════

  // Единая нормализация для русского/латинского написания, регистра,
  // "ё/е", пунктуации и лишних пробелов.
  function normalizeMovieSearch(value) {
    return String(value || "")
      .normalize("NFKC")
      .toLocaleLowerCase("ru-RU")
      .replace(/ё/g, "е")
      .replace(/[ъь]/g, "")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Levenshtein с ограничением: если расстояние уже больше limit,
  // дальнейшие вычисления для этой пары не нужны.
  function levenshteinDistance(a, b, limit = Infinity) {
    if (a === b) return 0;
    if (!a) return b.length;
    if (!b) return a.length;
    if (Math.abs(a.length - b.length) > limit) return limit + 1;

    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    let current = new Array(b.length + 1);

    for (let i = 1; i <= a.length; i++) {
      current[0] = i;
      let rowMin = current[0];
      const from = Math.max(1, i - limit);
      const to = Math.min(b.length, i + limit);

      for (let j = 1; j < from; j++) current[j] = limit + 1;
      for (let j = from; j <= to; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        current[j] = Math.min(
          previous[j] + 1,
          current[j - 1] + 1,
          previous[j - 1] + cost,
        );
        if (current[j] < rowMin) rowMin = current[j];
      }
      for (let j = to + 1; j <= b.length; j++) current[j] = limit + 1;
      if (rowMin > limit) return limit + 1;
      [previous, current] = [current, previous];
    }
    return previous[b.length];
  }

  function movieTitleMatchScore(query, titles) {
    const q = normalizeMovieSearch(query);
    if (!q) return null;

    const queryLength = [...q].length;
    const maxDistance = queryLength >= 8 ? 2 : queryLength >= 5 ? 1 : 0;
    let best = null;

    for (const rawTitle of titles.filter(Boolean)) {
      const title = normalizeMovieSearch(rawTitle);
      if (!title) continue;

      let score;
      if (title === q) score = 0;
      else if (title.startsWith(q)) score = 10;
      else if (title.includes(q)) score = 20;
      else {
        const candidates = [title];
        if (!q.includes(" ")) candidates.push(...title.split(" "));
        const distance = Math.min(
          ...candidates.map((candidate) =>
            levenshteinDistance(q, candidate, maxDistance),
          ),
        );
        if (distance > maxDistance) continue;
        score = 30 + distance;
      }

      if (best === null || score < best) best = score;
    }
    return best;
  }

  function buildMovieSearchVariants(value) {
    const normalized = normalizeMovieSearch(value);
    if (!normalized) return [];
    const variants = new Set([normalized]);

    const chars = [...normalized];
    const vowels = new Set(["е", "ю", "я"]);
    const consonants = /[бвгджзйклмнпрстфхцчшщ]/;
    for (let i = 1; i < chars.length; i++) {
      if (vowels.has(chars[i]) && consonants.test(chars[i - 1])) {
        variants.add([...chars.slice(0, i), "ъ", ...chars.slice(i)].join(""));
      }
    }
    return [...variants].slice(0, 4);
  }

  function mapLocalMovieToSearchItem(row) {
    return {
      id: Number(row.tmdb_id),
      media_type: row.type === "TV_SERIES" ? "tv" : "movie",
      title: row.type === "FILM" ? row.name_ru : undefined,
      name: row.type === "TV_SERIES" ? row.name_ru : undefined,
      original_title: row.type === "FILM" ? row.name_original : undefined,
      original_name: row.type === "TV_SERIES" ? row.name_original : undefined,
      release_date:
        row.type === "FILM" && row.year ? `${row.year}-01-01` : undefined,
      first_air_date:
        row.type === "TV_SERIES" && row.year ? `${row.year}-01-01` : undefined,
      poster_path: null,
      poster_url_preview: row.poster_url_preview,
      backdrop_url_preview: row.backdrop_url_preview,
      _fromLocalIndex: true,
    };
  }

  app.get("/api/kinopoisk/search", authMiddleware, async (req, res) => {
    const keyword = String(req.query.keyword || "").trim();
    const normalizedKeyword = normalizeMovieSearch(keyword);
    if (!normalizedKeyword)
      return res.status(400).json({ error: "Нет ключевого слова" });
    if ([...normalizedKeyword].length < 2) {
      return res.json({ films: [], searchMode: "exact-only" });
    }

    try {
      const localPromise = pool.query(`
      SELECT tmdb_id, type, name_ru, name_original, year,
             poster_url_preview, backdrop_url_preview
      FROM movies
      WHERE name_ru IS NOT NULL OR name_original IS NOT NULL
    `);

      const variants = buildMovieSearchVariants(keyword);
      const tmdbPromise = Promise.allSettled(
        variants.map((variant) =>
          tmdbFetch(
            `${TMDB_BASE}/search/multi?query=${encodeURIComponent(variant)}&language=ru-RU&include_adult=false`,
          ),
        ),
      );

      const [localResult, tmdbSettled] = await Promise.all([
        localPromise,
        tmdbPromise,
      ]);
      const candidates = new Map();

      for (const row of localResult.rows) {
        const item = mapLocalMovieToSearchItem(row);
        candidates.set(`${item.media_type}:${item.id}`, item);
      }

      let tmdbSucceeded = false;
      for (const result of tmdbSettled) {
        if (result.status !== "fulfilled") continue;
        tmdbSucceeded = true;
        for (const item of result.value.results || []) {
          if (item.media_type !== "movie" && item.media_type !== "tv") continue;
          const key = `${item.media_type}:${item.id}`;
          const existing = candidates.get(key);
          candidates.set(key, {
            ...existing,
            ...item,
            poster_path: item.poster_path || existing?.poster_path || null,
            poster_url_preview: existing?.poster_url_preview || null,
            backdrop_url_preview: existing?.backdrop_url_preview || null,
          });
        }
      }

      if (!tmdbSucceeded && localResult.rows.length === 0) {
        const failed = tmdbSettled.find(
          (result) => result.status === "rejected",
        );
        throw failed?.reason || new Error("Search providers unavailable");
      }

      const ranked = [...candidates.values()]
        .map((item, index) => {
          const titles = [
            item.title,
            item.name,
            item.original_title,
            item.original_name,
          ];
          const score = movieTitleMatchScore(keyword, titles);
          return { item, score, index };
        })
        .filter((result) => result.score !== null)
        .sort((a, b) => a.score - b.score || a.index - b.index)
        .slice(0, 60);

      const results = ranked.map((result) => result.item);
      const ids = results.map((item) => item.id);
      const statusMap = {};

      if (ids.length > 0) {
        const statusResult = await pool.query(
          `SELECT movie_id, movie_type, status FROM user_movies
         WHERE user_id = $1 AND movie_id = ANY($2)`,
          [req.user.id, ids],
        );
        statusResult.rows.forEach((row) => {
          statusMap[`${row.movie_id}:${row.movie_type}`] = row.status;
        });
      }

      const films = results.map((item) => {
        const isTV = item.media_type === "tv";
        const type = isTV ? "TV_SERIES" : "FILM";
        const releaseDate = item.release_date || item.first_air_date || "";
        return {
          kinopoiskId: item.id,
          tmdbId: item.id,
          nameRu: item.title || item.name || "—",
          nameOriginal: item.original_title || item.original_name || "—",
          year: parseInt(releaseDate.slice(0, 4)) || 0,
          type,
          posterUrlPreview: item.poster_path
            ? `${IMAGE_BASE}w200${item.poster_path}`
            : item.poster_url_preview || null,
          backdropUrlPreview: item.backdrop_path
            ? `${IMAGE_BASE}w780${item.backdrop_path}`
            : item.backdrop_url_preview || null,
          status: statusMap[`${item.id}:${type}`] || "not_watched",
        };
      });

      res.json({ films, fuzzy: true });
    } catch (err) {
      console.error("Kinopoisk fuzzy search error:", err);
      res.status(500).json({ error: "Ошибка поиска" });
    }
  });

  // ═════════════════════════ DETAIL (по типу) ═════════════════════════

  async function handleDetail(req, res, dbType) {
    const tmdbId = parseInt(req.params.id);
    if (!tmdbId) return res.status(400).json({ error: "Неверный ID" });

    try {
      try {
        await upsertTmdbMovie(tmdbId, dbType);
      } catch (err) {
        console.error(`upsert ${dbType}/${tmdbId}:`, err.message);
      }

      const mr = await pool.query(
        "SELECT * FROM movies WHERE tmdb_id = $1 AND type = $2",
        [tmdbId, dbType],
      );
      if (mr.rows.length === 0)
        return res.status(404).json({ error: "Не найдено" });
      const movie = mr.rows[0];

      const genres = await pool.query(
        "SELECT genre FROM movie_genres WHERE movie_id = $1 AND movie_type = $2",
        [tmdbId, dbType],
      );
      const countries = await pool.query(
        "SELECT country FROM movie_countries WHERE movie_id = $1 AND movie_type = $2",
        [tmdbId, dbType],
      );

      res.json({
        kinopoiskId: movie.tmdb_id,
        tmdbId: movie.tmdb_id,
        nameRu: movie.name_ru,
        nameOriginal: movie.name_original,
        year: movie.year,
        type: movie.type,
        posterUrl: movie.poster_url,
        posterUrlPreview: movie.poster_url_preview,
        backdropUrlPreview: movie.backdrop_url_preview,
        ratingKinopoisk: movie.rating_imdb,
        ratingImdb: movie.rating_imdb,
        description: movie.description,
        filmLength: movie.film_length,
        slogan: movie.slogan,
        genres: genres.rows,
        countries: countries.rows,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка загрузки" });
    }
  }

  app.get("/api/kinopoisk/movie/:id", authMiddleware, (req, res) =>
    handleDetail(req, res, "FILM"),
  );
  app.get("/api/kinopoisk/tv/:id", authMiddleware, (req, res) =>
    handleDetail(req, res, "TV_SERIES"),
  );

  // ═════════════════════════ RELATIONS / SIMILARS ═════════════════════════

  async function ensureRelationsSynced(tmdbId, dbType) {
    const ex = await pool.query(
      "SELECT 1 FROM movie_relations WHERE movie_id = $1 AND movie_type = $2 LIMIT 1",
      [tmdbId, dbType],
    );
    if (ex.rows.length === 0) {
      await syncMovieRelations(tmdbId, dbType);
    }
  }

  async function handleRelations(req, res, dbType) {
    const tmdbId = parseInt(req.params.id);
    try {
      await ensureRelationsSynced(tmdbId, dbType);
      const r = await pool.query(
        `
      SELECT related_movie_id AS "kinopoiskId",
             related_movie_type AS "type",
             relation_type AS "relationType",
             name_ru AS "nameRu",
             name_original AS "nameOriginal",
             year, poster_url AS "posterUrl", poster_url_preview AS "posterUrlPreview"
      FROM movie_relations
      WHERE movie_id = $1 AND movie_type = $2
        AND relation_type IN ('SEQUEL', 'PREQUEL', 'REMAKE')
    `,
        [tmdbId, dbType],
      );
      res.json({ items: r.rows });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка загрузки связанных" });
    }
  }

  async function handleSimilars(req, res, dbType) {
    const tmdbId = parseInt(req.params.id);
    try {
      await ensureRelationsSynced(tmdbId, dbType);
      const r = await pool.query(
        `
      SELECT related_movie_id AS "kinopoiskId",
             related_movie_type AS "type",
             relation_type AS "relationType",
             name_ru AS "nameRu",
             name_original AS "nameOriginal",
             year, poster_url AS "posterUrl", poster_url_preview AS "posterUrlPreview"
      FROM movie_relations
      WHERE movie_id = $1 AND movie_type = $2
        AND relation_type IN ('SIMILAR', 'RECOMMENDATION')
    `,
        [tmdbId, dbType],
      );
      res.json({ items: r.rows });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка загрузки похожих" });
    }
  }

  app.get("/api/kinopoisk/movie/:id/relations", authMiddleware, (req, res) =>
    handleRelations(req, res, "FILM"),
  );
  app.get("/api/kinopoisk/tv/:id/relations", authMiddleware, (req, res) =>
    handleRelations(req, res, "TV_SERIES"),
  );
  app.get("/api/kinopoisk/movie/:id/similars", authMiddleware, (req, res) =>
    handleSimilars(req, res, "FILM"),
  );
  app.get("/api/kinopoisk/tv/:id/similars", authMiddleware, (req, res) =>
    handleSimilars(req, res, "TV_SERIES"),
  );

  // ═════════════════════════ SEASONS / WATCHED (только TV) ═════════════════════════

  app.get("/api/kinopoisk/tv/:id/seasons", authMiddleware, async (req, res) => {
    const tmdbId = parseInt(req.params.id);
    try {
      const episodes = await getEpisodesFromDb(tmdbId, "TV_SERIES");
      res.json({ episodes });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Ошибка загрузки сезонов" });
    }
  });

  app.get(
    "/api/kinopoisk/tv/:id/watched-episodes",
    authMiddleware,
    async (req, res) => {
      const tmdbId = parseInt(req.params.id);
      try {
        const r = await pool.query(
          `SELECT season_number, episode_number FROM user_episodes
       WHERE user_id = $1 AND movie_id = $2 AND movie_type = 'TV_SERIES'`,
          [req.user.id, tmdbId],
        );
        res.json({ episodes: r.rows });
      } catch {
        res.status(500).json({ error: "Ошибка" });
      }
    },
  );
};
