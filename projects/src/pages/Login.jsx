
import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { loginRequest } from "../api/client";
import { showSuccess, showError } from "../utils/Toast";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setLoading(true);
    setError("");

    try {
      const data = await loginRequest(
        formData.email,
        formData.password,
      );

      await login(data.accessToken, data.user);

      showSuccess("Добро пожаловать!");

      const destination = location.state?.from;

      // Возвращаем пользователя на страницу, которую он хотел открыть.
      if (
        destination &&
        typeof destination.pathname === "string" &&
        destination.pathname.startsWith("/") &&
        !destination.pathname.startsWith("//")
      ) {
        navigate(
          `${destination.pathname}${destination.search || ""}${destination.hash || ""}`,
          { replace: true },
        );
      } else {
        navigate("/", { replace: true });
      }
    } catch (err) {
      const message =
        err.message === "Failed to fetch"
          ? "Не удалось подключиться к серверу"
          : err.message || "Ошибка входа";

      setError(message);
      showError(message);

      console.error("Login error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="global-app">
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <div className="login-title-block">
          <span className="login-title">Вход в HAB</span>
          <span className="login-subtitle">
            Войдите, используя аккаунт HAB
          </span>
        </div>

        <label className="login-row">
          <span className="login-row-txt">Электронная почта</span>
          <input
            className="login-row-inp"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={formData.email}
            onChange={handleChange}
            required
          />
        </label>

        <label className="login-row">
          <span className="login-row-txt">Пароль</span>
          <input
            className="login-row-inp"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Ваш пароль"
            value={formData.password}
            onChange={handleChange}
            required
          />
        </label>

        {error && <p className="login-error">{error}</p>}

        <button className="login-btn" type="submit" disabled={loading}>
          {loading ? "Входим…" : "Войти"}
        </button>

        <p className="login-switch">
          Нет аккаунта?{" "}
          <Link to="/register" className="login-switch-link">
            Зарегистрироваться
          </Link>
        </p>
      </form>
    </div>
  );
}
