import { useCallback, useEffect, useState } from 'react'

/**
 * Keeps a single-page route in the URL hash so the browser back/forward
 * buttons and shareable links work. Unknown hashes fall back to `fallback`.
 */
export function useHashRoute<T extends string>(
  fallback: T,
  valid: readonly T[],
): readonly [T, (next: T) => void] {
  const parse = (): T => {
    const hash = window.location.hash.replace(/^#\/?/, '')
    return (valid as readonly string[]).includes(hash) ? (hash as T) : fallback
  }

  const [route, setRoute] = useState<T>(parse)

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', `#/${fallback}`)
    }
    const onHashChange = () => setRoute(parse())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
    // `valid`/`fallback` are constant for the app's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const navigate = useCallback((next: T) => {
    const target = `#/${next}`
    if (window.location.hash !== target) window.location.hash = target
    setRoute(next)
  }, [])

  return [route, navigate] as const
}
