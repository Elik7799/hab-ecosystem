const API_BASE = "/api";

let accessToken = null;
let refreshPromise = null;

const AUTH_CHANNEL_NAME = "hab-auth";
const AUTH_EVENT = "hab:auth";

const authChannel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel(AUTH_CHANNEL_NAME)
    : null;

function notifyAuthChange(detail) {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent(AUTH_EVENT, { detail }),
  );
}

function setAccessToken(token, broadcast = true) {
  accessToken = token || null;

  if (accessToken) {
    notifyAuthChange({
      type: "token",
      token: accessToken,
      source: "local", // ИЗМЕНЕНО
    });
  }

  if (broadcast && authChannel && accessToken) {
    authChannel.postMessage({
      type: "token",
      token: accessToken,
    });
  }
}

function getAccessToken() {
  return accessToken;
}

function clearAccessToken(broadcast = true) {
  accessToken = null;

  if (broadcast && authChannel) {
    authChannel.postMessage({ type: "logout" });
  }

  notifyAuthChange({ type: "logout" });
}

if (authChannel) {
  authChannel.addEventListener("message", (event) => {
    const message = event.data;

    if (!message || typeof message !== "object") return;

    if (
      message.type === "token" &&
      typeof message.token === "string"
    ) {
      accessToken = message.token;

      notifyAuthChange({
        type: "token",
        token: message.token,
        source: "broadcast", // ИЗМЕНЕНО
      });
    }

    if (message.type === "logout") {
      accessToken = null;
      notifyAuthChange({ type: "logout" });
    }
  });
}

function isInternalApiUrl(url) {
  try {
    const parsedUrl = new URL(url, window.location.origin);

    return (
      parsedUrl.origin === window.location.origin &&
      parsedUrl.pathname.startsWith("/api/")
    );
  } catch {
    return false;
  }
}

function createHeaders(options = {}, token = accessToken, url = null) {
  const headers = new Headers(options.headers || {});

  if (token && url && isInternalApiUrl(url)) {
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    headers.delete("Authorization");
  }

  return headers;
}

async function refreshAccessToken(failedToken = accessToken) {
  if (refreshPromise) {
    return refreshPromise;
  }

  const performRefresh = async () => {
    // Другая вкладка могла уже обновить токен.
    if (accessToken && accessToken !== failedToken) {
      return accessToken;
    }

    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.status === 401) {
      throw new Error("AUTH_SESSION_EXPIRED");
    }

    if (!response.ok) {
      throw new Error("AUTH_REFRESH_TEMPORARY_ERROR");
    }

    const data = await response.json();

    if (!data.accessToken) {
      throw new Error("AUTH_REFRESH_INVALID_RESPONSE");
    }

    setAccessToken(data.accessToken);

    return data.accessToken;
  };

  const canUseWebLocks =
    typeof navigator !== "undefined" &&
    navigator.locks &&
    typeof navigator.locks.request === "function";

  refreshPromise = canUseWebLocks
    ? navigator.locks.request("hab-auth-refresh", performRefresh)
    : performRefresh();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function apiFetch(path, options = {}) {
  const url = path.startsWith("http")
    ? path
    : `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;

  const isInternal = isInternalApiUrl(url);

  const makeRequest = (token = accessToken) => {
    return fetch(url, {
      ...options,
      headers: isInternal
        ? createHeaders(options, token, url)
        : new Headers(options.headers || {}),
      credentials: "include",
    });
  };

  const failedToken = accessToken;
  let response = await makeRequest(failedToken);

  if (response.status !== 401 || !isInternal) {
    return response;
  }

  try {
    await refreshAccessToken(failedToken);
  } catch (error) {
    if (error.message === "AUTH_SESSION_EXPIRED") {
      clearAccessToken();
      throw error;
    }

    // Сетевые ошибки и ошибки сервера не означают Logout.
    throw error;
  }

  response = await makeRequest();

  if (response.status === 401) {
    clearAccessToken();
    throw new Error("AUTH_SESSION_EXPIRED");
  }

  return response;
}

async function apiJson(path, options = {}) {
  const response = await apiFetch(path, options);

  let data;

  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    const error = new Error(
      data?.error || `Ошибка запроса (${response.status})`,
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}

async function loginRequest(email, password) {
  const response = await fetch(`${API_BASE}/login`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Ошибка входа");
  }

  if (!data.accessToken || !data.user) {
    throw new Error("Сервер вернул некорректный ответ");
  }

  setAccessToken(data.accessToken);

  return data;
}

async function registerRequest(name, email, password) {
  return apiJson("/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name, email, password }),
  });
}

async function logoutRequest() {
  // Сохраняем токен для запроса до очистки памяти.
  const token = accessToken;

  clearAccessToken();

  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: createHeaders(
        {},
        token,
        `${API_BASE}/auth/logout`,
      ),
    });
  } catch (error) {
    console.error("Logout request error:", error);
    throw error;
  }
}

async function restoreSession() {
  try {
    const token = await refreshAccessToken(null);
    const data = await apiJson("/auth/me");

    if (!data.user) {
      throw new Error("Сервер не вернул пользователя");
    }

    return {
      accessToken: token,
      user: data.user,
    };
  } catch (error) {
    if (error.message === "AUTH_SESSION_EXPIRED") {
      clearAccessToken(false);
      return null;
    }

    // При временной ошибке не утверждаем,
    // что пользователь вышел из системы.
    throw error;
  }
}

export {
  API_BASE,
  apiFetch,
  apiJson,
  loginRequest,
  registerRequest,
  logoutRequest,
  restoreSession,
  setAccessToken,
  getAccessToken,
  clearAccessToken,
};