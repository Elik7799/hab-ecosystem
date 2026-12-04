import { Routes, Route, Navigate } from 'react-router-dom'
import Hab from './pages/Hab'
import ElysiumApp from './projects/elysium/ElysiumApp'
import CluedoApp from './projects/cluedo/CluedoApp'
import BuckshotApp from './projects/buckshot/BuckshotApp'
import YousiumApp from './projects/yousium/YousiumApp'
import DynamicAppIcon from './components/DynamicAppIcon'
import SafeArea from './components/SafeArea'

function App() {
  return (
    <SafeArea>
      <DynamicAppIcon />
      <Routes>
        <Route path="/" element={<Hab />} />
        <Route path="/buckshot/*" element={<BuckshotApp />} />
        <Route path="/cluedo/*" element={<CluedoApp />} />
        <Route path="/elysium/*" element={<ElysiumApp />} />
        <Route path="/yousium/*" element={<YousiumApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SafeArea>
  )
}

export default App