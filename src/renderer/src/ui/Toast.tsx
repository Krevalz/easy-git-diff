import { useEffect } from 'react'
import { Icon } from './Icon'
import './Toast.css'

/** A brief confirmation at the bottom of the window. */
export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 1800)
    return () => clearTimeout(timer)
  }, [message, onDone])

  return (
    <div className="toast" role="status">
      <Icon name="check" size={14} className="toast__icon" />
      <span className="toast__message">{message}</span>
    </div>
  )
}
