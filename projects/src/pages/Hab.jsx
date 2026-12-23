import { useNavigate } from 'react-router-dom'
import { PROJECTS } from '../projects'
import './Hab.css'
import './HabMobile.css'

function Hab() {
  const navigate = useNavigate()

  return (
    <div className="global-app">
      <div className='hab-main'>
        {PROJECTS.map((project) => (
          <div
            key={project.id}
            className={project.disabled ? 'hab-card-disabled' : 'hab-card'}
            onClick={() => {
              if (!project.disabled && project.path) {
                navigate(project.path)
              }
            }}
          >
            <div className="hab-card-icon">{project.icon}</div>
            <div>
              <div className='hab-card-title'>{project.title}</div>
              <div className='hab-card-description'>{project.description}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default Hab