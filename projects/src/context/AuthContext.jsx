import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";

import {
  logoutRequest,
  restoreSession,
  apiJson,
} from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const logoutInProgress = useRef(false);
  const authOperation = useRef(0);

  // Устанавливаем пользователя и токен после входа.
  const login = useCallback(async (newToken, newUser) => {
    if (!newToken || !newUser) {
      throw new Error("Некорректные данные авторизации");
    }

    authOperation.current += 1;

    setToken(newToken);
    setUser(newUser);
    setAuthError(null);
    setLoading(false);
  }, []);

  // Выход только из текущей сессии устройства.
  const logout = useCallback(async () => {
    if (logoutInProgress.current) return;

    logoutInProgress.current = true;
    authOperation.current += 1;

    setToken(null);
    setUser(null);
    setAuthError(null);
    setLoading(false);

    try {
      await logoutRequest();
    } catch (error) {
      console.error("Ошибка завершения сессии:", error);
    } finally {
      logoutInProgress.current = false;
    }
  }, []);

  // Восстановление сессии после загрузки приложения.
  const retryRestoreSession = useCallback(async () => {
    const operation = ++authOperation.current;

    setLoading(true);
    setAuthError(null);

    try {
      const session = await restoreSession();

      if (operation !== authOperation.current) return;

      if (session) {
        setToken(session.accessToken);
        setUser(session.user);
      } else {
        setToken(null);
        setUser(null);
      }
    } catch (error) {
      if (operation !== authOperation.current) return;

      console.error("Ошибка восстановления сессии:", error);

      // Не считаем временную ошибку сервера выходом пользователя.
      setAuthError(
        "Не удалось связаться с сервером авторизации. Проверьте соединение и повторите попытку.",
      );
    } finally {
      if (operation === authOperation.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    retryRestoreSession();

    return () => {
      authOperation.current += 1;
    };
  }, [retryRestoreSession]);

  // Синхронизация авторизации между вкладками.
  useEffect(() => {
    let cancelled = false;

    const handleAuthChange = async (event) => {
      const detail = event.detail;

      if (!detail) return;

      if (
        detail.type === "token" &&
        typeof detail.token === "string"
      ) {
        setToken(detail.token);
        setAuthError(null);

        // Локальное событие уже обрабатывается login()
        // или restoreSession(). Повторный /auth/me не нужен.
        if (detail.source !== "broadcast") {
          return;
        }

        // Токен пришёл из другой вкладки.
        const operation = ++authOperation.current;

        try {
          const data = await apiJson("/auth/me");

          if (
            cancelled ||
            operation !== authOperation.current
          ) {
            return;
          }

          if (data.user) {
            setUser(data.user);
          }

          setLoading(false);
        } catch (error) {
          if (
            cancelled ||
            operation !== authOperation.current
          ) {
            return;
          }

          if (error.message === "AUTH_SESSION_EXPIRED") {
            setToken(null);
            setUser(null);
            setAuthError(null);
            setLoading(false);
            return;
          }

          console.error(
            "Ошибка синхронизации пользователя:",
            error,
          );

          setAuthError(
            "Не удалось проверить сессию. Проверьте соединение.",
          );

          setLoading(false);
        }
      }

      if (detail.type === "logout") {
        authOperation.current += 1;

        setToken(null);
        setUser(null);
        setAuthError(null);
        setLoading(false);
      }
    };

    window.addEventListener("hab:auth", handleAuthChange);

    return () => {
      cancelled = true;
      window.removeEventListener("hab:auth", handleAuthChange);
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        authError,
        login,
        logout,
        retryRestoreSession,
        isAuthenticated: Boolean(user && token),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth должен использоваться внутри AuthProvider",
    );
  }

  return context;
}