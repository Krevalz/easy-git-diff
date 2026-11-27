import { useEffect, useState } from 'react'

/** `useState` mirrored to localStorage, for small UI preferences. */
export function usePersistentState<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = localStorage.getItem(key)
    return allowed.includes(stored as T) ? (stored as T) : fallback
  })
  useEffect(() => localStorage.setItem(key, value), [key, value])
  return [value, setValue]
}
