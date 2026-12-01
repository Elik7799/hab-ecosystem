import toast from 'react-hot-toast'

function show(message, type) {
  return toast.custom((t) => (
    <div className={`yousium-toast yousium-toast-${type} ${t.visible ? 'is-visible' : ''}`}>
      <span className="yousium-toast-mark">
        {type === 'success' ? '✓' : '!'}
      </span>
      <span>{message}</span>
    </div>
  ), { duration: 3200 })
}

export const showSuccess = (message) => show(message, 'success')
export const showError = (message) => show(message, 'error')