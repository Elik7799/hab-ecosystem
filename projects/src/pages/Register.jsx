
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { registerRequest } from "../api/client";
import { showSuccess, showError } from "../utils/Toast";

export default function Register() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [name]: "",
    }));

    setServerError("");
  };

  const validate = () => {
    const newErrors = {};

    if (!formData.name.trim()) {
      newErrors.name = "Введите ник";
    } else if (formData.name.trim().length < 3) {
      newErrors.name = "Ник должен быть минимум 3 символа";
    } else if (!/^[a-zA-Z0-9_]+$/.test(formData.name.trim())) {
      newErrors.name = "Только латиница, цифры и _";
    }

    if (!formData.email.trim()) {
      newErrors.email = "Введите email";
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())
    ) {
      newErrors.email = "Некорректный email";
    }

    if (!formData.password) {
      newErrors.password = "Введите пароль";
    } else if (formData.password.length < 6) {
      newErrors.password = "Пароль должен быть минимум 6 символов";
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = "Пароли не совпадают";
    }

    return newErrors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const newErrors = validate();

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setLoading(true);
    setServerError("");

    try {
      await registerRequest(
        formData.name.trim(),
        formData.email.trim(),
        formData.password,
      );

      showSuccess("Аккаунт создан! Войдите.");

      navigate("/login", { replace: true });
    } catch (err) {
      const message =
        err.message === "Failed to fetch"
          ? "Не удалось подключиться к серверу"
          : err.message || "Ошибка регистрации";

      setServerError(message);
      showError(message);

      console.error("Registration error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="global-app">
      <form
        className="register-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="register-title-block">
          <span className="register-title">Регистрация</span>
          <span className="register-subtitle">
            Создайте общий аккаунт HAB
          </span>
        </div>

        <label className="register-row">
          <span className="register-row-txt">Ник</span>
          <input
            className="register-row-inp"
            name="name"
            type="text"
            autoComplete="username"
            placeholder="elik"
            value={formData.name}
            onChange={handleChange}
            required
          />
          {errors.name && (
            <small className="register-error">{errors.name}</small>
          )}
        </label>

        <label className="register-row">
          <span className="register-row-txt">Электронная почта</span>
          <input
            className="register-row-inp"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={formData.email}
            onChange={handleChange}
            required
          />
          {errors.email && (
            <small className="register-error">{errors.email}</small>
          )}
        </label>

        <label className="register-row">
          <span className="register-row-txt">Пароль</span>
          <input
            className="register-row-inp"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Минимум 6 символов"
            value={formData.password}
            onChange={handleChange}
            required
          />
          {errors.password && (
            <small className="register-error">{errors.password}</small>
          )}
        </label>

        <label className="register-row">
          <span className="register-row-txt">Повторите пароль</span>
          <input
            className="register-row-inp"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Повторите пароль"
            value={formData.confirmPassword}
            onChange={handleChange}
            required
          />
          {errors.confirmPassword && (
            <small className="register-error">
              {errors.confirmPassword}
            </small>
          )}
        </label>

        {serverError && (
          <p className="register-error">{serverError}</p>
        )}

        <button
          className="register-btn"
          type="submit"
          disabled={loading}
        >
          {loading ? "Создаём аккаунт…" : "Зарегистрироваться"}
        </button>

        <p className="register-switch">
          Уже есть аккаунт?{" "}
          <Link to="/login" className="register-switch-link">
            Войти
          </Link>
        </p>
      </form>
    </div>
  );
}
