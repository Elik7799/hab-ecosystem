
import { createElement } from 'react'
import toast from 'react-hot-toast'

function show(message, type = 'info') {
  const mark = type === 'success' ? '✓' : type === 'error' ? '!' : 'i'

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
          mark
        ),
        createElement('span', null, message)
      ),
    { duration: 3500 }
  )
}

export const showSuccess = (message) => show(message, 'success')
export const showError = (message) => show(message, 'error')
export const showInfo = (message) => show(message, 'info')
