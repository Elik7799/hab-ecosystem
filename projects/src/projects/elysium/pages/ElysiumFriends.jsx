import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { useSocket } from "../context/ElysiumSocketContext";
import { showSuccess, showError } from "../../../utils/ElysiumToast";
import { useScrollRestore } from "../../../utils/ElysiumScroll";

const API_URL_BACKEND = "https://hab-ecosystem.onrender.com/api";

let cachedSearch = {
  searchName: "",
  searchResult: null,
};

export default function ElysiumFriends() {
  const { token, user: currentUser } = useAuth();
  const { socket, onlineUsers } = useSocket();

  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState([]);

  // Инициализируем из модульного кэша (переживает route-переходы)
  const [searchName, setSearchName] = useState(cachedSearch.searchName);
  const [searchResult, setSearchResult] = useState(cachedSearch.searchResult);

  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useScrollRestore("friends-scroll-y", !loading);

  // Синхронизируем локальный стейт с модульным кэшем
  useEffect(() => {
    cachedSearch.searchName = searchName;
  }, [searchName]);

  useEffect(() => {
    cachedSearch.searchResult = searchResult;
  }, [searchResult]);

  const loadFriends = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL_BACKEND}/friends`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setFriends(data.friends || []);
      setRequests(data.requests || []);
    } catch (err) {
      console.error(err);
      setError("Не удалось загрузить друзей");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    if (!socket) return;
    const handleUpdate = () => loadFriends();
    socket.on("friends:updated", handleUpdate);
    return () => socket.off("friends:updated", handleUpdate);
  }, [socket, loadFriends]);

  const handleSearch = async (e) => {
    e.preventDefault();
    setSearchError("");
    setSearchResult(null);

    if (!searchName.trim()) {
      setSearchError("Введите ник");
      return;
    }

    setSearching(true);
    try {
      const res = await fetch(
        `${API_URL_BACKEND}/users/search?name=${encodeURIComponent(searchName)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await res.json();

      if (!res.ok) {
        setSearchError(data.error || "Пользователь не найден");
        return;
      }
      setSearchResult(data);
    } catch (err) {
      setSearchError("Ошибка поиска");
      console.error(err);
    } finally {
      setSearching(false);
    }
  };

  const handleAddFriend = async (user) => {
    try {
      const res = await fetch(`${API_URL_BACKEND}/friends`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ friendId: user.id }),
      });

      const data = await res.json();
      if (!res.ok) {
        showError(data.error || "Ошибка отправки");
        return;
      }

      // Сбрасываем поиск (и локальный стейт, и модульный кэш)
      setSearchResult(null);
      setSearchName("");
      setSearchError("");
      cachedSearch.searchName = "";
      cachedSearch.searchResult = null;

      showSuccess("Заявка отправлена!");
    } catch (err) {
      console.error(err);
      showError("Ошибка отправки");
    }
  };

  const handleAccept = async (request) => {
    try {
      const res = await fetch(
        `${API_URL_BACKEND}/friends/${request.friendship_id}`,
        { method: "PATCH", headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error("Ошибка");
      showSuccess("Заявка принята");
      loadFriends();
    } catch (err) {
      console.error(err);
      showError("Ошибка");
    }
  };

  const handleDecline = async (request) => {
    try {
      const res = await fetch(
        `${API_URL_BACKEND}/friends/${request.friendship_id}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error("Ошибка");
      showSuccess("Заявка отклонена");
      loadFriends();
    } catch (err) {
      console.error(err);
      showError("Ошибка");
    }
  };

  const handleRemove = async (friend) => {
    if (!confirm("Удалить из друзей?")) return;
    try {
      const res = await fetch(
        `${API_URL_BACKEND}/friends/${friend.friendship_id}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error("Ошибка");
      showSuccess("Удалено из друзей");
      loadFriends();
    } catch (err) {
      console.error(err);
      showError("Ошибка");
    }
  };

  const isOnline = (userId) => onlineUsers.includes(userId);

  if (loading) {
    return (
      <div className="elysium-friends-body">
        <p className="elysium-friends-empty">Загрузка...</p>
      </div>
    );
  }

  return (
    <div className="elysium-friends-body">
      <span className="text-elysium-title">Друзья</span>
      {error && <p className="elysium-friends-error">{error}</p>}

      <div className="elysium-friends-search">
        <span className="text-elysium-subtitle">Найти друзей</span>
        <form className="elysium-friends-searchform" onSubmit={handleSearch}>
          <input
            type="text"
            className="elysium-friends-searchinput"
            placeholder="Введите ник пользователя..."
            value={searchName}
            onChange={(e) => setSearchName(e.target.value)}
          />
          <button
            type="submit"
            className="elysium-friends-searchbtn"
            disabled={searching}
          >
            {searching ? "Поиск..." : "Найти"}
          </button>
        </form>

        {searchError && <p className="elysium-friends-error">{searchError}</p>}

        {searchResult && (
          <div className="elysium-friends-card">
            <div className="elysium-friends-info">
              <Link
                to={`/elysium/profile/${searchResult.id}`}
                className="elysium-friends-name-link"
              >
                @{searchResult.name}
              </Link>
              {isOnline(searchResult.id) && (
                <span className="elysium-friends-online-dot" title="Онлайн" />
              )}
            </div>
            <button
              className="elysium-friends-action elysium-friends-actionprimary"
              onClick={() => handleAddFriend(searchResult)}
            >
              Добавить
            </button>
          </div>
        )}
      </div>

      {requests.length > 0 && (
        <div className="elysium-friends-section">
          <span className="text-elysium-subtitle">
            Заявки{" "}
            <span className="elysium-friends-count">{requests.length}</span>
          </span>
          <div className="elysium-friends-list">
            {requests.map((request) => (
              <div key={request.friendship_id} className="elysium-friends-card">
                <div className="elysium-friends-info">
                  <Link
                    to={`/elysium/profile/${request.id}`}
                    className="elysium-friends-name-link"
                  >
                    @{request.name}
                  </Link>
                  {isOnline(request.id) && (
                    <span
                      className="elysium-friends-online-dot"
                      title="Онлайн"
                    />
                  )}
                </div>
                <div className="elysium-friends-actions">
                  <button
                    className="elysium-friends-actionprimary"
                    onClick={() => handleAccept(request)}
                  >
                    Принять
                  </button>
                  <button
                    className="elysium-friends-actionsecondary"
                    onClick={() => handleDecline(request)}
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="elysium-friends-section">
        <span className="text-elysium-subtitle">
          Мои друзья{" "}
          <span className="elysium-friends-count">{friends.length}</span>
        </span>

        {friends.length === 0 ? (
          <p className="elysium-friends-empty">
            У вас пока нет друзей. Найдите их по нику выше.
          </p>
        ) : (
          <div className="elysium-friends-list">
            {friends.map((friend) => (
              <div key={friend.friendship_id} className="elysium-friends-card">
                <div className="elysium-friends-info">
                  <Link
                    to={`/elysium/profile/${friend.id}`}
                    className="elysium-friends-name-link"
                  >
                    @{friend.name}
                  </Link>
                  {isOnline(friend.id) && (
                    <span
                      className="elysium-friends-online-dot"
                      title="Онлайн"
                    />
                  )}
                </div>
                <button
                  className="elysium-friends-actiondanger"
                  onClick={() => handleRemove(friend)}
                >
                  Удалить
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
