import { Routes, Route, Navigate } from "react-router-dom";
import ServerWakeUp from "./components/ServerWakeUp";
import GlobalHeader from "./components/GlobalHeader";
import "./components/GlobalHeader.css";
import "./components/GlobalFooter.css";
import Hab from "./pages/Hab";
import ElysiumApp from "./projects/elysium/ElysiumApp";
import CluedoApp from "./projects/cluedo/CluedoApp";
import BuckshotApp from "./projects/buckshot/BuckshotApp";
import DynamicAppIcon from "./components/DynamicAppIcon";
import YousiumApp from "./projects/yousium/YousiumApp";
import LMSiumApp from "./projects/lmsium/LMSiumApp";
import GlobalFooter from "./components/GlobalFooter";

function App() {
  return (
    <>
      <ServerWakeUp />
      <DynamicAppIcon />
      <GlobalHeader />
      <Routes>
        <Route path="/" element={<Hab />} />
        <Route path="/buckshot/*" element={<BuckshotApp />} />
        <Route path="/cluedo/*" element={<CluedoApp />} />
        <Route path="/elysium/*" element={<ElysiumApp />} />
        <Route path="/yousium/*" element={<YousiumApp />} />
        <Route path="/lmsium/*" element={<LMSiumApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <GlobalFooter />
    </>
  );
}

export default App;
