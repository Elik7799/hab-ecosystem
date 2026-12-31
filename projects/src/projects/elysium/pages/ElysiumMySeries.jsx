import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { getMovieName, getMoviePath } from "../../../utils/ElysiumMovieName";
import { showSuccess, showError } from "../../../utils/ElysiumToast";
import { useScrollRestore, scrollToTop } from "../../../utils/ElysiumScroll";
import { Check, ArrowDownUp, X, ChevronLeft, ChevronRight } from "lucide-react";
import ElysiumCardImage from "../components/ElysiumCardImage";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";
const PAGE_SIZE = 10;

const SORT_OPTIONS = [
  { value: "name_asc", label: "По названию (А-Я)" },
  { value: "name_desc", label: "По названию (Я-А)" },
  { value: "year_desc", label: "По году (новые-старые)" },
  { value: "year_asc", label: "По году (старые-новые)" },
  { value: "ep_date_desc", label: "По дате серии (новые-старые)" },
  { value: "ep_date_asc", label: "По дате серии (старые-новые)" },
  { value: "remaining_asc", label: "По остатку (меньше-больше)" },
  { value: "remaining_desc", label: "По остатку (больше-меньше)" },
  { value: "last_watched_desc", label: "Последнее отмеченное" },
];

const SS = {
  SCROLL: "my-series-scroll-y",
  CACHE: "my-series-watching-cache",
  PAGE: "my-series-page",
  SORT: "my-series-sort",
};

function readCache() {
  try {
    const raw = sessionStorage.getItem(SS.CACHE);
    if (!raw) return null;
    return JSON.parse(raw).data ?? null;
  } catch {
    return null;
  }
}

function writeCache(data) {
  try {
    sessionStorage.setItem(SS.CACHE, JSON.stringify({ data, ts: Date.now() }));
  } catch {}
}

function readSavedPage() {
  const p = Number(localStorage.getItem(SS.PAGE));
  return Number.isFinite(p) && p >= 1 ? p : 1;
}

