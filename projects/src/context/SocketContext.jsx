
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
} from "react";

import { io } from "socket.io-client";

import { useAuth } from "./AuthContext";
import { apiFetch } from "../api/client";

const SocketContext = createContext(null);

const SOCKET_URL = "https://hab-ecosystem.onrender.com";

export function SocketProvider({ children }) {
  const { token, user, logout, loading } = useAuth();

  const [socket, setSocket] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);

  const socketRef = useRef(null);

  useEffect(() => {
    if (loading || !token || !user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      setSocket(null);
      setOnlineUsers([]);

      return;
    }

    let refreshingSocketAuth = false;
    let disposed = false;

    const newSocket = io(SOCKET_URL, {
      auth: {
        token,
      },
      transports: ["websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
    });

    socketRef.current = newSocket;

    setSocket(newSocket);
    setOnlineUsers([]);

    newSocket.on("connect", () => {
      console.log("🟢 Socket подключён");
      refreshingSocketAuth = false;
    });

    newSocket.on("disconnect", () => {
      console.log("🔴 Socket отключён");
    });

    newSocket.on("connect_error", async (error) => {
      console.error("Socket connection error:", error.message);

      if (disposed || socketRef.current !== newSocket) {
        return;
      }

      const errorCode = error.data?.code;

      const isAuthError = [
        "AUTH_TOKEN_MISSING",
        "AUTH_TOKEN_EXPIRED",
        "AUTH_TOKEN_INVALID",
        "AUTH_SESSION_REVOKED",
      ].includes(errorCode);

      if (!isAuthError || refreshingSocketAuth) {
        return;
      }

      refreshingSocketAuth = true;

      try {
        // API-клиент самостоятельно обновляет access token,
        // если сервер вернул 401.
        await apiFetch("/auth/me");
      } catch (refreshError) {
        console.error(
          "Не удалось восстановить авторизацию Socket:",
          refreshError,
        );

        if (
          !disposed &&
          socketRef.current === newSocket &&
          refreshError.message === "AUTH_SESSION_EXPIRED"
        ) {
          await logout();
        }
      } finally {
        refreshingSocketAuth = false;
      }
    });

    newSocket.on("online_users", (users) => {
      if (socketRef.current !== newSocket) return;

      setOnlineUsers(users);
    });

    newSocket.on("user_online", ({ userId }) => {
      if (socketRef.current !== newSocket) return;

      setOnlineUsers((prev) =>
        prev.includes(userId) ? prev : [...prev, userId],
      );
    });

    newSocket.on("user_offline", ({ userId }) => {
      if (socketRef.current !== newSocket) return;

      setOnlineUsers((prev) =>
        prev.filter((id) => id !== userId),
      );
    });

    newSocket.on("auth:revoked", () => {
      if (socketRef.current !== newSocket) return;

      newSocket.disconnect();
      socketRef.current = null;

      setSocket(null);
      setOnlineUsers([]);

      logout();
    });

    return () => {
      disposed = true;
      newSocket.disconnect();

      if (socketRef.current === newSocket) {
        socketRef.current = null;
      }
    };
  }, [token, user, loading, logout]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        onlineUsers,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);

  if (!context) {
    throw new Error(
      "useSocket должен использоваться внутри SocketProvider",
    );
  }

  return context;
}
