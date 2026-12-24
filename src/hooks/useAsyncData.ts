/* eslint-disable react-hooks/set-state-in-effect -- This data-fetching hook
   intentionally flips loading/error synchronously when its key changes. */
import { useCallback, useEffect, useRef, useState } from 'react'

export interface AsyncResult<T> {
  data: T | undefined
  loading: boolean
  error: string | null
  reload: () => void
}

/**
 * Runs an async loader and tracks loading/error state, ignoring stale
 * resolutions (the previous per-page `cancelled` flag pattern). The loader is
 * re-run whenever `key` changes; pass a string that encodes the inputs the
 * loader depends on. `errorFallback` is shown when the thrown value is not an
 * `Error` (mirrors `error instanceof Error ? error.message : fallback`).
 */
export function useAsyncData<T>(
  load: () => Promise<T>,
  key: string,
  errorFallback = 'İşlem tamamlanamadı.',
): AsyncResult<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    loadRef
      .current()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : errorFallback)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [key, nonce, errorFallback])

  const reload = useCallback(() => setNonce((value) => value + 1), [])

  return { data, loading, error, reload }
}