export default function ElysiumMySeries() {
  const { token } = useAuth();

  const [series, setSeries] = useState(() => readCache() ?? []);
  const [loading, setLoading] = useState(() => readCache() == null);
  const [updatingId, setUpdatingId] = useState(null);
  const [droppingId, setDroppingId] = useState(null);
  const [sortBy, setSortBy] = useState(
    () => localStorage.getItem(SS.SORT) || "name_asc",
  );
  const [page, setPage] = useState(readSavedPage);

  useScrollRestore(SS.SCROLL, !loading);

  useEffect(() => {
    localStorage.setItem(SS.SORT, sortBy);
  }, [sortBy]);
  useEffect(() => {
    localStorage.setItem(SS.PAGE, String(page));
  }, [page]);

  const fetchSeries = async () => {
    if (!token) return;
    if (series.length === 0) setLoading(true);
    try {
      const r = await fetch(`${API_URL_BACKEND}/users/me/watching`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const d = await r.json();
        const arr = d.series || [];
        setSeries(arr);
        writeCache(arr);
      } else {
        showError("Ошибка загрузки");
      }
    } catch {
      showError("Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    fetchSeries();
  }, [token]);

  const handleMarkWatched = async (show, season, episode) => {
    setUpdatingId(show.kinopoiskId);
    try {
      const r = await fetch(`${API_URL_BACKEND}/episodes/toggle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          movieId: show.kinopoiskId,
          seasonNumber: season,
          episodeNumber: episode,
          watched: true,
        }),
      });
      if (r.ok) {
        showSuccess(`Серия ${season}x${episode} отмечена`);
        await fetchSeries();
      } else showError("Не удалось");
    } catch {
      showError("Ошибка");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDrop = async (show) => {
    setDroppingId(show.kinopoiskId);
    try {
      const r = await fetch(
        `${API_URL_BACKEND}/movies/tv/${show.kinopoiskId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: "dropped" }),
        },
      );
      if (r.ok) {
        showSuccess("Сериал перемещён в «Брошено»");
        await fetchSeries();
      } else {
        const err = await r.json().catch(() => ({}));
        showError(err.error || "Не удалось");
      }
    } catch {
      showError("Ошибка");
    } finally {
      setDroppingId(null);
    }
  };

  const sorted = [...series].sort((a, b) => {
    switch (sortBy) {
      case "name_asc":
        return getMovieName(a).localeCompare(getMovieName(b), "ru");
      case "name_desc":
        return getMovieName(b).localeCompare(getMovieName(a), "ru");
      case "year_desc":
        return (
          (b.year || 0) - (a.year || 0) ||
          getMovieName(a).localeCompare(getMovieName(b), "ru")
        );
      case "year_asc":
        return (
          (a.year || 0) - (b.year || 0) ||
          getMovieName(a).localeCompare(getMovieName(b), "ru")
        );
      case "ep_date_desc":
        return (
          (b.nextEpisodeDate ? new Date(b.nextEpisodeDate).getTime() : 0) -
          (a.nextEpisodeDate ? new Date(a.nextEpisodeDate).getTime() : 0)
        );
      case "ep_date_asc":
        return (
          (a.nextEpisodeDate
            ? new Date(a.nextEpisodeDate).getTime()
            : Infinity) -
          (b.nextEpisodeDate ? new Date(b.nextEpisodeDate).getTime() : Infinity)
        );
      case "remaining_asc":
        return (a.remaining || 0) - (b.remaining || 0);
      case "remaining_desc":
        return (b.remaining || 0) - (a.remaining || 0);
      case "last_watched_desc": {
        const aT = a.lastWatchedAt ? new Date(a.lastWatchedAt).getTime() : 0;
        const bT = b.lastWatchedAt ? new Date(b.lastWatchedAt).getTime() : 0;
        return bT - aT;
      }
      default:
        return 0;
    }
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageClamped = Math.min(Math.max(1, page), totalPages);
  const pageItems = sorted.slice(
    (pageClamped - 1) * PAGE_SIZE,
    pageClamped * PAGE_SIZE,
  );

  useEffect(() => {
    if (loading) return;
    if (page !== pageClamped) setPage(pageClamped);
  }, [page, pageClamped, loading]);

  const handleSortChange = (value) => {
    setSortBy(value);
    setPage(1);
    scrollToTop();
    sessionStorage.setItem(SS.SCROLL, "0");
  };

  const handlePageChange = (next) => {
    setPage(next);
    scrollToTop();
    sessionStorage.setItem(SS.SCROLL, "0");
  };

  return (
    <div className="elysium-mySeries-body">
      <div className="elysium-mySeries-header-row">
        <h1 className="text-elysium-title">Смотрю сейчас</h1>
        <div className="elysium-mySeries-sort">
          <ArrowDownUp size={16} />
          <select
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value)}
            className="elysium-mySeries-sort-select"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && series.length === 0 ? (
        <p className="elysium-mySeries-empty">Загрузка...</p>
      ) : series.length === 0 ? (
        <div className="elysium-mySeries-empty-block">
          <p className="elysium-mySeries-empty">
            Нет сериалов в статусе «Смотрю».
          </p>
          <Link to="/elysium/planned-series" className="elysium-mySeries-btn">
            Буду смотреть →
          </Link>
        </div>
      ) : (
        <>
          <div className="elysium-mySeries-list">
            {pageItems.map((show) => (
              <div key={show.kinopoiskId} className="elysium-mySeries-card">
                <div className="elysium-mySeries-poster-wrap">
                  <Link
                    to={getMoviePath(show)}
                    className="elysium-mySeries-card-image-link"
                  >
                    <ElysiumCardImage movie={show} />
                  </Link>

                  <span className="elysium-mySeries-poster-progress">
                    {show.watchedCount} / {show.totalAired}
                  </span>
                </div>

                <div className="elysium-mySeries-info-all">
                  <div className="elysium-mySeries-info">
                    <Link
                      to={getMoviePath(show)}
                      className="text-elysium-name-horz"
                    >
                      {getMovieName(show)}
                    </Link>
                    {show.totalAired === 0 ? (
                      <p
                        className="elysium-mySeries-done"
                        style={{ color: "#888" }}
                      >
                        Серии ещё не вышли
                      </p>
                    ) : show.nextEpisode ? (
                      <div className="elysium-mySeries-next">
                        <span className="text-elysium-year-horz">
                          Серия {show.nextEpisode} · Сезон {show.nextSeason}
                        </span>
                        <span
                          className="text-elysium-dop-horz"
                          style={{ color: "var(--dop)" }}
                        >
                          {show.nextEpisodeName ||
                            `Серия ${show.nextEpisode}, Сезон ${show.nextSeason}`}
                        </span>
                      </div>
                    ) : (
                      <p className="elysium-mySeries-done">
                        Все вышедшие просмотрены!
                      </p>
                    )}
                  </div>
                  {(() => {
                    const isBusy =
                      updatingId === show.kinopoiskId ||
                      droppingId === show.kinopoiskId;
                    return (
                      <div className="elysium-mySeries-btn-group">
                        <button
                          className="elysium-mySeries-btn-dropped"
                          title="Переместить в «Брошено»"
                          aria-label="Переместить в «Брошено»"
                          onClick={() => handleDrop(show)}
                          disabled={isBusy}
                        >
                          <X size={16} />
                          {droppingId === show.kinopoiskId ? "..." : ""}
                        </button>
                        <button
                          className="elysium-mySeries-btn-mark"
                          title="Отметить следующую серию просмотренной"
                          aria-label="Отметить следующую серию просмотренной"
                          onClick={() =>
                            handleMarkWatched(
                              show,
                              show.nextSeason,
                              show.nextEpisode,
                            )
                          }
                          disabled={
                            isBusy || !show.nextEpisode || !show.nextSeason
                          }
                        >
                          <Check size={16} />
                          {updatingId === show.kinopoiskId ? "..." : ""}
                        </button>
                      </div>
                    );
                  })()}
                </div>
                <div className="elysium-mySeries-stats">
                  <div className="elysium-mySeries-stat">
                    <span className="elysium-mySeries-stat-value">
                      {show.remaining}
                    </span>
                    <span className="elysium-mySeries-stat-label">
                      осталось
                    </span>
                  </div>

                  <div className="elysium-mySeries-progress-bar">
                    <div
                      className="elysium-mySeries-progress-fill"
                      style={{
                        width: `${Math.min(100, Math.max(0, (show.watchedCount / (show.totalAired || 1)) * 100))}%`,
                      }}
                    />
                  </div>

                  <span className="elysium-mySeries-progress-text">
                    {show.watchedCount} / {show.totalAired}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="elysium-mySeries-pagination">
              <button
                type="button"
                className="elysium-mySeries-page-btn"
                onClick={() => handlePageChange(Math.max(1, pageClamped - 1))}
                disabled={pageClamped === 1}
              >
                <ChevronLeft size={16} /> Назад
              </button>
              <span className="text-elysium-pagin-info">
                {pageClamped} из {totalPages}
              </span>
              <button
                type="button"
                className="elysium-mySeries-page-btn"
                onClick={() =>
                  handlePageChange(Math.min(totalPages, pageClamped + 1))
                }
                disabled={pageClamped === totalPages}
              >
                Вперёд <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
