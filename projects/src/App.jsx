import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import GlobalHeader from './components/GlobalHeader'
import './components/GlobalHeader.css'
import Hab from './pages/Hab'
import ElysiumApp from './projects/elysium/ElysiumApp'
import CluedoApp from './projects/cluedo/CluedoApp'
import BuckshotApp from './projects/buckshot/BuckshotApp'
import DynamicAppIcon from './components/DynamicAppIcon'
import YousiumApp from './projects/yousium/YousiumApp'

function App() {
  return (
    <>
      <DynamicAppIcon />
      <GlobalHeader />
      <Routes>
        <Route path="/" element={<Hab />} />
        <Route path="/buckshot/*" element={<BuckshotApp />} />
        <Route path="/cluedo/*" element={<CluedoApp />} />
        <Route path="/elysium/*" element={<ElysiumApp />} />
        <Route path="/yousium/*" element={<YousiumApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default App
