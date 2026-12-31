import { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  useParams,
  Link,
  useNavigate,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { getMovieName, getMovieYear } from "../../../utils/ElysiumMovieName";
import { MovieDetailSkeleton } from "../components/ElysiumSkeleton";
import { showError } from "../../../utils/ElysiumToast";
import { useScrollRestore } from "../../../utils/ElysiumScroll";
import { Check } from "lucide-react";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";

const useDragScroll = (ref) => {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;
    let hasMoved = false;

    const onMouseDown = (e) => {
      // Только левая кнопка мыши
      if (e.button !== 0) return;

      isDown = true;
      hasMoved = false;

      startX = e.pageX;
      scrollLeft = el.scrollLeft;
    };

    const onMouseMove = (e) => {
      if (!isDown) return;

      const walk = e.pageX - startX;

      // Считаем перетаскиванием только движение больше 5px
      if (Math.abs(walk) > 5) {
        hasMoved = true;
        el.classList.add("elysium-moviedetail-dragging");
        e.preventDefault();
      }

      if (hasMoved) {
        el.scrollLeft = scrollLeft - walk * 1.5;
      }
    };

    const onMouseUp = () => {
      if (!isDown) return;

      isDown = false;

      if (hasMoved) {
        // Предотвращаем переход по ссылке после перетаскивания
        const preventClick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          el.removeEventListener("click", preventClick, true);
        };

        el.addEventListener("click", preventClick, true);
      }

      el.classList.remove("elysium-moviedetail-dragging");
    };

    const onMouseLeave = () => {
      if (isDown) {
        isDown = false;
        el.classList.remove("elysium-moviedetail-dragging");
      }
    };

    el.addEventListener("mousedown", onMouseDown);
    el.addEventListener("mousemove", onMouseMove);
    el.addEventListener("mouseup", onMouseUp);
    el.addEventListener("mouseleave", onMouseLeave);

    return () => {
      el.removeEventListener("mousedown", onMouseDown);
      el.removeEventListener("mousemove", onMouseMove);
      el.removeEventListener("mouseup", onMouseUp);
      el.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [ref]);
};

const STATUSES = [
  { value: "not_watched", label: "Не смотрел" },
  { value: "want_to_watch", label: "Буду смотреть" },
  { value: "watched", label: "Посмотрел" },
];

const RELATED_TYPES = ["SEQUEL", "PREQUEL", "REMAKE"];

function stripHtml(html) {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent || div.innerText || "";
}

function sortByYear(items) {
  return [...items].sort((a, b) => (a.year || Infinity) - (b.year || Infinity));
}

