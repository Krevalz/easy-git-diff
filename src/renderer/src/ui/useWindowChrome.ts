import { useEffect } from 'react'
import { api } from '../api'

/**
 * Mirrors window state onto <html> so CSS can adapt the custom title bar:
 * `data-fullscreen` (traffic lights hidden → reclaim their space) and
 * `data-blurred` (dim chrome like native macOS windows do).
 */
export function useWindowChrome(): void {
  useEffect(() => {
    const root = document.documentElement
    const setFlag = (name: string, on: boolean): void => {
      if (on) root.setAttribute(name, '')
      else root.removeAttribute(name)
    }
    const onFocus = (): void => setFlag('data-blurred', false)
    const onBlur = (): void => setFlag('data-blurred', true)

    setFlag('data-blurred', !document.hasFocus())
    void api.invoke('window:is-fullscreen').then((fullscreen) => setFlag('data-fullscreen', fullscreen))
    const unsubscribe = api.on('window:fullscreen-changed', (fullscreen) => setFlag('data-fullscreen', fullscreen))
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      unsubscribe()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])
}
