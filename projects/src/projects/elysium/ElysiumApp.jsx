
import { Routes, Route } from "react-router-dom";

import "./components/ElysiumCardImage.css";
import "./components/ElysiumSkeleton.css";

import ElysiumDroppedSeries from "./pages/ElysiumDroppedSeries";
import "./pages/ElysiumDroppedSeries.css";

import ElysiumFriends from "./pages/ElysiumFriends";
import "./pages/ElysiumFriends.css";

import ElysiumImport from "./pages/ElysiumImport";
import "./pages/ElysiumImport.css";

import ElysiumMain from "./pages/ElysiumMain";
import "./pages/ElysiumMain.css";

import ElysiumMatch from "./pages/ElysiumMatch";
import "./pages/ElysiumMatch.css";

import ElysiumMovieDetail from "./pages/ElysiumMovieDetail";
import "./pages/ElysiumMovieDetail.css";

import ElysiumMyMovies from "./pages/ElysiumMyMovies";
import "./pages/ElysiumMyMovies.css";

import ElysiumMySeries from "./pages/ElysiumMySeries";
import "./pages/ElysiumMySeries.css";

import ElysiumMySeriesPlanned from "./pages/ElysiumMySeriesPlanned";
import "./pages/ElysiumMySeriesPlanned.css";

import ElysiumProfile from "./pages/ElysiumProfile";
import "./pages/ElysiumProfile.css";

function ElysiumApp() {
  return (
    <div className="elysium-app-wrapper">
      <main className="elysium-app-main">
        <div className="global-app">
          <Routes>
            <Route index element={<ElysiumMain />} />

            <Route
              path="movie/:id"
              element={<ElysiumMovieDetail dbType="FILM" />}
            />

            <Route
              path="serial/:id"
              element={<ElysiumMovieDetail dbType="TV_SERIES" />}
            />

            <Route path="friends" element={<ElysiumFriends />} />

            <Route path="match" element={<ElysiumMatch />} />

            <Route path="profile" element={<ElysiumProfile />} />

            <Route path="profile/:id" element={<ElysiumProfile />} />

            <Route path="my-series" element={<ElysiumMySeries />} />

            <Route path="import" element={<ElysiumImport />} />

            <Route path="my-movies" element={<ElysiumMyMovies />} />

            <Route
              path="dropped-series"
              element={<ElysiumDroppedSeries />}
            />

            <Route
              path="planned-series"
              element={<ElysiumMySeriesPlanned />}
            />
          </Routes>
        </div>
      </main>
    </div>
  );
}

export default ElysiumApp;
