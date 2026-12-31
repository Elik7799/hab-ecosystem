import { useState, useEffect, useCallback } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { getMovieName, getMoviePath } from "../../../utils/ElysiumMovieName";
import { ProfileSkeleton } from "../components/ElysiumSkeleton";
import { showSuccess, showError } from "../../../utils/ElysiumToast";
import { useScrollRestore, scrollToTop } from "../../../utils/ElysiumScroll";
import { ChevronLeft, ChevronRight } from "lucide-react";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";
const PAGE_SIZE = 21;

const STATUS_FILTERS = [
  { value: "all", label: "Все" },
  { value: "watching", label: "Смотрит" },
  { value: "watched", label: "Посмотрел" },
  { value: "want_to_watch", label: "Будет" },
  { value: "dropped", label: "Перестал" },
];

const STATUS_LABELS = {
  watching: "Смотрит",
  watched: "Посмотрел",
  want_to_watch: "Будет",
  dropped: "Перестал",
};

const scrollKey = (pid) => `profile-scroll-${pid}`;
const pageKey = (pid) => `profile-page-${pid}`;
const filterKey = (pid) => `profile-filter-${pid}`;
const dataKey = (pid) => `profile-data-${pid}`;
const statsKey = (pid) => `profile-stats-${pid}`;
const moviesCacheKey = (pid, f) => `profile-movies-${pid}-${f}`;

