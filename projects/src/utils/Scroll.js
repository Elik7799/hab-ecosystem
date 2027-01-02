// projects/src/projects/utils/scroll.js

import { useEffect, useLayoutEffect, useRef } from "react";

export function getScrollY(selector) {
  if (selector) {
    return document.querySelector(selector)?.scrollTop || 0;
  }

  const candidates = [
    window.scrollY || 0,
    window.pageYOffset || 0,
    document.documentElement?.scrollTop || 0,
    document.body?.scrollTop || 0,
  ];

  const main = document.querySelector(".elysium-app-main");
  if (main) candidates.push(main.scrollTop || 0);

  const wrapper = document.querySelector(".elysium-app-wrapper");
  if (wrapper) candidates.push(wrapper.scrollTop || 0);

  return Math.max(...candidates);
}

export function setScrollY(y, selector) {
  if (selector) {
    const scroller = document.querySelector(selector);

    if (scroller) {
      scroller.scrollTo({ top: y, left: 0, behavior: "instant" });
    }

    return;
  }

  window.scrollTo(0, y);

  if (document.documentElement) {
    document.documentElement.scrollTop = y;
  }

  if (document.body) {
    document.body.scrollTop = y;
  }

  const main = document.querySelector(".elysium-app-main");
  if (main) main.scrollTop = y;

  const wrapper = document.querySelector(".elysium-app-wrapper");
  if (wrapper) wrapper.scrollTop = y;
}

export function scrollToTop(selector) {
  setScrollY(0, selector);
}

export function useScrollRestore(
  key,
  ready = true,
  {
    selector,
    enabled = true,
    restoreKey = key,
  } = {},
) {
  const restoredFor = useRef(null);

  // Сохраняем позицию при прокрутке.
  useEffect(() => {
    if (!key || !enabled) return undefined;

    const scroller = selector
      ? document.querySelector(selector)
      : window;

    if (!scroller) return undefined;

    const save = () => {
      sessionStorage.setItem(key, String(getScrollY(selector)));
    };

    scroller.addEventListener(
      "scroll",
      save,
      selector ? { passive: true } : { passive: true, capture: true },
    );

    const handlePageHide = () => save();

    window.addEventListener("pagehide", handlePageHide);

    return () => {
      scroller.removeEventListener(
        "scroll",
        save,
        selector ? undefined : { capture: true },
      );

      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [key, selector, enabled]);

  // Восстанавливаем позицию после готовности страницы.
  useLayoutEffect(() => {
    if (!key || !ready || !enabled) return undefined;
    if (restoredFor.current === restoreKey) return undefined;

    restoredFor.current = restoreKey;

    const saved = Number(sessionStorage.getItem(key) || 0);
    if (saved <= 0) return undefined;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 40;
    let timer;

    const restore = () => {
      if (cancelled) return;

      setScrollY(saved, selector);

      if (getScrollY(selector) < saved - 2 && attempts < maxAttempts) {
        attempts += 1;
        timer = setTimeout(restore, 40);
      }
    };

    restore();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [key, ready, selector, enabled, restoreKey]);
}