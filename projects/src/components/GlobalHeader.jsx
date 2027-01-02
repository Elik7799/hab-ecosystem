import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Sun, Moon, LogOut, User, LogIn } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { getPageInfo } from "../projects";
import { useAuth } from "../context/AuthContext";

const HIDE_AFTER = 50;
const SCROLL_THRESHOLD = 5;

function getScrollTop(event) {
  const target = event?.target;

  if (!target || target === document || target === window) {
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  return target.scrollTop || 0;
}

export default function GlobalHeader() {
  const { pathname } = useLocation();
  const { theme, toggleTheme } = useTheme();

  const [hidden, setHidden] = useState(false);
  const lastScrollRef = useRef(0);

  const page = getPageInfo(pathname);

  // При смене страницы всегда показываем шапку
  useEffect(() => {
    setHidden(false);
    lastScrollRef.current = 0;
  }, [pathname]);

  useEffect(() => {
    const handleScroll = (event) => {
      const target = event?.target;

      const isPageScroll =
        !target ||
        target === document ||
        target === window ||
        target === document.scrollingElement;

      if (!isPageScroll) return;

      const top = window.scrollY || document.documentElement.scrollTop || 0;
      const last = lastScrollRef.current;

      if (top <= HIDE_AFTER) {
        setHidden(false);
      } else if (top > last + SCROLL_THRESHOLD) {
        setHidden(true);
      } else if (top < last - SCROLL_THRESHOLD) {
        setHidden(false);
      }

      lastScrollRef.current = top;
    };

    window.addEventListener("scroll", handleScroll, true);

    return () => {
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, []);

  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
  };
  const handleLogin = () => {
    navigate("/login");
  };

  const displayName = user?.name
    ? user.name.length > 18
      ? `${user.name.slice(0, 18)}…`
      : user.name
    : "Пользователь";

  return (
    <div
      className={
        hidden ? "global-header global-header-hidden" : "global-header"
      }
      style={{ "--main-color": page?.color }}
    >
      <div className="global-logo-block">
        <Link to="/" className="global-logo-H" aria-label="На главную">
          H
        </Link>

        <div className="global-logo-txt">{page.title}</div>
      </div>

      <div className="global-right-block">
        {user ? (
          <>
            <div className="global-header-user">
              <User size={18} />
              <span className="global-header-user-name">{displayName}</span>
            </div>

            <button
              type="button"
              className="global-header-logout"
              onClick={handleLogout}
              role="menuitem"
            >
              <LogOut size={17} />
              <span>Выйти</span>
            </button>
          </>
        ) : (
          <>
                        <button
              type="button"
              className="global-header-logout"
              onClick={handleLogin}
              role="menuitem"
            >
              <LogIn size={17} />
              <span>Войти</span>
            </button>
          </>
        )}

        <button
          type="button"
          className="global-theme"
          onClick={toggleTheme}
          title="Сменить тему"
          aria-label="Сменить тему"
        >
          {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
    </div>
  );
}
