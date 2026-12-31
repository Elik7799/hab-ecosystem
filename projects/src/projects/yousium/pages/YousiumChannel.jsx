import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Eye,
  Play,
  Users,
  PauseCircle,
  Trash2,
} from "lucide-react";

import { useAuth } from "../../elysium/context/ElysiumAuthContext";
import { showSuccess, showError, showInfo } from "../utils/yousiumToast";

const API_URL =
  import.meta.env.VITE_API_URL || "https://hab-ecosystem.onrender.com/api";
const MONTHS_PER_PAGE = 4;

function notifyChannelsUpdated() {
  window.dispatchEvent(new Event("yousium:channels-updated"));
}

function compact(value) {
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat("ru-RU", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(number)
    : "—";
}

function durationLabel(value) {
  const seconds = Number(value || 0);
  if (!seconds) return "";

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function monthKey(dateValue) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "Без даты";

  return new Intl.DateTimeFormat("ru-RU", {
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export default function YousiumChannel({ channelId: channelIdProp }) {
  const params = useParams();
  const channelId =
    channelIdProp || params.channelId || params.id || params.channel || null;

  const navigate = useNavigate();
  const location = useLocation();
  const { token } = useAuth();

  const [channel, setChannel] = useState(null);
  const [videos, setVideos] = useState([]);
  const [nextPageToken, setNextPageToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState(null);
  const [markedIds, setMarkedIds] = useState(() => new Set());
  const [visibleMonthCount, setVisibleMonthCount] = useState(MONTHS_PER_PAGE);

  const headers = useMemo(
    () => ({
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    }),
    [token],
  );

  const markedCount = markedIds.size;

  const loadChannel = useCallback(async () => {
    if (!channelId) {
      throw new Error("Не удалось определить ID YouTube-канала");
    }

    const response = await fetch(
      `${API_URL}/yousium/channel/${encodeURIComponent(channelId)}`,
      { headers },
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Не удалось загрузить канал");
    }

    setChannel(data.channel);
    setVideos(data.videos || []);
    setNextPageToken(data.nextPageToken || null);
    setStatus(data.status || null);

    setMarkedIds(
      new Set(
        data.markedVideoIds ||
          (data.videos || [])
            .filter((video) => video.marked)
            .map((video) => video.videoId),
      ),
    );
  }, [channelId, headers]);

  useEffect(() => {
    let active = true;

    setChannel(null);
    setVideos([]);
    setNextPageToken(null);
    setStatus(null);
    setMarkedIds(new Set());
    setVisibleMonthCount(MONTHS_PER_PAGE);
    setError("");

    if (!channelId) {
      setLoading(false);
      setError("В адресе страницы отсутствует ID канала");
      return () => {
        active = false;
      };
    }

    setLoading(true);
    window.scrollTo(0, 0);

    loadChannel()
      .catch((err) => {
        if (active) setError(err.message || "Ошибка загрузки канала");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [channelId, loadChannel]);

  const months = useMemo(() => {
    const groups = new Map();

    for (const video of videos) {
      const key = monthKey(video.publishedAt);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(video);
    }

    return [...groups.entries()];
  }, [videos]);

  const visibleMonths = months.slice(0, visibleMonthCount);
  const hasMoreMonths = visibleMonthCount < months.length;

  const apiAction = async (url, options = {}) => {
    const response = await fetch(`${API_URL}${url}`, {
      ...options,
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Не удалось выполнить действие");
    }

    return data;
  };

  const subscribe = async () => {
    if (!channelId || busy) return;

    setBusy(true);

    try {
      const data = await apiAction(
        `/yousium/channel/${encodeURIComponent(channelId)}/subscribe`,
        { method: "POST" },
      );

      setStatus(data.status || "watching");
      notifyChannelsUpdated();
      await loadChannel();
      showSuccess("Подписка оформлена");
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const unsubscribe = async () => {
    if (!channelId || busy) return;

    if (markedCount > 0) {
      showInfo(
        `Нельзя отписаться от канала: у тебя отмечено ${markedCount} роликов. Сначала сними отметки просмотренных роликов.`,
      );
      return;
    }

    setBusy(true);

    try {
      await apiAction(
        `/yousium/channel/${encodeURIComponent(channelId)}/subscribe`,
        { method: "DELETE" },
      );

      setStatus(null);
      notifyChannelsUpdated();
      setMarkedIds(new Set());
      showSuccess("Подписка отменена");
      await loadChannel();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (nextStatus) => {
    if (!channelId || busy) return;

    if (nextStatus === "stopped" && markedCount === 0) {
      showInfo(
        "Чтобы отметить, что ты перестал смотреть канал, сначала отметь хотя бы один просмотренный ролик.",
      );
      return;
    }

    setBusy(true);

    try {
      await apiAction(
        `/yousium/channel/${encodeURIComponent(channelId)}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        },
      );

      setStatus(nextStatus);
      notifyChannelsUpdated();

      showSuccess(
        nextStatus === "stopped"
          ? "Канал перемещён в «Перестал смотреть»"
          : "Канал снова в «Смотрю»",
      );
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const markVideos = async (ids, watched) => {
    if (!channelId || !ids.length || busy) return;

    setBusy(true);

    try {
      await apiAction(
        `/yousium/channel/${encodeURIComponent(channelId)}/videos/mark`,
        {
          method: "POST",
          body: JSON.stringify({ videoIds: ids, watched }),
        },
      );

      notifyChannelsUpdated();

      setMarkedIds((current) => {
        const next = new Set(current);

        ids.forEach((id) => {
          if (watched) next.add(id);
          else next.delete(id);
        });

        return next;
      });

      if (watched) setStatus("watching");

      showSuccess(
        watched
          ? `Отмечено роликов: ${ids.length}`
          : `Снято отметок: ${ids.length}`,
      );
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const unmarkAllChannel = async () => {
    if (!channelId || busy) return;

    if (markedCount === 0) {
      showInfo("В этом канале нет отмеченных роликов.");
      return;
    }

    setBusy(true);

    try {
      const data = await apiAction(
        `/yousium/channel/${encodeURIComponent(channelId)}/videos/mark-all`,
        { method: "DELETE" },
      );

      notifyChannelsUpdated();
      setMarkedIds(new Set());

      showSuccess(`Сняты все отметки: ${data.removedCount}`);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const markAllChannel = async () => {
    if (!channelId || busy) return;

    if (allVideosMarked) {
      showInfo("Все загруженные ролики этого канала уже отмечены.");
      return;
    }

    if (!videos.length) {
      showInfo("У канала пока нет загруженных роликов.");
      return;
    }

    setBusy(true);

    try {
      const data = await apiAction(
        `/yousium/channel/${encodeURIComponent(channelId)}/videos/mark-all`,
        { method: "POST" },
      );

      setStatus("watching");
      notifyChannelsUpdated();
      await loadChannel();
      showSuccess(`Отмечено роликов: ${data.markedVideoCount}`);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const loadMore = async () => {
    if (!channelId || !nextPageToken || busy) return;

    setBusy(true);

    try {
      const response = await fetch(
        `${API_URL}/yousium/channel/${encodeURIComponent(channelId)}?pageToken=${encodeURIComponent(nextPageToken)}`,
        { headers },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Не удалось загрузить следующие видео");
      }

      setVideos((current) => {
        const existingIds = new Set(current.map((video) => video.videoId));

        return [
          ...current,
          ...(data.videos || []).filter(
            (video) => !existingIds.has(video.videoId),
          ),
        ];
      });

      setNextPageToken(data.nextPageToken || null);

      setMarkedIds((current) => {
        const next = new Set(current);
        (data.markedVideoIds || []).forEach((id) => next.add(id));
        return next;
      });
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    navigate(location.state?.from || "/yousium");
  };

  if (loading) {
    return (
      <div className="yousium-channel-page">
        <div className="yousium-channel-empty-state">
          <div className="yousium-channel-spinner" />
          Загружаем канал…
        </div>
      </div>
    );
  }

  if (error && !channel) {
    return (
      <div className="yousium-channel-page">
        <Link
          className="yousium-channel-back-link"
          to={location.state?.from || "/yousium"}
        >
          <ArrowLeft size={17} /> Назад
        </Link>
        <div className="yousium-channel-error-banner">{error}</div>
      </div>
    );
  }

  if (!channel) return null;

  const allVideosMarked =
    videos.length > 0 && videos.every((video) => markedIds.has(video.videoId));

  return (
    <div className="yousium-channel-page">
      <button
        type="button"
        className="yousium-channel-back-link"
        onClick={() => navigate(location.state?.from || "/yousium")}
      >
        <ArrowLeft size={17} /> Назад
      </button>

      {channel.bannerUrl && (
        <div
          className="yousium-channel-banner"
          style={{ backgroundImage: `url("${channel.bannerUrl}")` }}
        />
      )}

      <section className="yousium-channel-hero">
        <img
          className="yousium-channel-hero-avatar"
          src={channel.thumbnailUrl || "/icons/yousium-icon.png"}
          alt=""
        />

        <div className="yousium-channel-hero-info">
          <p className="yousium-channel-eyebrow">YOUTUBE CHANNEL</p>
          <h1 className="yousium-channel-hero-title">{channel.title}</h1>

          {channel.customUrl && (
            <p className="yousium-channel-handle">{channel.customUrl}</p>
          )}

          <div className="yousium-channel-metrics">
            <span className="yousium-channel-metric">
              <Users size={15} /> {compact(channel.subscriberCount)} подписчиков
            </span>
            <span className="yousium-channel-metric">
              <Play size={15} /> {compact(channel.videoCount)} видео
            </span>
            <span className="yousium-channel-metric">
              <Eye size={15} /> {compact(channel.viewCount)} просмотров
            </span>
          </div>

          {(channel.publishedAt || channel.country) && (
            <p className="yousium-channel-meta">
              {channel.publishedAt
                ? `На YouTube с ${new Date(
                    channel.publishedAt,
                  ).toLocaleDateString("ru-RU", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}`
                : ""}
              {channel.publishedAt && channel.country ? " · " : ""}
              {channel.country ? `Страна: ${channel.country}` : ""}
            </p>
          )}

          <div className="yousium-channel-actions">
            {!status ? (
              <button
                type="button"
                className="yousium-channel-primary-button yousium-channel-action-button"
                onClick={subscribe}
                disabled={busy}
              >
                Подписаться
              </button>
            ) : (
              <>
                {status === "watching" ? (
                  <button
                    type="button"
                    className={`yousium-channel-secondary-button ${
                      markedCount === 0 ? "yousium-channel-muted-action" : ""
                    }`}
                    onClick={() => changeStatus("stopped")}
                    disabled={busy}
                    title="Перестал смотреть"
                  >
                    <PauseCircle size={16} /> Перестал
                  </button>
                ) : (
                  <button
                    type="button"
                    className="yousium-channel-primary-button"
                    onClick={() => changeStatus("watching")}
                    disabled={busy}
                  >
                    Снова смотрю
                  </button>
                )}

                <button
                  type="button"
                  className={`yousium-channel-secondary-button ${
                    markedCount > 0 ? "yousium-channel-muted-action" : ""
                  }`}
                  onClick={unsubscribe}
                  disabled={busy}
                >
                  <Trash2 size={16} /> Отписаться
                </button>
              </>
            )}

            <button
              type="button"
              className={`yousium-channel-secondary-button ${
                allVideosMarked ? "yousium-channel-muted-action" : ""
              }`}
              onClick={markAllChannel}
              disabled={busy}
            >
              <Check size={16} /> Отметить всё
            </button>

            {markedCount > 0 && (
              <button
                type="button"
                className="yousium-channel-secondary-button"
                onClick={unmarkAllChannel}
                disabled={busy}
              >
                <Trash2 size={16} /> Снять все
              </button>
            )}

            <a
              className="yousium-channel-youtube-button"
              href={`https://www.youtube.com/channel/${encodeURIComponent(channel.channelId)}`}
              target="_blank"
              rel="noreferrer"
            >
              YouTube
            </a>
          </div>

          {status && (
            <p className="yousium-channel-meta">
              Статус: {status === "stopped" ? "Перестал смотреть" : "Смотрю"}
              {" · "}Отмечено роликов: {markedCount}
            </p>
          )}
        </div>
      </section>

      {channel.description && (
        <section className="yousium-channel-description-panel">
          <h2 className="yousium-channel-description-title">О канале</h2>
          <p className="yousium-channel-description-text">
            {channel.description}
          </p>
        </section>
      )}

      <section className="yousium-channel-videos-section">
        <div className="yousium-channel-section-heading">
          <h2 className="yousium-channel-section-title">Видео канала</h2>
        </div>

        {months.length ? (
          <div className="yousium-channel-month-list">
            {visibleMonths.map(([month, items]) => {
              const monthMarkedCount = items.filter((video) =>
                markedIds.has(video.videoId),
              ).length;

              const allMonthMarked =
                items.length > 0 && monthMarkedCount === items.length;

              return (
                <div className="yousium-channel-month-item" key={month}>
                  <details className="yousium-channel-month-group">
                    <summary className="yousium-channel-month-summary">
                      <span className="yousium-channel-month-title">
                        <CalendarDays
                          size={18}
                          className="yousium-channel-month-icon"
                        />
                        {month}
                      </span>

                      <div className="yousium-channel-month-summary-actions">
                        <button
                          type="button"
                          className={`yousium-channel-month-mark ${
                            allMonthMarked
                              ? "yousium-channel-month-mark-complete"
                              : ""
                          }`}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            markVideos(
                              items.map((video) => video.videoId),
                              !allMonthMarked,
                            );
                          }}
                          disabled={busy}
                        >
                          <Check size={14} />
                          {allMonthMarked ? "Снять" : "Отметить"}
                        </button>
                        <span className="yousium-channel-month-count">
                          {monthMarkedCount}/{items.length}
                        </span>
                        <ChevronDown
                          className="yousium-channel-month-chevron"
                          size={18}
                        />
                      </div>
                    </summary>

                    <div className="yousium-channel-video-list">
                      {items.map((video) => (
                        <article
                          className={`yousium-channel-video-row${
                            markedIds.has(video.videoId)
                              ? " yousium-channel-video-marked"
                              : ""
                          }`}
                          key={video.videoId}
                        >
                          <a
                            className="yousium-channel-video-thumb-wrap"
                            href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <img
                              className="yousium-channel-video-thumb-img"
                              src={
                                video.thumbnailUrl || "/icons/yousium-icon.png"
                              }
                              alt=""
                              loading="lazy"
                            />

                            {video.durationSeconds > 0 && (
                              <span className="yousium-channel-video-thumb-duration">
                                {durationLabel(video.durationSeconds)}
                              </span>
                            )}
                          </a>

                          <div className="yousium-channel-video-info">
                            <a
                              href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="yousium-channel-video-title"
                            >
                              {video.title}
                            </a>

                            <p className="yousium-channel-video-meta">
                              {video.publishedAt
                                ? new Date(
                                    video.publishedAt,
                                  ).toLocaleDateString("ru-RU", {
                                    day: "numeric",
                                    month: "long",
                                    year: "numeric",
                                  })
                                : "Дата неизвестна"}

                              {video.viewCount != null
                                ? ` · ${compact(video.viewCount)} просмотров`
                                : ""}
                            </p>
                          </div>

                          <button
                            type="button"
                            className={`yousium-channel-video-mark${
                              markedIds.has(video.videoId)
                                ? " yousium-channel-video-mark-active"
                                : ""
                            }`}
                            onClick={() =>
                              markVideos(
                                [video.videoId],
                                !markedIds.has(video.videoId),
                              )
                            }
                            disabled={busy}
                            aria-label={
                              markedIds.has(video.videoId)
                                ? "Снять отметку"
                                : "Отметить ролик"
                            }
                            title={
                              markedIds.has(video.videoId)
                                ? "Снять отметку"
                                : "Отметить ролик"
                            }
                          >
                            <Check size={17} />
                          </button>
                        </article>
                      ))}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="yousium-channel-empty-state">
            У канала пока нет доступных видео.
          </div>
        )}

        {(hasMoreMonths || nextPageToken) && (
          <button
            type="button"
            className="yousium-channel-load-more"
            onClick={async () => {
              if (hasMoreMonths) {
                setVisibleMonthCount((count) => count + MONTHS_PER_PAGE);
                return;
              }

              await loadMore();

              setVisibleMonthCount((count) => count + MONTHS_PER_PAGE);
            }}
            disabled={busy}
          >
            {busy ? "Загружаем…" : "Показать ещё"}
          </button>
        )}
      </section>
    </div>
  );
}
