
import { Routes, Route, useLocation } from "react-router-dom";

import "./YousiumApp.css";

import YousiumHome from "./pages/YousiumHome";
import "./pages/YousiumHome.css";

import YousiumWatching from "./pages/YousiumWatching";
import "./pages/YousiumWatching.css";

import YousiumChannel from "./pages/YousiumChannel";
import "./pages/YousiumChannel.css";

function YousiumContent() {
  const location = useLocation();
  const path = location.pathname;

  const isHome = path === "/yousium" || path === "/yousium/";
  const isWatching = path === "/yousium/watching";

  const channelMatch = path.match(/^\/yousium\/channel\/([^/]+)\/?$/);
  const channelId = channelMatch
    ? decodeURIComponent(channelMatch[1])
    : null;

  return (
    <>
      <div style={{ display: isHome ? "block" : "none" }}>
        <YousiumHome hidden={!isHome} />
      </div>

      <div style={{ display: isWatching ? "block" : "none" }}>
        <YousiumWatching hidden={!isWatching} />
      </div>

      {channelId && <YousiumChannel channelId={channelId} />}
    </>
  );
}

export default function YousiumApp() {
  return (
    <div className="global-app">
      <Routes>
        <Route path="*" element={<YousiumContent />} />
      </Routes>
    </div>
  );
}
