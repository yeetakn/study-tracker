import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { GoogleSyncConfig, GoogleSyncStatus, GoogleToken } from '../types/google'
import { LOCAL_DATA_CHANGED_EVENT } from '../db/changeBus'
import { deleteSetting, saveSetting } from '../db/database'
import {
  GOOGLE_AUTH_CHANGED_EVENT,
  GOOGLE_BASELINE_KEY,
  GOOGLE_CALENDAR_LINKS_KEY,
  GOOGLE_SYNC_STATUS_EVENT,
  isProtectedSettingKey,
} from '../services/google/constants'
import {
  getGoogleClientId,
  getGoogleClientSecret,
  getGoogleSyncConfig,
  getGoogleSyncStatus,
  saveGoogleClientId,
  saveGoogleClientSecret,
  saveGoogleSyncStatus,
  updateGoogleSyncConfig,
} from '../services/google/config'

interface GoogleSyncContextValue {
  token: GoogleToken | null
  config: GoogleSyncConfig
  status: GoogleSyncStatus
  clientId: string
  clientSecret: string
  initialized: boolean
  syncing: boolean
  connect: (clientId: string, clientSecret?: string) => Promise<void>
  disconnect: () => Promise<void>
  updateConfig: (patch: Partial<GoogleSyncConfig>) => Promise<void>
  syncNow: () => Promise<GoogleSyncStatus>
  reload: () => Promise<void>
}

const defaultValue: GoogleSyncConfig = {
  driveEnabled: true,
  calendarEnabled: true,
  autoEnabled: true,
}

const GoogleSyncContext = createContext<GoogleSyncContextValue | null>(null)

