import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../elysium/context/ElysiumAuthContext";
import { showError, showSuccess } from "../utils/yousiumToast";

const API_URL =
  import.meta.env.VITE_API_URL || "https://hab-ecosystem.onrender.com/api";

export default function YousiumRegister() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!authLoading && user) return <Navigate to="/yousium" replace />;

  const handleChange = (event) => {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
    setErrors((current) => ({ ...current, [event.target.name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const next = {};
    if (!form.name.trim()) next.name = "Введите ник";
    else if (form.name.trim().length < 3)
      next.name = "Ник должен содержать минимум 3 символа";
    else if (!/^[a-zA-Z0-9_]+$/.test(form.name.trim()))
      next.name = "Разрешены латинские буквы, цифры и _";

    if (!form.email.trim()) next.email = "Введите email";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      next.email = "Некорректный email";

    if (!form.password) next.password = "Введите пароль";
    else if (form.password.length < 6) next.password = "Минимум 6 символов";

    if (form.password !== form.confirmPassword)
      next.confirmPassword = "Пароли не совпадают";
    return next;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError("");
    try {
      const response = await fetch(`${API_URL}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Ошибка регистрации");

      showSuccess("Аккаунт создан. Теперь войдите.");
      navigate("/yousium/login");
    } catch (err) {
      const message = err.message || "Не удалось подключиться к серверу";
      setServerError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="yousium-register-main">
      <form
        className="yousium-register-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="yousium-register-title-block">
          <p className="yousium-register-title">Регистрация</p>
          <p className="yousium-register-subtitle">
            Создайте общий аккаунт HAB
          </p>
        </div>

        <label className="yousium-register-row">
          <span className="yousium-register-row-txt">Ник</span>
          <input
            className="yousium-register-row-inp"
            name="name"
            type="text"
            autoComplete="username"
            placeholder="elik"
            value={form.name}
            onChange={handleChange}
            required
          />
          {errors.name && (
            <small className="yousium-register-error">{errors.name}</small>
          )}
        </label>
        <label className="yousium-register-row">
          <span className="yousium-register-row-txt">Электронная почта</span>
          <input
            className="yousium-register-row-inp"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={form.email}
            onChange={handleChange}
            required
          />
          {errors.email && (
            <small className="yousium-register-error">{errors.email}</small>
          )}
        </label>
        <label className="yousium-register-row">
          <span className="yousium-register-row-txt">Пароль</span>
          <input
            className="yousium-register-row-inp"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Минимум 6 символов"
            value={form.password}
            onChange={handleChange}
            required
          />
          {errors.password && (
            <small className="yousium-register-error">{errors.password}</small>
          )}
        </label>
        <label className="yousium-register-row">
          <span className="yousium-register-row-txt">Повторите пароль</span>
          <input
            className="yousium-register-row-inp"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Повторите пароль"
            value={form.confirmPassword}
            onChange={handleChange}
            required
          />
          {errors.confirmPassword && (
            <small className="yousium-register-error">
              {errors.confirmPassword}
            </small>
          )}
        </label>

        {serverError && <p className="yousium-register-error">{serverError}</p>}

        <button
          className="yousium-register-btn"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Создаём аккаунт…" : "Зарегистрироваться"}
        </button>

        <p className="yousium-register-switch">
          Уже есть аккаунт?{" "}
          <Link to="/yousium/login" className="yousium-register-switch-link">
            Войти
          </Link>
        </p>
      </form>
    </div>
  );
}
