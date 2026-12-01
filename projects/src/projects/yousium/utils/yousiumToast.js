
import { createElement } from 'react'
import toast from 'react-hot-toast'

function show(message, type) {
  return toast.custom(
    (t) =>
      createElement(
        'div',
        {
          className: `yousium-toast yousium-toast-${type} ${
            t.visible ? 'is-visible' : ''
          }`,
        },
        createElement(
          'span',
          { className: 'yousium-toast-mark' },
          type === 'success' ? '✓' : '!'
        ),
        createElement('span', null, message)
      ),
    { duration: 3200 }
  )
}

export const showSuccess = (message) => show(message, 'success')
export const showError = (message) => show(message, 'error')