export function GoogleSyncProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<GoogleToken | null>(null)
  const [config, setConfig] = useState<GoogleSyncConfig>(defaultValue)
  const [status, setStatus] = useState<GoogleSyncStatus>({ state: 'disconnected' })
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [initialized, setInitialized] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const tokenRef = useRef<GoogleToken | null>(null)
  const configRef = useRef(config)
  const debounceRef = useRef<number | null>(null)

  useEffect(() => {
    tokenRef.current = token
    configRef.current = config
  }, [token, config])

  const reload = useCallback(async () => {
    const [{ loadGoogleToken }, loadedConfig, loadedStatus, loadedClientId, loadedClientSecret] = await Promise.all([
      import('../services/google/oauth'),
      getGoogleSyncConfig(),
      getGoogleSyncStatus(),
      getGoogleClientId(),
      getGoogleClientSecret(),
    ])
    const loadedToken = await loadGoogleToken()
    setToken(loadedToken)
    setConfig(loadedConfig)
    setStatus(loadedStatus)
    setClientId(loadedClientId)
    setClientSecret(loadedClientSecret)
  }, [])

  const runSync = useCallback(async () => {
    if (!tokenRef.current) return
    setSyncing(true)
    try {
      const { syncGoogleNow } = await import('../services/google/syncEngine')
      const next = await syncGoogleNow()
      setStatus(next)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Senkronizasyon başarısız oldu.'
      const next: GoogleSyncStatus = {
        state: 'error',
        error: message,
        pending: true,
      }
      await saveGoogleSyncStatus(next).catch(() => undefined)
      setStatus(next)
    } finally {
      setSyncing(false)
    }
  }, [])

  const scheduleSync = useCallback((delayMs = 1800) => {
    if (debounceRef.current !== null) globalThis.clearTimeout(debounceRef.current)
    debounceRef.current = globalThis.setTimeout(() => {
      debounceRef.current = null
      if (!tokenRef.current) return
      const current = configRef.current
      if (!current.autoEnabled) return
      if (!current.driveEnabled && !current.calendarEnabled) return
      void runSync()
    }, delayMs)
  }, [runSync])

  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload().catch(() => undefined).finally(() => {
      if (!cancelled) setInitialized(true)
    })
    return () => { cancelled = true }
  }, [reload])

  // Startup check: sync once after the app seeds local data.
  useEffect(() => {
    if (!initialized || !token || !config.autoEnabled) return
    if (!config.driveEnabled && !config.calendarEnabled) return
    const timeout = globalThis.setTimeout(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        void import('../services/google/syncEngine')
          .then(({ markGoogleSyncPending }) => markGoogleSyncPending(true))
          .then(setStatus)
        return
      }
      void runSync()
    }, 1200)
    return () => globalThis.clearTimeout(timeout)
    // Only run on initialization/token presence; config changes handle sync elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialized, token?.accountEmail])

  useEffect(() => {
    function onAuthChanged() {
      void import('../services/google/oauth')
        .then(({ loadGoogleToken }) => loadGoogleToken())
        .then(setToken)
        .catch(() => setToken(null))
    }
    function onStatusChanged(event: Event) {
      const detail = (event as CustomEvent<GoogleSyncStatus>).detail
      if (detail && typeof detail === 'object') setStatus(detail)
    }
    function onLocalChange(event: Event) {
      const detail = (event as CustomEvent<{ keys?: string[] } | undefined>).detail
      if (detail?.keys?.every((key) => isProtectedSettingKey(key))) return
      if (!tokenRef.current) return
      if (!configRef.current.autoEnabled) return
      if (!configRef.current.driveEnabled && !configRef.current.calendarEnabled) return
      scheduleSync()
    }
    function onOffline() {
      if (!tokenRef.current) return
      void import('../services/google/syncEngine')
        .then(({ markGoogleSyncPending }) => markGoogleSyncPending(true))
        .then(setStatus)
    }
    function onOnline() {
      if (!tokenRef.current) return
      const current = configRef.current
      if (current.autoEnabled && (current.driveEnabled || current.calendarEnabled)) {
        scheduleSync(400)
      }
    }
    window.addEventListener(GOOGLE_AUTH_CHANGED_EVENT, onAuthChanged)
    window.addEventListener(GOOGLE_SYNC_STATUS_EVENT, onStatusChanged)
    window.addEventListener(LOCAL_DATA_CHANGED_EVENT, onLocalChange)
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener(GOOGLE_AUTH_CHANGED_EVENT, onAuthChanged)
      window.removeEventListener(GOOGLE_SYNC_STATUS_EVENT, onStatusChanged)
      window.removeEventListener(LOCAL_DATA_CHANGED_EVENT, onLocalChange)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [scheduleSync])

  // Periodic check while the app stays open (picks up changes from other devices).
  useEffect(() => {
    if (!initialized || !token) return
    const interval = globalThis.setInterval(() => {
      const current = configRef.current
      if (!current.autoEnabled) return
      if (!current.driveEnabled && !current.calendarEnabled) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      void runSync()
    }, 5 * 60 * 1000)
    return () => globalThis.clearInterval(interval)
  }, [initialized, token, runSync])

  useEffect(() => () => {
    if (debounceRef.current !== null) globalThis.clearTimeout(debounceRef.current)
  }, [])

  const connect = useCallback(async (rawClientId: string, rawClientSecret?: string) => {
    const trimmed = rawClientId.trim()
    const trimmedSecret = (rawClientSecret ?? '').trim()
    await saveGoogleClientId(trimmed)
    await saveGoogleClientSecret(trimmedSecret)
    setClientId(trimmed)
    setClientSecret(trimmedSecret)
    const { connectGoogleAccount } = await import('../services/google/oauth')
    const connected = await connectGoogleAccount(trimmed, trimmedSecret)
    setToken(connected)
    tokenRef.current = connected
    // First sync starts shortly after linking so the user sees progress.
    scheduleSync(300)
  }, [scheduleSync])

  const disconnect = useCallback(async () => {
    const { disconnectGoogleAccount } = await import('../services/google/oauth')
    await disconnectGoogleAccount()
    setToken(null)
    tokenRef.current = null
    await Promise.all([
      deleteSetting(GOOGLE_BASELINE_KEY).catch(() => undefined),
      saveSetting(GOOGLE_CALENDAR_LINKS_KEY, '{}').catch(() => undefined),
    ])
    const next: GoogleSyncStatus = {
      ...status,
      state: 'disconnected',
      pending: false,
      error: undefined,
    }
    await saveGoogleSyncStatus(next)
    setStatus(next)
  }, [status])

  const updateConfig = useCallback(async (patch: Partial<GoogleSyncConfig>) => {
    const next = await updateGoogleSyncConfig(patch)
    setConfig(next)
    configRef.current = next
    if (
      tokenRef.current &&
      next.autoEnabled &&
      (next.driveEnabled || next.calendarEnabled) &&
      (patch.autoEnabled === true || patch.driveEnabled === true || patch.calendarEnabled === true)
    ) {
      scheduleSync(300)
    }
  }, [scheduleSync])

  const syncNow = useCallback(async () => {
    setSyncing(true)
    try {
      if (!tokenRef.current) {
        const next: GoogleSyncStatus = { state: 'disconnected' }
        setStatus(next)
        return next
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const { markGoogleSyncPending } = await import('../services/google/syncEngine')
        const next = await markGoogleSyncPending(true)
        setStatus(next)
        return next
      }
      const { syncGoogleNow } = await import('../services/google/syncEngine')
      const next = await syncGoogleNow()
      setStatus(next)
      return next
    } finally {
      setSyncing(false)
    }
  }, [])

  const value = useMemo<GoogleSyncContextValue>(() => ({
    token,
    config,
    status,
    clientId,
    clientSecret,
    initialized,
    syncing,
    connect,
    disconnect,
    updateConfig,
    syncNow,
    reload,
  }), [token, config, status, clientId, clientSecret, initialized, syncing, connect, disconnect, updateConfig, syncNow, reload])

  return (
    <GoogleSyncContext.Provider value={value}>
      {children}
    </GoogleSyncContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useGoogleSync(): GoogleSyncContextValue {
  const context = useContext(GoogleSyncContext)
  if (!context) throw new Error('useGoogleSync, GoogleSyncProvider içinde kullanılmalıdır.')
  return context
}
