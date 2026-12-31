import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { getMovieName, getMoviePath } from "../../../utils/ElysiumMovieName";
import { showSuccess, showError } from "../../../utils/ElysiumToast";
import { useScrollRestore, scrollToTop } from "../../../utils/ElysiumScroll";
import {
  ArrowDownUp,
  Play,
  Star,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import ElysiumCardImage from "../components/ElysiumCardImage";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";
const PAGE_SIZE = 10;

const SORT_OPTIONS = [
  { value: "last_watched_desc", label: "Последнее отмеченное" },
  { value: "name_asc", label: "По названию (А-Я)" },
  { value: "name_desc", label: "По названию (Я-А)" },
  { value: "year_desc", label: "По году (новые-старые)" },
  { value: "year_asc", label: "По году (старые-новые)" },
  { value: "remaining_asc", label: "По остатку (меньше-больше)" },
  { value: "remaining_desc", label: "По остатку (больше-меньше)" },
];

const SS = {
  SCROLL: "dropped-series-scroll-y",
  CACHE: "dropped-series-cache",
  SORT: "dropped-series-sort",
  PAGE: "dropped-series-page",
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

export default function ElysiumDroppedSeries() {
  const { token } = useAuth();
  const [series, setSeries] = useState(() => readCache() ?? []);
  const [loading, setLoading] = useState(() => readCache() == null);
  const [updatingId, setUpdatingId] = useState(null);
  const [sortBy, setSortBy] = useState(
    () => localStorage.getItem(SS.SORT) || "last_watched_desc",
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
      const r = await fetch(`${API_URL_BACKEND}/users/me/dropped`, {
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

  const handleResume = async (show) => {
    setUpdatingId(show.kinopoiskId);
    try {
      const r = await fetch(
        `${API_URL_BACKEND}/movies/tv/${show.kinopoiskId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: "watching" }),
        },
      );
      if (r.ok) {
        showSuccess(`«${getMovieName(show)}» снова в «Смотрю»`);
        setSeries((prev) => {
          const next = prev.filter((s) => s.kinopoiskId !== show.kinopoiskId);
          writeCache(next);
          return next;
        });
      } else {
        showError("Не удалось");
      }
    } catch {
      showError("Ошибка");
    } finally {
      setUpdatingId(null);
    }
  };

  const sorted = [...series].sort((a, b) => {
    switch (sortBy) {
      case "last_watched_desc": {
        const aT = a.lastWatchedAt ? new Date(a.lastWatchedAt).getTime() : 0;
        const bT = b.lastWatchedAt ? new Date(b.lastWatchedAt).getTime() : 0;
        return bT - aT;
      }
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
      case "remaining_asc":
        return (a.remaining || 0) - (b.remaining || 0);
      case "remaining_desc":
        return (b.remaining || 0) - (a.remaining || 0);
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
    <div className="elysium-dropppedSeries">
      <div className="elysium-dropppedSeries-header-row">
        <span className="text-elysium-title">Перестал смотреть</span>
        <div className="elysium-dropppedSeries-sort">
          <ArrowDownUp size={16} />
          <select
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value)}
            className="elysium-dropppedSeries-sort-select"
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
        <p className="elysium-dropppedSeries-empty">Загрузка...</p>
      ) : series.length === 0 ? (
        <p className="elysium-dropppedSeries-empty">
          Здесь пусто — вы ещё не бросили ни одного сериала.
        </p>
      ) : (
        <>
          <div className="elysium-dropppedSeries-list">
            {pageItems.map((show) => (
              <div
                key={show.kinopoiskId}
                className="elysium-dropppedSeries-card"
              >
                <Link
                  to={getMoviePath(show)}
                  className="elysium-dropppedSeries-card-image-link"
                >
                  <ElysiumCardImage movie={show} />
                </Link>
                <div className="elysium-dropppedSeries-info">
                  <Link
                    to={getMoviePath(show)}
                    className="text-elysium-name-horz"
                  >
                    {getMovieName(show)}
                  </Link>
                  <div className="elysium-dropppedSeries-meta-row">
                    {show.year ? (
                      <span className="text-elysium-year-horz">
                        {show.year}
                      </span>
                    ) : null}
                    {show.watchedCount > 0 && (
                      <span className="text-elysium-dop-horz">
                        (
                        {Math.round(
                          (show.watchedCount / show.episodesCount) * 100,
                        )}
                        %)
                      </span>
                    )}
                  </div>
                </div>
                <button
                  className="elysium-dropppedSeries-start-btn"
                  onClick={() => handleResume(show)}
                  disabled={updatingId === show.kinopoiskId}
                  title="Снова смотреть"
                >
                  <Play size={25} />
                </button>
              </div>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="elysium-dropppedSeries-pagination">
              <button
                type="button"
                className="elysium-dropppedSeries-page-btn"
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
                className="elysium-dropppedSeries-page-btn"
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