export default function ElysiumMovieDetail({ dbType = "FILM" }) {
  const { id } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const isSeries = dbType === "TV_SERIES";
  const pathType = isSeries ? "tv" : "movie";

  const [movie, setMovie] = useState(null);
  const [relations, setRelations] = useState([]);
  const [similars, setSimilars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("not_watched");
  const [relatedStatuses, setRelatedStatuses] = useState({});

  const [episodes, setEpisodes] = useState([]);
  const [watchedEpisodes, setWatchedEpisodes] = useState({});
  const [expandedSeasons, setExpandedSeasons] = useState({});

  const relationsScrollRef = useRef(null);
  const similarsScrollRef = useRef(null);
  const location = useLocation();
  const navigationType = useNavigationType();
  const restoredScrollKeyRef = useRef(null);

  useDragScroll(relationsScrollRef);
  useDragScroll(similarsScrollRef);

  // Сохраняем горизонтальные позиции по ключу конкретной записи истории.
  // Это позволяет восстановить их только при возврате кнопкой браузера.
  const horizontalScrollStorageKey = `detail-horizontal-scroll-${location.key}`;

  useEffect(() => {
    const saveScroll = () => {
      try {
        sessionStorage.setItem(
          horizontalScrollStorageKey,
          JSON.stringify({
            relations: relationsScrollRef.current?.scrollLeft || 0,
            similars: similarsScrollRef.current?.scrollLeft || 0,
          }),
        );
      } catch (e) {
        console.warn("Не удалось сохранить горизонтальный скролл:", e);
      }
    };

    const relationsEl = relationsScrollRef.current;
    const similarsEl = similarsScrollRef.current;

    relationsEl?.addEventListener("scroll", saveScroll, { passive: true });
    similarsEl?.addEventListener("scroll", saveScroll, { passive: true });

    return () => {
      // Считываем значения до снятия обработчиков/ухода со страницы.
      saveScroll();
      relationsEl?.removeEventListener("scroll", saveScroll);
      similarsEl?.removeEventListener("scroll", saveScroll);
    };
  }, [horizontalScrollStorageKey, relations.length, similars.length]);

  // Восстановление только при POP-навигации (кнопка «Назад»/«Вперёд»).
  // После обычного обновления страницы старые значения не применяются.
  useLayoutEffect(() => {
    // При переходе PUSH на другую карточку сбрасываем guard.
    // MovieDetail не размонтируется между фильмами, поэтому старый ключ
    // иначе блокирует восстановление при возврате POP на исходный фильм.
    if (navigationType !== "POP") {
      restoredScrollKeyRef.current = null;
      return undefined;
    }

    if (loading) return undefined;
    if (restoredScrollKeyRef.current === location.key) return undefined;

    let frame1 = 0;
    let frame2 = 0;
    frame1 = requestAnimationFrame(() => {
      frame2 = requestAnimationFrame(() => {
        let saved = null;
        try {
          saved = JSON.parse(
            sessionStorage.getItem(horizontalScrollStorageKey) || "null",
          );
        } catch (e) {
          saved = null;
        }

        if (saved) {
          if (relationsScrollRef.current) {
            relationsScrollRef.current.scrollLeft =
              Number(saved.relations) || 0;
          }
          if (similarsScrollRef.current) {
            similarsScrollRef.current.scrollLeft = Number(saved.similars) || 0;
          }
        }
        restoredScrollKeyRef.current = location.key;
      });
    });

    return () => {
      cancelAnimationFrame(frame1);
      cancelAnimationFrame(frame2);
    };
  }, [
    loading,
    navigationType,
    location.key,
    horizontalScrollStorageKey,
    relations.length,
    similars.length,
  ]);

  // При перезагрузке/закрытии документа очищаем горизонтальные позиции:
  // после refresh блоки должны начинаться с нуля.
  useEffect(() => {
    const clearHorizontalScrollOnReload = () => {
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i);
          if (key?.startsWith("detail-horizontal-scroll-")) {
            sessionStorage.removeItem(key);
          }
        }
      } catch (e) {
        console.warn("Не удалось очистить сохранённый скролл:", e);
      }
    };

    window.addEventListener("pagehide", clearHorizontalScrollOnReload);
    return () =>
      window.removeEventListener("pagehide", clearHorizontalScrollOnReload);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id, pathType]);

  useScrollRestore(`detail-scroll-${pathType}-${id}`, !loading);

  // Загрузка данных из кэша
  useEffect(() => {
    if (!id) return;
    const cached = sessionStorage.getItem(`movie-data-${pathType}-${id}`);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        setMovie(parsed.movie);
        setRelations(parsed.relations);
        setSimilars(parsed.similars);
        setStatus(parsed.status);
        setLoading(false);
      } catch (e) {
        setMovie(null);
        setLoading(true);
      }
    } else {
      setMovie(null);
      setLoading(true);
    }
  }, [id, pathType]);

  useEffect(() => {
    if (!id || !token) return;

    setError("");
    const h = { Authorization: `Bearer ${token}` };

    const fetchMovie = fetch(`${API_URL_BACKEND}/kinopoisk/${pathType}/${id}`, {
      headers: h,
    }).then((r) => {
      if (!r.ok) throw new Error("Ошибка загрузки");
      return r.json();
    });

    const fetchRelations = fetch(
      `${API_URL_BACKEND}/kinopoisk/${pathType}/${id}/relations`,
      { headers: h },
    )
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .catch(() => ({ items: [] }));

    const fetchSimilars = fetch(
      `${API_URL_BACKEND}/kinopoisk/${pathType}/${id}/similars`,
      { headers: h },
    )
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .catch(() => ({ items: [] }));

    const fetchStatus = fetch(`${API_URL_BACKEND}/movies/${pathType}/${id}`, {
      headers: h,
    })
      .then((r) => (r.ok ? r.json() : { status: "not_watched" }))
      .catch(() => ({ status: "not_watched" }));

    Promise.all([fetchMovie, fetchRelations, fetchSimilars, fetchStatus])
      .then(([movieData, relData, simData, statusData]) => {
        if (!movieData || !movieData.kinopoiskId) throw new Error("Не найдено");
        setMovie(movieData);
        setStatus(statusData.status);

        const rel = sortByYear(
          (relData.items || []).filter(
            (i) => i && RELATED_TYPES.includes(i.relationType),
          ),
        );
        const sims = sortByYear(
          Array.from(
            new Map(
              (simData.items || [])
                .filter(Boolean)
                .map((i) => [i.kinopoiskId, i]),
            ).values(),
          ),
        );
        setRelations(rel);
        setSimilars(sims);

        sessionStorage.setItem(
          `movie-data-${pathType}-${id}`,
          JSON.stringify({
            movie: movieData,
            relations: rel,
            similars: sims,
            status: statusData.status,
          }),
        );

        const refs = [...rel, ...sims]
          .map((i) => ({
            tmdbId: i.kinopoiskId,
            type: i.type || "FILM",
          }))
          .filter((r) => r.tmdbId);

        if (refs.length > 0) {
          fetch(`${API_URL_BACKEND}/movies/bulk-statuses`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...h },
            body: JSON.stringify({ refs }),
          })
            .then((r) => (r.ok ? r.json() : { statuses: {} }))
            .then((d) => setRelatedStatuses(d.statuses || {}))
            .catch(() => {});
        }
      })
      .catch((err) => {
        console.error(err);
        setError("Не удалось загрузить информацию.");
      })
      .finally(() => setLoading(false));
  }, [id, token, pathType]);

  useEffect(() => {
    if (!movie || movie.type !== "TV_SERIES" || !token) return;

    (async () => {
      try {
        const h = { Authorization: `Bearer ${token}` };
        const res = await fetch(
          `${API_URL_BACKEND}/kinopoisk/tv/${id}/seasons`,
          { headers: h },
        );
        const data = await res.json();
        setEpisodes(data.episodes || []);

        const wr = await fetch(
          `${API_URL_BACKEND}/kinopoisk/tv/${id}/watched-episodes`,
          { headers: h },
        );
        if (wr.ok) {
          const wd = await wr.json();
          const m = {};
          wd.episodes?.forEach((e) => {
            m[`${e.season_number}-${e.episode_number}`] = true;
          });
          setWatchedEpisodes(m);
        }
      } catch (err) {
        console.error("Seasons:", err);
      }
    })();
  }, [movie, id, token]);

  const handleStatusChange = async (newStatus) => {
    if (!token) return;
    const prev = status;
    setStatus(newStatus);
    try {
      const res = await fetch(`${API_URL_BACKEND}/movies/${pathType}/${id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        setStatus(prev);
        const d = await res.json();
        showError(d.error || "Не удалось сохранить");
        return;
      }
      const data = await res.json();
      if (data?.status && data.status !== newStatus) {
        setStatus(data.status);
      }
    } catch {
      setStatus(prev);
      showError("Не удалось сохранить");
    }
  };

  const handleToggleEpisode = async (seasonNumber, episodeNumber) => {
    const key = `${seasonNumber}-${episodeNumber}`;
    const isWatched = watchedEpisodes[key];
    setWatchedEpisodes((p) => ({ ...p, [key]: !isWatched }));
    try {
      const res = await fetch(`${API_URL_BACKEND}/episodes/toggle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          movieId: parseInt(id),
          seasonNumber,
          episodeNumber,
          watched: !isWatched,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        setStatus(d.newStatus);
      }
    } catch {
      setWatchedEpisodes((p) => ({ ...p, [key]: isWatched }));
    }
  };

  const handleMarkAllSeries = async () => {
    const airedEps = episodes.filter((e) =>
      e.release_date ? new Date(e.release_date) <= new Date() : false,
    );

    const unwatchedAiredEps = airedEps.filter(
      (e) => !watchedEpisodes[`${e.season_number}-${e.episode_number}`],
    );

    if (unwatchedAiredEps.length === 0) return;

    const bySeason = {};
    unwatchedAiredEps.forEach((ep) => {
      if (!bySeason[ep.season_number]) bySeason[ep.season_number] = [];
      bySeason[ep.season_number].push(ep);
    });

    setWatchedEpisodes((prev) => {
      const next = { ...prev };
      airedEps.forEach((ep) => {
        next[`${ep.season_number}-${ep.episode_number}`] = true;
      });
      return next;
    });

    try {
      const requests = Object.keys(bySeason).map((seasonNum) => {
        return fetch(`${API_URL_BACKEND}/episodes/bulk-toggle`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            movieId: parseInt(id),
            seasonNumber: parseInt(seasonNum),
            episodes: bySeason[seasonNum],
            watched: true,
          }),
        });
      });

      await Promise.all(requests);
      setStatus("watched");
    } catch (err) {
      console.error(err);
      showError("Не удалось отметить все серии");
    }
  };

  const handleBulkToggleSeason = async (seasonNum, action) => {
    const seasonEps = episodes.filter((e) => e.season_number === seasonNum);
    const aired = seasonEps.filter((e) =>
      e.release_date ? new Date(e.release_date) <= new Date() : false,
    );
    if (aired.length === 0) return;
    try {
      const res = await fetch(`${API_URL_BACKEND}/episodes/bulk-toggle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          movieId: parseInt(id),
          seasonNumber: seasonNum,
          episodes: aired,
          watched: action === "watch",
        }),
      });
      if (res.ok) {
        const d = await res.json();
        setStatus(d.newStatus);
        setWatchedEpisodes((prev) => {
          const next = { ...prev };
          aired.forEach((ep) => {
            const k = `${ep.season_number}-${ep.episode_number}`;
            if (action === "watch") next[k] = true;
            else delete next[k];
          });
          return next;
        });
      }
    } catch {
      showError("Ошибка");
    }
  };

  const toggleSeason = (n) => {
    setExpandedSeasons((p) => ({ ...p, [n]: !p[n] }));
  };

  if (loading && !movie) return <MovieDetailSkeleton />;

  if (error || !movie) {
    return (
      <div className="elysium-moviedetail-error">
        <p>{error || "Не найдено"}</p>
        <button
          onClick={() => navigate(-1)}
          className="elysium-moviedetail-error-back"
          style={{ background: "none", border: "none", cursor: "pointer" }}
        >
          Вернуться
        </button>
      </div>
    );
  }

  const genres = movie.genres?.map((g) => g.genre).join(", ") || "—";
  const countries = movie.countries?.map((c) => c.country).join(", ") || "—";

  const renderCard = (item) => {
    if (!item?.kinopoiskId) return null;
    const key = `${item.kinopoiskId}:${item.type || "FILM"}`;
    const st = relatedStatuses[key] || "not_watched";
    const path = item.type === "TV_SERIES" ? "serial" : "movie";
    return (
      <Link
        key={key}
        to={`/elysium/${path}/${item.kinopoiskId}`}
        className={`elysium-moviedetail-moviecard elysium-moviedetail-moviecardhorizontal status-${st}`}
      >
        <img
          src={
            item.posterUrlPreview ||
            item.posterUrl ||
            "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png"
          }
          alt={getMovieName(item)}
          className="elysium-moviedetail-movieposter"
          loading="lazy"
          onError={(e) => {
            e.target.src =
              "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png";
          }}
        />
        <div className="elysium-moviedetail-movieinfo">
          <span className="text-elysium-name-vert">{getMovieName(item)}</span>
          <span className="text-elysium-year-vert">{getMovieYear(item)}</span>
        </div>
      </Link>
    );
  };

  return (
    <div className="elysium-moviedetail">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="elysium-moviedetail-back"
        style={{
          background: "none",
          border: "none",
          padding: 0,
          marginBottom: "20px",
          cursor: "pointer",
          display: "inline-block",
        }}
      >
        ← Назад
      </button>

      <div className="elysium-moviedetail-top">
        <div className="elysium-moviedetail-poster">
          <img
            src={
              movie.posterUrl ||
              movie.posterUrlPreview ||
              "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png"
            }
            alt={getMovieName(movie)}
            onError={(e) => {
              e.target.src =
                "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png";
            }}
          />
        </div>

        <div className="elysium-moviedetail-info">
          <span
            className="text-elysium-title elysium-moviedetail-name"
            style={{ textAlign: "start" }}
          >
            {getMovieName(movie)}
          </span>
          {movie.nameOriginal && movie.nameOriginal !== movie.nameRu && (
            <p
              className="text-elysium-subsubtitle"
              style={{ justifyContent: "start" }}
            >
              {movie.nameOriginal}
            </p>
          )}

          <div className="elysium-moviedetail-meta">
            {movie.year ? <span>{movie.year}</span> : null}
            {movie.filmLength ? <span>{movie.filmLength} мин</span> : null}
            {movie.ratingKinopoisk ? (
              <span className="elysium-moviedetail-rating">
                ★ {movie.ratingKinopoisk}
              </span>
            ) : null}
          </div>

          <div className="elysium-moviedetail-statuses">
            {(() => {
              const watchedCount = Object.keys(watchedEpisodes).filter(
                (k) => watchedEpisodes[k],
              ).length;
              const airedEpisodes = isSeries
                ? episodes.filter((e) =>
                    e.release_date
                      ? new Date(e.release_date) <= new Date()
                      : false,
                  )
                : [];
              const airedCount = airedEpisodes.length;
              const allAiredWatched =
                isSeries &&
                airedCount > 0 &&
                airedEpisodes.every(
                  (e) =>
                    watchedEpisodes[`${e.season_number}-${e.episode_number}`],
                );
              const hasSomeWatched = isSeries && watchedCount > 0;
              const hasUnwatched =
                isSeries && airedCount > 0 && watchedCount < airedCount;
              const showDropped = hasSomeWatched && hasUnwatched;
              const isWatchedFinal = isSeries && status === "watched";

              return STATUSES.map((s) => {
                if (isSeries && s.value === "watched") {
                  if (status === "watched") {
                    return (
                      <button
                        key={s.value}
                        className="elysium-moviedetail-statusbtn elysium-moviedetail-statusbtnactive"
                        disabled
                      >
                        {s.label}
                      </button>
                    );
                  }
                  return null;
                }

                const disNot = s.value === "not_watched" && hasSomeWatched;
                const disWant = s.value === "want_to_watch" && allAiredWatched;
                const dis = disNot || disWant;
                let hint = "";
                if (disNot) hint = "Сначала снимите отметки с серий";
                else if (disWant) hint = "Все серии уже просмотрены";
                return (
                  <button
                    key={s.value}
                    className={
                      status === s.value
                        ? "elysium-moviedetail-statusbtn elysium-moviedetail-statusbtnactive"
                        : "elysium-moviedetail-statusbtn"
                    }
                    onClick={() => {
                      if (dis) {
                        showError(hint);
                        return;
                      }
                      handleStatusChange(s.value);
                    }}
                    style={dis ? { opacity: 0.4, cursor: "not-allowed" } : {}}
                    title={dis ? hint : ""}
                  >
                    {s.label}
                  </button>
                );
              }).concat(
                isSeries
                  ? [
                      (() => {
                        if (isWatchedFinal) return null;

                        const disWatching = allAiredWatched;
                        const hintWatching = disWatching
                          ? "Все вышедшие серии просмотрены"
                          : "";
                        return (
                          <button
                            key="watching"
                            className={
                              status === "watching"
                                ? "elysium-moviedetail-statusbtn elysium-moviedetail-statusbtnactive"
                                : "elysium-moviedetail-statusbtn"
                            }
                            onClick={() => {
                              if (disWatching) {
                                showError(hintWatching);
                                return;
                              }
                              handleStatusChange("watching");
                            }}
                            style={
                              disWatching
                                ? { opacity: 0.4, cursor: "not-allowed" }
                                : {}
                            }
                            title={hintWatching}
                          >
                            Смотрю
                          </button>
                        );
                      })(),
                      showDropped || status === "dropped" ? (
                        <button
                          key="dropped"
                          className={
                            status === "dropped"
                              ? "elysium-moviedetail-statusbtn elysium-moviedetail-statusbtnactive elysium-moviedetail-status-dropped-btn"
                              : "elysium-moviedetail-statusbtn elysium-moviedetail-status-dropped-btn"
                          }
                          onClick={() => handleStatusChange("dropped")}
                          title="Убрать из «Смотрю» и сохранить прогресс"
                        >
                          Перестал смотреть
                        </button>
                      ) : null,
                    ].filter(Boolean)
                  : [],
              );
            })()}
          </div>

          <p className="elysium-moviedetail-description">
            {movie.description || "Описание отсутствует."}
          </p>
        </div>
      </div>

      <div className="elysium-moviedetail-details">
        <h2 className="elysium-moviedetail-heading">Детали</h2>
        <div className="elysium-moviedetail-grid">
          <div className="elysium-moviedetail-item">
            <span className="elysium-moviedetail-label">Жанры</span>
            <span className="elysium-moviedetail-value">{genres}</span>
          </div>
          <div className="elysium-moviedetail-item">
            <span className="elysium-moviedetail-label">Страны</span>
            <span className="elysium-moviedetail-value">{countries}</span>
          </div>
          <div className="elysium-moviedetail-item">
            <span className="elysium-moviedetail-label">Длительность</span>
            <span className="elysium-moviedetail-value">
              {movie.filmLength ? `${movie.filmLength} мин` : "—"}
            </span>
          </div>
          <div className="elysium-moviedetail-item">
            <span className="elysium-moviedetail-label">Рейтинг</span>
            <span className="elysium-moviedetail-value">
              {movie.ratingKinopoisk || "—"}
            </span>
          </div>
          <div className="elysium-moviedetail-item">
            <span className="elysium-moviedetail-label">Слоган</span>
            <span className="elysium-moviedetail-value">
              {movie.slogan || "—"}
            </span>
          </div>
        </div>
      </div>

      {isSeries && episodes.length > 0 && (
        <div className="elysium-moviedetail-seasons">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "20px",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <h2
              className="elysium-moviedetail-heading"
              style={{ marginBottom: 0 }}
            >
              Сезоны
            </h2>
            {(() => {
              const airedEps = episodes.filter((e) =>
                e.release_date ? new Date(e.release_date) <= new Date() : false,
              );
              const allWatched =
                airedEps.length > 0 &&
                airedEps.every(
                  (e) =>
                    watchedEpisodes[`${e.season_number}-${e.episode_number}`],
                );

              if (airedEps.length === 0 || allWatched) return null;

              return (
                <button
                  type="button"
                  className="elysium-moviedetail-season-bulk-btn"
                  onClick={handleMarkAllSeries}
                  style={{ fontSize: "14px", padding: "8px 16px" }}
                >
                  <Check size={16} /> Отметить весь сериал
                </button>
              );
            })()}
          </div>
          {Array.from(new Set(episodes.map((e) => e.season_number))).map(
            (seasonNum) => {
              const isExpanded = expandedSeasons[seasonNum];
              const seasonEps = episodes.filter(
                (e) => e.season_number === seasonNum,
              );
              const wc = seasonEps.filter(
                (e) =>
                  watchedEpisodes[`${e.season_number}-${e.episode_number}`],
              ).length;
              return (
                <div
                  key={seasonNum}
                  className="elysium-moviedetail-season-block"
                >
                  <div
                    className="elysium-moviedetail-season-header"
                    onClick={() => toggleSeason(seasonNum)}
                  >
                    <h3 className="elysium-moviedetail-season-title">
                      Сезон {seasonNum}
                      <span className="elysium-moviedetail-season-progress">
                        ({wc} / {seasonEps.length})
                      </span>
                    </h3>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                      }}
                    >
                      {(() => {
                        const aired = seasonEps.filter((e) =>
                          e.release_date
                            ? new Date(e.release_date) <= new Date()
                            : false,
                        );
                        const allW =
                          aired.length > 0 &&
                          aired.every(
                            (e) =>
                              watchedEpisodes[
                                `${e.season_number}-${e.episode_number}`
                              ],
                          );
                        if (aired.length === 0 || allW) return null;
                        return (
                          <button
                            type="button"
                            className="elysium-moviedetail-season-bulk-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleBulkToggleSeason(seasonNum, "watch");
                            }}
                          >
                            <Check size={14} /> Отметить сезон
                          </button>
                        );
                      })()}
                      <span className="elysium-moviedetail-season-toggle-icon">
                        {isExpanded ? "▲" : "▼"}
                      </span>
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="elysium-moviedetail-episodes-list">
                      {seasonEps.map((ep) => {
                        const key = `${ep.season_number}-${ep.episode_number}`;
                        const isW = watchedEpisodes[key];
                        const isAired = ep.release_date
                          ? new Date(ep.release_date) <= new Date()
                          : false;
                        return (
                          <div
                            key={key}
                            className={`elysium-moviedetail-episode-item ${isW ? "watched" : ""} ${!isAired ? "not-aired" : ""}`}
                            onClick={() =>
                              isAired &&
                              handleToggleEpisode(
                                ep.season_number,
                                ep.episode_number,
                              )
                            }
                          >
                            <div className="elysium-moviedetail-episode-checkbox">
                              {isW && <Check size={16} />}
                            </div>
                            <div className="elysium-moviedetail-episode-info">
                              <span className="elysium-moviedetail-episode-name-main">
                                {ep.name_ru || `Серия ${ep.episode_number}`}
                              </span>
                              <span className="elysium-moviedetail-episode-subtitle">
                                Серия {ep.episode_number}
                                {ep.release_date &&
                                  ` · ${new Date(ep.release_date).toLocaleDateString("ru-RU")}`}
                              </span>
                              {!isAired && (
                                <span className="elysium-moviedetail-episode-status">
                                  Еще не вышла
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            },
          )}
        </div>
      )}

      {relations.length > 0 && (
        <div className="elysium-moviedetail-similars">
          <h2 className="elysium-moviedetail-heading">Связанные</h2>
          <div
            className="elysium-moviedetail-moviesscroll"
            ref={relationsScrollRef}
          >
            {relations.map(renderCard)}
          </div>
        </div>
      )}

      {similars.length > 0 && (
        <div className="elysium-moviedetail-similars">
          <h2 className="elysium-moviedetail-heading">Похожие</h2>
          <div
            className="elysium-moviedetail-moviesscroll"
            ref={similarsScrollRef}
          >
            {similars.map(renderCard)}
          </div>
        </div>
      )}
    </div>
  );
}
