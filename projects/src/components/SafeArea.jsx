
import './safe-area.css'

function SafeArea({ children }) {
  return (
    <div className="app-shell">
      {children}
    </div>
  )
}

export default SafeArea
