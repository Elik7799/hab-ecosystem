import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { showSuccess, showError } from "../../../utils/ElysiumToast";

export default function ElysiumRegister() {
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
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
    setServerError("");
  };

  const validate = () => {
    const newErrors = {};

    if (!formData.name.trim()) {
      newErrors.name = "Введите ник";
    } else if (formData.name.length < 3) {
      newErrors.name = "Ник должен быть минимум 3 символа";
    } else if (!/^[a-zA-Z0-9_]+$/.test(formData.name)) {
      newErrors.name = "Только латиница, цифры и _";
    }

    if (!formData.email.trim()) {
      newErrors.email = "Введите email";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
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
      const res = await fetch(
        "https://hab-ecosystem.onrender.com/api/register",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: formData.name,
            email: formData.email,
            password: formData.password,
          }),
        },
      );

      const data = await res.json();

      if (!res.ok) {
        setServerError(data.error || "Ошибка регистрации");
        showError(data.error || "Ошибка регистрации");
        return;
      }

      showSuccess("Аккаунт создан! Войдите.");
      navigate("/elysium/login");
    } catch (err) {
      setServerError("Не удалось подключиться к серверу");
      showError("Не удалось подключиться к серверу");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="elysium-register-main">
      <form
        className="elysium-register-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="elysium-register-title-block">
          <span className="text-elysium-title">Регистрация</span>
          <span className="text-elysium-subsubtitle">
            Создайте общий аккаунт HAB
          </span>
        </div>

        <label className="elysium-register-row">
          <span className="elysium-register-row-txt">Ник</span>
          <input
            className="elysium-register-row-inp"
            name="name"
            type="text"
            autoComplete="username"
            placeholder="elik"
            value={formData.name}
            onChange={handleChange}
            required
          />
          {errors.name && (
            <small className="elysium-register-error">{errors.name}</small>
          )}
        </label>
        <label className="elysium-register-row">
          <span className="elysium-register-row-txt">Электронная почта</span>
          <input
            className="elysium-register-row-inp"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={formData.email}
            onChange={handleChange}
            required
          />
          {errors.email && (
            <small className="elysium-register-error">{errors.email}</small>
          )}
        </label>
        <label className="elysium-register-row">
          <span className="elysium-register-row-txt">Пароль</span>
          <input
            className="elysium-register-row-inp"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Минимум 6 символов"
            value={formData.password}
            onChange={handleChange}
            required
          />
          {errors.password && (
            <small className="elysium-register-error">{errors.password}</small>
          )}
        </label>
        <label className="elysium-register-row">
          <span className="elysium-register-row-txt">Повторите пароль</span>
          <input
            className="elysium-register-row-inp"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Повторите пароль"
            value={formData.confirmPassword}
            onChange={handleChange}
            required
          />
          {errors.confirmPassword && (
            <small className="elysium-register-error">
              {errors.confirmPassword}
            </small>
          )}
        </label>

        {serverError && <p className="elysium-register-error">{serverError}</p>}

        <button
          className="elysium-register-btn"
          type="submit"
          disabled={loading}
        >
          {loading ? "Создаём аккаунт…" : "Зарегистрироваться"}
        </button>

        <p className="elysium-register-switch">
          Уже есть аккаунт?{" "}
          <Link to="/elysium/login" className="elysium-register-switch-link">
            Войти
          </Link>
        </p>
      </form>
    </div>
  );
}
