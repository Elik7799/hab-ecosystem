import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/ElysiumAuthContext";
import { showSuccess, showError } from "../../../utils/ElysiumToast";

export default function ElysiumLogin() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("https://hab-ecosystem.onrender.com/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Ошибка входа");
        showError(data.error || "Ошибка входа");
        return;
      }

      login(data.token, data.user);
      showSuccess("Добро пожаловать!");
      navigate("/elysium");
    } catch (err) {
      setError("Не удалось подключиться к серверу");
      showError("Не удалось подключиться к серверу");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="elysium-login-main">
      <form className="elysium-login-form" onSubmit={handleSubmit} noValidate>
        <div className="elysium-login-title-block">
          <span className="text-elysium-title">Вход в ElySium</span>
          <span className="text-elysium-subsubtitle">
            Войдите, используя аккаунт HAB
          </span>
        </div>

        <label className="elysium-login-row">
          <span className="elysium-login-row-txt">Электронная почта</span>
          <input
            className="elysium-login-row-inp"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ivan@example.com"
            value={formData.email}
            onChange={handleChange}
            required
          />
        </label>

        <label className="elysium-login-row">
          <span className="elysium-login-row-txt">Пароль</span>
          <input
            className="elysium-login-row-inp"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Ваш пароль"
            value={formData.password}
            onChange={handleChange}
            required
          />
        </label>

        {error && <p className="elysium-login-error">{error}</p>}

        <button className="elysium-login-btn" type="submit" disabled={loading}>
          {loading ? "Входим…" : "Войти"}
        </button>

        <p className="elysium-login-switch">
          Нет аккаунта?{" "}
          <Link to="/elysium/register" className="elysium-login-switch-link">
            Зарегистрироваться
          </Link>
        </p>
      </form>
    </div>
  );
}
