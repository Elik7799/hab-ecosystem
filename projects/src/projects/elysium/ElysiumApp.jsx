import { Routes, Route } from "react-router-dom";

import "./components/ElysiumCardImage.css";
import "./components/ElysiumSkeleton.css";

import ElysiumProtectedRoute from "./components/ElysiumProtectedRoute";
import "./components/ElysiumProtectedRoute.css";

import ElysiumDroppedSeries from "./pages/ElysiumDroppedSeries";
import "./pages/ElysiumDroppedSeries.css";

import ElysiumFriends from "./pages/ElysiumFriends";
import "./pages/ElysiumFriends.css";

import ElysiumImport from "./pages/ElysiumImport";
import "./pages/ElysiumImport.css";

import ElysiumLogin from "./pages/ElysiumLogin";
import "./pages/ElysiumLogin.css";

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

import ElysiumRegister from "./pages/ElysiumRegister";
import "./pages/ElysiumRegister.css";

function ElysiumApp() {
  return (
    <div className="elysium-app-wrapper">
      <main className="elysium-app-main">
        <div className="global-app">
          <Routes>
            <Route path="login" element={<ElysiumLogin />} />
            <Route path="register" element={<ElysiumRegister />} />
            <Route
              index
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMain />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="movie/:id"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMovieDetail dbType="FILM" />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="serial/:id"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMovieDetail dbType="TV_SERIES" />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="friends"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumFriends />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="match"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMatch />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="profile"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumProfile />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="profile/:id"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumProfile />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="my-series"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMySeries />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="import"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumImport />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="my-movies"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMyMovies />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="dropped-series"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumDroppedSeries />
                </ElysiumProtectedRoute>
              }
            />
            <Route
              path="planned-series"
              element={
                <ElysiumProtectedRoute>
                  <ElysiumMySeriesPlanned />
                </ElysiumProtectedRoute>
              }
            />
          </Routes>
        </div>
      </main>
    </div>
  );
}

export default ElysiumApp;