export default function ElysiumProfile() {
  const { id } = useParams();
  const { token, user: currentUser } = useAuth();
  const location = useLocation(); // <-- Следим за переходами

  const profileId = id || currentUser?.id;

  // Инициализируем состояния из кэша, чтобы при возврате не было скелетона
  const [profile, setProfile] = useState(() => {
    if (!profileId) return null;
    const c = sessionStorage.getItem(dataKey(profileId));
    return c ? JSON.parse(c) : null;
  });
  const [stats, setStats] = useState(() => {
    if (!profileId) return null;
    const c = sessionStorage.getItem(statsKey(profileId));
    return c ? JSON.parse(c) : null;
  });
  const [loading, setLoading] = useState(() => !profile);

  const [filter, setFilter] = useState(() => {
    if (!profileId) return "all";
    return sessionStorage.getItem(filterKey(profileId)) || "all";
  });
  const [movies, setMovies] = useState(() => {
    if (!profileId) return [];
    const f = sessionStorage.getItem(filterKey(profileId)) || "all";
    const c = sessionStorage.getItem(moviesCacheKey(profileId, f));
    return c ? JSON.parse(c) : [];
  });
  const [moviesLoading, setMoviesLoading] = useState(() => movies.length === 0);

  const [isFriend, setIsFriend] = useState(false);
  const [friendshipStatus, setFriendshipStatus] = useState("none");
  const [friendshipId, setFriendshipId] = useState(null);
  const [isOwn, setIsOwn] = useState(false);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const [commonMovies, setCommonMovies] = useState([]);
  const [showCommon, setShowCommon] = useState(false);

  const [page, setPage] = useState(() => {
    if (!profileId) return 1;
    const p = Number(sessionStorage.getItem(pageKey(profileId)));
    return Number.isFinite(p) && p >= 1 ? p : 1;
  });

  const totalPages = Math.max(1, Math.ceil(movies.length / PAGE_SIZE));
  const pageClamped = Math.min(Math.max(1, page), totalPages);
  const pageItems = movies.slice(
    (pageClamped - 1) * PAGE_SIZE,
    pageClamped * PAGE_SIZE,
  );

  useScrollRestore(
    profileId ? scrollKey(profileId) : null,
    !loading && !moviesLoading,
  );

  useEffect(() => {
    if (!profileId) return;
    sessionStorage.setItem(pageKey(profileId), String(page));
  }, [page, profileId]);

  // Загрузка профиля (с проверкой кэша)
  useEffect(() => {
    if (!token || !profileId) return;

    // Если профиля нет в кэше, показываем загрузку
    if (!profile) setLoading(true);

    (async () => {
      try {
        const r = await fetch(`${API_URL_BACKEND}/users/${profileId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const d = await r.json();
        if (!r.ok) {
          setError(d.error || "Не найден");
          return;
        }

        setProfile(d.user);
        setStats(d.stats);
        setIsFriend(d.isFriend);
        setFriendshipStatus(d.friendshipStatus || "none");
        setFriendshipId(d.friendshipId || null);
        setIsOwn(d.isOwn);

        // Сохраняем в кэш
        sessionStorage.setItem(dataKey(profileId), JSON.stringify(d.user));
        sessionStorage.setItem(statsKey(profileId), JSON.stringify(d.stats));
      } catch {
        setError("Не удалось загрузить профиль");
        showError("Ошибка");
      } finally {
        setLoading(false);
      }
    })();
  }, [token, profileId]); // Эффект сработает при монтировании, но не сбросит скролл, если данные в кэше

  // Загрузка фильмов профиля
  useEffect(() => {
    if (!token || !profileId) return;

    // Если фильмов для этого фильтра нет в кэше — показываем загрузку
    const cached = sessionStorage.getItem(moviesCacheKey(profileId, filter));
    if (!cached) setMoviesLoading(true);

    (async () => {
      try {
        const url = `${API_URL_BACKEND}/users/${profileId}/movies${filter !== "all" ? `?status=${filter}` : ""}`;
        const r = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const d = await r.json();

        setMovies(d.movies || []);
        // Сохраняем в кэш
        sessionStorage.setItem(
          moviesCacheKey(profileId, filter),
          JSON.stringify(d.movies || []),
        );
      } catch {
      } finally {
        setMoviesLoading(false);
      }
    })();
  }, [token, profileId, filter]);

  useEffect(() => {
    if (moviesLoading) return;
    if (page !== pageClamped) setPage(pageClamped);
  }, [page, pageClamped, moviesLoading]);

  const handleFilterChange = (value) => {
    setFilter(value);
    if (profileId) sessionStorage.setItem(filterKey(profileId), value);
    setPage(1);
    scrollToTop();
    if (profileId) sessionStorage.setItem(scrollKey(profileId), "0");
  };

  const handlePageChange = (next) => {
    setPage(next);
    scrollToTop();
    if (profileId) sessionStorage.setItem(scrollKey(profileId), "0");
  };

  // Обновление статусов при возврате с карточки
  const fetchSilentUpdates = useCallback(async () => {
    if (!token || !profileId) return;
    try {
      const url = `${API_URL_BACKEND}/users/${profileId}/movies${filter !== "all" ? `?status=${filter}` : ""}`;
      const r = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const d = await r.json();
        setMovies(d.movies || []);
        sessionStorage.setItem(
          moviesCacheKey(profileId, filter),
          JSON.stringify(d.movies || []),
        );
      }
    } catch {
      /* тихо игнорируем ошибки фонового обновления */
    }
  }, [token, profileId, filter]);

  // Следим за сменой location.key (возврат со страницы фильма)
  useEffect(() => {
    // Если данные уже загружены (значит, мы вернулись со страницы), обновляем тихо
    if (profile && movies.length > 0) {
      fetchSilentUpdates();
    }
  }, [location.key, fetchSilentUpdates]);

  // ... (Остальные функции handleShowCommon, handleAddFriend и т.д. остаются без изменений)

  const handleShowCommon = async () => {
    if (!isFriend) return;
    try {
      const r = await fetch(`${API_URL_BACKEND}/users/${profileId}/common`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      setCommonMovies(d.movies || []);
      setShowCommon(true);
    } catch {
      showError("Ошибка");
    }
  };

  const handleAddFriend = async () => {
    setActionLoading(true);
    try {
      const r = await fetch(`${API_URL_BACKEND}/friends`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ friendId: parseInt(profileId) }),
      });
      const d = await r.json();
      if (!r.ok) {
        showError(d.error || "Ошибка");
        return;
      }
      setFriendshipStatus("pending_outgoing");
      setFriendshipId(d.id);
      showSuccess("Заявка отправлена!");
    } catch {
      showError("Ошибка");
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveFriend = async () => {
    if (!friendshipId) return;
    if (!confirm("Удалить из друзей?")) return;
    setActionLoading(true);
    try {
      const r = await fetch(`${API_URL_BACKEND}/friends/${friendshipId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        showError("Ошибка");
        return;
      }
      setIsFriend(false);
      setFriendshipStatus("none");
      setFriendshipId(null);
      showSuccess("Удалено");
    } catch {
      showError("Ошибка");
    } finally {
      setActionLoading(false);
    }
  };

  const handleAcceptFriend = async () => {
    if (!friendshipId) return;
    setActionLoading(true);
    try {
      const r = await fetch(`${API_URL_BACKEND}/friends/${friendshipId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        showError("Ошибка");
        return;
      }
      setIsFriend(true);
      setFriendshipStatus("accepted");
      showSuccess("Заявка принята");
    } catch {
      showError("Ошибка");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) return <ProfileSkeleton />;

  if (error || !profile) {
    return (
      <div className="elysium-profile-body">
        <p className="elysium-profile-error">{error || "Не найден"}</p>
        <Link to="/elysium" className="elysium-profile-back">
          ← На главную
        </Link>
      </div>
    );
  }

  const joinDate = new Date(profile.created_at).toLocaleDateString("ru-RU", {
    year: "numeric",
    month: "long",
  });

  return (
    <div className="elysium-profile-body">
      <div className="elysium-profile-header">
        <div className="elysium-profile-avatar">
          {profile.name.charAt(0).toUpperCase()}
        </div>
        <div className="elysium-profile-info">
          <span
            className="text-elysium-title"
            style={{ justifyContent: "start" }}
          >
            @{profile.name}
          </span>
          {isOwn && <p className="elysium-profile-email">{profile.email}</p>}
          <p className="elysium-profile-date">С нами с {joinDate}</p>
          {isFriend && (
            <span className="elysium-profile-badge">У вас в друзьях</span>
          )}
        </div>
        {!isOwn && (
          <div className="elysium-profile-actions">
            {friendshipStatus === "none" && (
              <button
                type="button"
                className="elysium-profile-action elysium-profile-action-primary"
                onClick={handleAddFriend}
                disabled={actionLoading}
              >
                {actionLoading ? "..." : "Добавить в друзья"}
              </button>
            )}
            {friendshipStatus === "pending_outgoing" && (
              <button
                type="button"
                className="elysium-profile-action elysium-profile-action-secondary"
                onClick={handleRemoveFriend}
                disabled={actionLoading}
              >
                {actionLoading ? "..." : "Отменить заявку"}
              </button>
            )}
            {friendshipStatus === "pending_incoming" && (
              <button
                type="button"
                className="elysium-profile-action elysium-profile-action-primary"
                onClick={handleAcceptFriend}
                disabled={actionLoading}
              >
                {actionLoading ? "..." : "Принять заявку"}
              </button>
            )}
            {friendshipStatus === "accepted" && (
              <button
                type="button"
                className="elysium-profile-action elysium-profile-action-danger"
                onClick={handleRemoveFriend}
                disabled={actionLoading}
              >
                {actionLoading ? "..." : "Удалить из друзей"}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="elysium-profile-stats">
        <div className="elysium-profile-stat">
          <span className="elysium-profile-stat-value">
            {stats?.watched || 0}
          </span>
          <span className="elysium-profile-stat-label">Посмотрел</span>
        </div>
        <div className="elysium-profile-stat">
          <span className="elysium-profile-stat-value">
            {stats?.want_to_watch || 0}
          </span>
          <span className="elysium-profile-stat-label">Будет смотреть</span>
        </div>
        <div className="elysium-profile-stat">
          <span className="elysium-profile-stat-value">
            {stats?.friends || 0}
          </span>
          <span className="elysium-profile-stat-label">Друзей</span>
        </div>
      </div>

      {!isOwn && isFriend && (
        <div className="elysium-profile-common-btn">
          <button
            type="button"
            className="elysium-profile-btn"
            onClick={handleShowCommon}
          >
            Показать общие фильмы и сериалы
          </button>
        </div>
      )}

      {showCommon && (
        <div className="elysium-profile-common">
          <span
            className="text-elysium-subtitle"
            style={{ justifyContent: "start" }}
          >
            Общие фильмы и сериалы{" "}
            <span className="elysium-profile-count">{commonMovies.length}</span>
          </span>
          <button
            type="button"
            className="elysium-profile-btn elysium-profile-btn-secondary"
            onClick={() => setShowCommon(false)}
          >
            Скрыть
          </button>
          {commonMovies.length === 0 ? (
            <p className="elysium-profile-empty">
              Нет общих фильмов и сериалов
            </p>
          ) : (
            <div className="elysium-profile-moviesgrid elysium-profile-common-moviesgrid">
              {commonMovies.map((m) => (
                <Link
                  key={`${m.kinopoiskId}:${m.type}`}
                  to={getMoviePath(m)}
                  className="elysium-profile-moviecard"
                >
                  <img
                    src={m.posterUrlPreview}
                    alt={getMovieName(m)}
                    className="elysium-profile-movieposter"
                  />
                  <div className="elysium-profile-movieinfo">
                    <span className="text-elysium-name-vert">
                      {getMovieName(m)}
                    </span>
                    <span className="text-elysium-year-vert">
                      {m.year && m.year !== 0 ? m.year : "—"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
          <button
            type="button"
            className="elysium-profile-btn elysium-profile-btn-secondary"
            onClick={() => setShowCommon(false)}
          >
            Скрыть
          </button>
        </div>
      )}

      <div>
        <span
          className="text-elysium-subtitle"
          style={{ justifyContent: "start" }}
        >
          {isOwn ? "Мои фильмы и сериалы" : `Фильмы и сериалы @${profile.name}`}
          <span className="elysium-profile-count">{movies.length}</span>
        </span>
        <div className="elysium-profile-filters">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              className={
                filter === f.value
                  ? "elysium-profile-filterbtn active"
                  : "elysium-profile-filterbtn"
              }
              onClick={() => handleFilterChange(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
        {moviesLoading ? (
          <p className="elysium-profile-empty">Загрузка...</p>
        ) : movies.length === 0 ? (
          <p className="elysium-profile-empty">
            {isOwn
              ? "Нет фильмов и сериалов"
              : "У пользователя нет фильмов и сериалов"}
          </p>
        ) : (
          <>
            <div className="elysium-profile-moviesgrid">
              {pageItems.map((m) => (
                <Link
                  key={`${m.kinopoiskId}:${m.type}`}
                  to={getMoviePath(m)}
                  className={`elysium-profile-moviecard status-${m.my_status || "not_watched"}`}
                >
                  <img
                    src={m.posterUrlPreview}
                    alt={getMovieName(m)}
                    className="elysium-profile-movieposter"
                  />
                  <div className="elysium-profile-movieinfo">
                    <span className="text-elysium-name-vert">
                      {getMovieName(m)}
                    </span>
                    <span className="text-elysium-year-vert">
                      {m.year && m.year !== 0 ? m.year : "—"}
                    </span>
                    {m.status && (
                      <span className="elysium-profile-moviestatus">
                        {STATUS_LABELS[m.status] || m.status}
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="elysium-profile-pagination">
                <button
                  type="button"
                  className="elysium-profile-page-btn"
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
                  className="elysium-profile-page-btn"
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
    </div>
  );
}
