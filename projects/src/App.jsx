
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import { getPageInfo } from "./projects";

import ServerWakeUp from "./components/ServerWakeUp";
import GlobalHeader from "./components/GlobalHeader";
import GlobalFooter from "./components/GlobalFooter";
import DynamicAppIcon from "./components/DynamicAppIcon";
import ProtectedRoute from "./components/ProtectedRoute";

import "./components/GlobalHeader.css";
import "./components/GlobalFooter.css";

import Hab from "./pages/Hab";
import "./pages/Hab.css";
import "./pages/HabMobile.css";

import Login from "./pages/Login";
import "./pages/Login.css";

import Register from "./pages/Register";
import "./pages/Register.css";

import ElysiumApp from "./projects/elysium/ElysiumApp";
import CluedoApp from "./projects/cluedo/CluedoApp";
import BuckshotApp from "./projects/buckshot/BuckshotApp";
import YousiumApp from "./projects/yousium/YousiumApp";
import LMSiumApp from "./projects/lmsium/LMSiumApp";

function App() {
  const location = useLocation();
  const page = getPageInfo(location.pathname);

  return (
    <>
      <ServerWakeUp />
      <DynamicAppIcon />
      <GlobalHeader />

      <Routes>
        {/* Публичные страницы */}
        <Route path="/" element={<Hab />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route path="/buckshot/*" element={<BuckshotApp />} />
        <Route path="/cluedo/*" element={<CluedoApp />} />

        {/* Защищённые приложения */}
        <Route
          path="/elysium/*"
          element={
            <ProtectedRoute>
              <ElysiumApp />
            </ProtectedRoute>
          }
        />

        <Route
          path="/yousium/*"
          element={
            <ProtectedRoute>
              <YousiumApp />
            </ProtectedRoute>
          }
        />

        <Route
          path="/lmsium/*"
          element={
            <ProtectedRoute>
              <LMSiumApp />
            </ProtectedRoute>
          }
        />

        {/* Неизвестные адреса */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <GlobalFooter />

      <Toaster
        position="top-right"
        containerStyle={{
          top: "12px",
          right: "12px",
        }}
        toastOptions={{
          duration: 3000,
          style: {
            background: "#fff",
            color: "#222",
            boxShadow: "0 4px 20px rgba(0, 0, 0, 0.1)",
            borderRadius: "10px",
            padding: "12px 16px",
            fontSize: "14px",
          },
          success: {
            iconTheme: {
              primary: page?.color,
              secondary: "#fff",
            },
          },
          error: {
            iconTheme: {
              primary: page?.color,
              secondary: "#fff",
            },
          },
        }}
      />
    </>
  );
}

export default App;
