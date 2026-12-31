import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { getMovieName, getMoviePath } from "../../../utils/ElysiumMovieName";
import { MovieGridSkeleton } from "../components/ElysiumSkeleton";
import { showError } from "../../../utils/ElysiumToast";
import { useScrollRestore, scrollToTop } from "../../../utils/ElysiumScroll";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";
const PAGE_SIZE = 21;

const CATEGORIES = [
  { value: "TOP_POPULAR_ALL", label: "Популярное (все)" },
  { value: "MARVEL", label: "Киновселенная MARVEL" },
  { value: "TOP_POPULAR_MOVIES", label: "Популярные фильмы" },
  { value: "POPULAR_SERIES", label: "Популярные сериалы" },
  { value: "TOP_250_TV_SHOWS", label: "Топ 250 сериалов" },
  { value: "TOP_250_MOVIES", label: "Топ 250 фильмов" },
];

const SESSION_KEY = "main-session-active";
const SCROLL_KEY = "main-scroll-y";
const isSessionRestore = () => sessionStorage.getItem(SESSION_KEY) === "true";

function readSavedMovies() {
  if (!isSessionRestore()) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem("main-movies") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function ElysiumMain() {
  const { token } = useAuth();
  const location = useLocation();

  useEffect(() => {
    sessionStorage.setItem(SESSION_KEY, "true");
  }, []);

  const [query, setQuery] = useState(() =>
    isSessionRestore() ? localStorage.getItem("main-query") || "" : "",
  );
  const [movies, setMovies] = useState(readSavedMovies);
  const [category, setCategory] = useState(() => {
    const saved = localStorage.getItem("main-category");
    return CATEGORIES.some((c) => c.value === saved)
      ? saved
      : "TOP_POPULAR_ALL";
  });
  const [loading, setLoading] = useState(() => readSavedMovies().length === 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [isSearching, setIsSearching] = useState(
    () =>
      isSessionRestore() &&
      localStorage.getItem("main-is-searching") === "true",
  );
  const [page, setPage] = useState(() =>
    isSessionRestore() ? Number(localStorage.getItem("main-page")) || 1 : 1,
  );
  const [hasMore, setHasMore] = useState(
    () =>
      isSessionRestore() && localStorage.getItem("main-has-more") === "true",
  );
  const [totalPages, setTotalPages] = useState(() =>
    isSessionRestore()
      ? Number(localStorage.getItem("main-total-pages")) || 1
      : 1,
  );

  const restoredFromStorage = useRef(movies.length > 0);
  const searchRequestRef = useRef(0);
  const restoredSearchFromStorage = useRef(
    movies.length > 0 && isSearching && query.trim() !== "",
  );

  const moviesRef = useRef(movies);
  useEffect(() => {
    moviesRef.current = movies;
  }, [movies]);

  useScrollRestore(SCROLL_KEY, !loading);

  const refreshStatuses = useCallback(async () => {
    const currentMovies = moviesRef.current;
    if (!token || currentMovies.length === 0) return;

    try {
      const refs = currentMovies.map((m) => ({
        tmdbId: m.tmdbId || m.kinopoiskId,
        type: m.type,
      }));
      const res = await fetch(`${API_URL_BACKEND}/movies/bulk-statuses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ refs }),
      });
      if (res.ok) {
        const data = await res.json();
        const statuses = data.statuses || {};

        setMovies((prev) => {
          let changed = false;
          const next = prev.map((m) => {
            const key = `${m.tmdbId || m.kinopoiskId}:${m.type}`;

            const newStatus = statuses[key] || "not_watched";

            if (newStatus !== m.status) {
              changed = true;
              return { ...m, status: newStatus };
            }
            return m;
          });
          return changed ? next : prev;
        });
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    refreshStatuses();
  }, [location.key, refreshStatuses]);

  const fetchPopular = useCallback(
    async (pageNum, append = false) => {
      if (!token) return;
      append ? setLoadingMore(true) : setLoading(true);
      setError("");
      try {
        const res = await fetch(
          `${API_URL_BACKEND}/kinopoisk/main?page=${pageNum}&limit=${PAGE_SIZE}&category=${category}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!res.ok) throw new Error("Ошибка");
        const data = await res.json();

        const items = data.items || [];

        append ? setMovies((p) => [...p, ...items]) : setMovies(items);
        setPage(data.page || pageNum);
        setHasMore(data.hasMore || false);
        setTotalPages(data.totalPages || 1);
      } catch (err) {
        setError("Не удалось загрузить");
        showError("Ошибка");
        console.error(err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, category],
  );

  useEffect(() => {
    if (!token || isSearching) return;
    if (restoredFromStorage.current) {
      restoredFromStorage.current = false;
      setLoading(false);
      return;
    }
    setMovies([]);
    setPage(1);
    setHasMore(false);
    setTotalPages(1);
    scrollToTop();
    sessionStorage.removeItem(SCROLL_KEY);
    fetchPopular(1, false);
  }, [token, category, fetchPopular, isSearching]);

  useEffect(() => {
    localStorage.setItem("main-category", category);
  }, [category]);
  useEffect(() => {
    localStorage.setItem("main-query", query);
  }, [query]);
  useEffect(() => {
    localStorage.setItem("main-is-searching", String(isSearching));
  }, [isSearching]);
  useEffect(() => {
    localStorage.setItem("main-movies", JSON.stringify(movies));
  }, [movies]);
  useEffect(() => {
    localStorage.setItem("main-page", String(page));
  }, [page]);
  useEffect(() => {
    localStorage.setItem("main-has-more", String(hasMore));
  }, [hasMore]);
  useEffect(() => {
    localStorage.setItem("main-total-pages", String(totalPages));
  }, [totalPages]);

  const searchMovies = useCallback(
    async (keyword) => {
      if (!token) return;

      const requestId = ++searchRequestRef.current;
      const searchTerm = keyword.trim();
      if (!searchTerm) return;

      scrollToTop();
      sessionStorage.removeItem(SCROLL_KEY);
      setLoading(true);
      setError("");

      try {
        const res = await fetch(
          `${API_URL_BACKEND}/kinopoisk/search?keyword=${encodeURIComponent(searchTerm)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        if (!res.ok) {
          throw new Error(`Search request failed: ${res.status}`);
        }

        const data = await res.json();

        // Не позволяем более старому запросу перезаписать новые результаты.
        if (requestId !== searchRequestRef.current) return;

        setMovies(Array.isArray(data.films) ? data.films : []);
        setHasMore(false);
        setPage(1);
        setTotalPages(1);
      } catch (err) {
        if (requestId !== searchRequestRef.current) return;

        console.error("Search error:", err);
        setError("Не удалось выполнить поиск");
        showError("Ошибка поиска");
      } finally {
        if (requestId === searchRequestRef.current) {
          setLoading(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    if (!isSearching) return;
    if (!query.trim()) {
      setIsSearching(false);
      fetchPopular(1, false);
      return;
    }
    if (restoredSearchFromStorage.current) {
      restoredSearchFromStorage.current = false;
      return;
    }
    const d = setTimeout(() => searchMovies(query), 500);
    return () => clearTimeout(d);
  }, [query, isSearching, searchMovies, fetchPopular]);

  const handleSearchChange = (e) => {
    // Сразу делаем предыдущий запрос устаревшим, не дожидаясь debounce.
    searchRequestRef.current += 1;
    setQuery(e.target.value);
    setIsSearching(true);
  };

  const handleClearSearch = () => {
    searchRequestRef.current += 1;
    setQuery("");
    setIsSearching(false);
    localStorage.removeItem("main-query");
    localStorage.removeItem("main-is-searching");
    sessionStorage.removeItem(SCROLL_KEY);
    scrollToTop();
    fetchPopular(1, false);
  };

  const handleLoadMore = () => {
    if (!loadingMore && hasMore) fetchPopular(page + 1, true);
  };

  const categoryName =
    CATEGORIES.find((c) => c.value === category)?.label || "Популярное (все)";

  return (
    <div className="elysium-main">
      <span className="text-elysium-title">
        {isSearching ? "Результаты поиска" : categoryName}
      </span>

      <div className="elysium-main-searchbox">
        <input
          type="text"
          className="elysium-main-search-inp"
          placeholder="Введите название..."
          value={query}
          onChange={handleSearchChange}
        />
        {query && (
          <button
            type="button"
            className="elysium-main-search-clear"
            onClick={handleClearSearch}
          >
            ✕
          </button>
        )}
      </div>

      {!isSearching && (
        <div className="elysium-main-categorys">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="elysium-main-category-select"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading && <MovieGridSkeleton count={20} />}
      {error && <p className="elysium-main-error">{error}</p>}

      {!loading && !error && movies.length > 0 && (
        <>
          <div className="elysium-main-content">
            {movies.map((movie) => {
              const path = getMoviePath(movie);
              if (!path) return null;
              return (
                <Link
                  key={`${movie.kinopoiskId}:${movie.type}`}
                  to={path}
                  className={`elysium-main-moviecard status-${movie.status || "not_watched"}`}
                >
                  <img
                    src={
                      movie.posterUrlPreview ||
                      "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png"
                    }
                    alt={getMovieName(movie)}
                    className="elysium-main-movieposter"
                    loading="lazy"
                    onError={(e) => {
                      e.target.src =
                        "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png";
                    }}
                  />
                  <div className="elysium-main-movieinfo">
                    <span className="text-elysium-name-vert">
                      {getMovieName(movie)}
                    </span>
                    <span className="text-elysium-year-vert">
                      {movie.year && movie.year !== 0 ? movie.year : "—"}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {!loading && !error && movies.length > 0 && (
            <>
              {!isSearching && hasMore && (
                <div className="elysium-main-pagin">
                  <span className="text-elysium-pagin-info">
                    Страница {page} из {totalPages}
                  </span>
                  <button
                    type="button"
                    className="elysium-main-pagin-btn"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                  >
                    {loadingMore ? "Загрузка..." : "Показать ещё"}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {!loading &&
        !error &&
        movies.length === 0 &&
        isSearching &&
        query.trim() && <p className="elysium-main-state">Ничего не найдено</p>}
      {!loading && !error && movies.length === 0 && !isSearching && (
        <p className="elysium-main-state">В этой категории ничего нет</p>
      )}
    </div>
  );
}
