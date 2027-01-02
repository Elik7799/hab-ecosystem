
import { Routes, Route, Navigate } from "react-router-dom";

import LMSiumSchedule from "./pages/LMSiumSchedule";
import "./pages/LMSiumSchedule.css";

import LMSiumTasks from "./pages/LMSiumTasks";
import "./pages/LMSiumTasks.css";

import "./LMSiumApp.css";

export default function LMSiumApp() {
  return (
    <div className="global-app">
      <Routes>
        <Route index element={<LMSiumSchedule />} />

        <Route path="tasks" element={<LMSiumTasks />} />

        <Route
          path="*"
          element={<Navigate to="/lmsium" replace />}
        />
      </Routes>
    </div>
  );
}
