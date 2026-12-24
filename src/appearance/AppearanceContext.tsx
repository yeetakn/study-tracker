import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { getSettings, saveSetting } from '../db/database'

export type ThemeMode = 'light' | 'dark'
export type AccentName = 'green' | 'blue' | 'violet' | 'rose' | 'amber' | 'teal'

// eslint-disable-next-line react-refresh/only-export-components
export const ACCENT_PALETTE: { id: AccentName; label: string; labelEn: string; color: string }[] = [
  { id: 'green', label: 'Yeşil', labelEn: 'Green', color: '#356a46' },
  { id: 'blue', label: 'Mavi', labelEn: 'Blue', color: '#355f9a' },
  { id: 'violet', label: 'Mor', labelEn: 'Violet', color: '#684b98' },
  { id: 'rose', label: 'Gül kurusu', labelEn: 'Rose', color: '#9a4e68' },
  { id: 'amber', label: 'Kehribar', labelEn: 'Amber', color: '#865619' },
  { id: 'teal', label: 'Turkuaz', labelEn: 'Teal', color: '#26736c' },
]

interface AppearanceContextValue {
  theme: ThemeMode
  accent: AccentName
  loaded: boolean
  setTheme: (theme: ThemeMode) => Promise<void>
  setAccent: (accent: AccentName) => Promise<void>
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null)
const THEME_KEY = 'ui.theme'
const ACCENT_KEY = 'ui.accent'

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('light')
  const [accent, setAccentState] = useState<AccentName>('green')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    void getSettings().then(async (settings) => {
      if (cancelled) return
      const storedTheme = settings.find((setting) => setting.key === THEME_KEY)?.value
      const storedAccent = settings.find((setting) => setting.key === ACCENT_KEY)?.value
      const resolvedTheme: ThemeMode = storedTheme === 'dark' ? 'dark' : 'light'
      const resolvedAccent: AccentName = ACCENT_PALETTE.some((item) => item.id === storedAccent)
        ? storedAccent as AccentName
        : 'green'

      setThemeState(resolvedTheme)
      setAccentState(resolvedAccent)

      // Persist defaults too, so every JSON backup always contains the full
      // appearance preferences even when the user has never changed them.
      const defaultWrites: Promise<void>[] = []
      if (storedTheme !== 'light' && storedTheme !== 'dark') {
        defaultWrites.push(saveSetting(THEME_KEY, resolvedTheme))
      }
      if (!ACCENT_PALETTE.some((item) => item.id === storedAccent)) {
        defaultWrites.push(saveSetting(ACCENT_KEY, resolvedAccent))
      }
      await Promise.all(defaultWrites)
      if (!cancelled) setLoaded(true)
    }).catch(() => setLoaded(true))
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    if (document.documentElement.classList.contains('android-ui')) {
      void import('@tauri-apps/api/window')
        .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(theme))
        .catch(() => undefined)
    }
    const selected = ACCENT_PALETTE.find((item) => item.id === accent) ?? ACCENT_PALETTE[0]
    document.documentElement.style.setProperty('--accent-color', selected.color)
    document.documentElement.style.setProperty(
      '--accent-text-color',
      theme === 'dark'
        ? `color-mix(in srgb, ${selected.color} 70%, white)`
        : selected.color,
    )
    document.documentElement.style.setProperty(
      '--accent-hover-color',
      `color-mix(in srgb, ${selected.color} 86%, black)`,
    )
    document.documentElement.style.setProperty(
      '--accent-soft-color',
      `color-mix(in srgb, ${selected.color} 12%, white)`,
    )
    document.documentElement.style.setProperty(
      '--accent-border-color',
      `color-mix(in srgb, ${selected.color} 42%, transparent)`,
    )
    document.documentElement.style.setProperty(
      '--accent-focus-color',
      `color-mix(in srgb, ${selected.color} 25%, transparent)`,
    )
  }, [theme, accent])

  const setTheme = useCallback(async (next: ThemeMode) => {
    setThemeState(next)
    await saveSetting(THEME_KEY, next)
  }, [])

  const setAccent = useCallback(async (next: AccentName) => {
    setAccentState(next)
    await saveSetting(ACCENT_KEY, next)
  }, [])

  const value = useMemo(() => ({ theme, accent, loaded, setTheme, setAccent }), [theme, accent, loaded, setTheme, setAccent])
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppearance() {
  const value = useContext(AppearanceContext)
  if (!value) throw new Error('useAppearance must be used inside AppearanceProvider')
  return value
}
