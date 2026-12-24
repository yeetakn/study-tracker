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
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getSettings, saveSetting } from '../db/database'
import { useI18n } from '../localization/i18n'
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  TIMER_KEY,
  createInitialTimer,
  durationForMode,
  localDateKey,
  parsePreferences,
  parseTimer,
  playCompletionSound,
  unlockCompletionAudio,
  type PomodoroMode,
  type PomodoroPreferences,
  type TimerSnapshot,
} from '../services/pomodoro'

interface PomodoroContextValue {
  preferences: PomodoroPreferences
  timer: TimerSnapshot
  isReady: boolean
  loadError: string
  notificationError: string
  setMode: (mode: PomodoroMode) => void
  startTimer: () => void
  pauseTimer: () => void
  resetTimer: () => void
  skipPhase: () => void
  updatePreference: <K extends keyof PomodoroPreferences>(
    key: K,
    value: PomodoroPreferences[K],
  ) => Promise<void>
  restoreDefaults: () => void
  requestNotifications: () => Promise<void>
  unlockAudio: () => void
}

const PomodoroContext = createContext<PomodoroContextValue | null>(null)

/**
 * Owns the Pomodoro timer for the whole app. Mounting this once at the root
 * keeps a running timer (and its completion sound / desktop notification)
 * alive while the user navigates other pages, replacing the previous hidden
 * `PomodoroPage` render hack.
 */
export function PomodoroProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [preferences, setPreferences] =
    useState<PomodoroPreferences>(DEFAULT_PREFERENCES)
  const [timer, setTimer] = useState<TimerSnapshot>(() =>
    createInitialTimer(DEFAULT_PREFERENCES),
  )
  const [isReady, setIsReady] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [notificationError, setNotificationError] = useState('')
  const timerRef = useRef(timer)
  const preferencesRef = useRef(preferences)

  useEffect(() => {
    preferencesRef.current = preferences
  }, [preferences])

  const commitTimer = useCallback((next: TimerSnapshot, persist = true) => {
    timerRef.current = next
    setTimer(next)
    if (persist) {
      void saveSetting(TIMER_KEY, JSON.stringify(next)).catch(
        (error: unknown) => {
          console.error('Pomodoro durumu kaydedilemedi.', error)
        },
      )
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const settings = await getSettings()
        const savedPreferences = settings.find(
          (item) => item.key === PREFERENCES_KEY,
        )?.value
        const savedTimer = settings.find((item) => item.key === TIMER_KEY)?.value
        const nextPreferences = parsePreferences(
          typeof savedPreferences === 'string'
            ? JSON.parse(savedPreferences)
            : undefined,
        )
        let nextTimer = parseTimer(
          typeof savedTimer === 'string' ? JSON.parse(savedTimer) : undefined,
          nextPreferences,
        )
        let timerDirty = false

        if (nextTimer.isRunning && nextTimer.endsAt !== null) {
          const secondsRemaining = Math.ceil(
            (nextTimer.endsAt - Date.now()) / 1000,
          )
          if (secondsRemaining > 0) {
            if (secondsRemaining !== nextTimer.remainingSeconds) {
              nextTimer = { ...nextTimer, remainingSeconds: secondsRemaining }
              timerDirty = true
            }
          } else if (nextTimer.mode === 'focus') {
            const completedInCycle = nextTimer.completedInCycle + 1
            const longBreakDue =
              completedInCycle >= nextPreferences.longBreakEvery
            nextTimer = {
              ...nextTimer,
              mode: longBreakDue ? 'longBreak' : 'shortBreak',
              isRunning: false,
              remainingSeconds: durationForMode(
                longBreakDue ? 'longBreak' : 'shortBreak',
                nextPreferences,
              ),
              endsAt: null,
              completedInCycle: longBreakDue ? 0 : completedInCycle,
              completedToday: nextTimer.completedToday + 1,
              focusMinutesToday:
                nextTimer.focusMinutesToday + nextPreferences.focusMinutes,
              totalCompleted: nextTimer.totalCompleted + 1,
            }
          } else {
            nextTimer = {
              ...nextTimer,
              mode: 'focus',
              isRunning: false,
              remainingSeconds: durationForMode('focus', nextPreferences),
              endsAt: null,
            }
          }
          timerDirty = true
        }

        if (cancelled) return
        setPreferences(nextPreferences)
        preferencesRef.current = nextPreferences
        commitTimer(nextTimer, timerDirty)
        setIsReady(true)
      } catch (error) {
        console.error('Pomodoro verileri yüklenemedi.', error)
        if (!cancelled) {
          setLoadError(t('pomodoro.loadError'))
          setIsReady(true)
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [commitTimer, t])

  const announceCompletion = useCallback(
    (mode: PomodoroMode) => {
      const currentPreferences = preferencesRef.current
      if (currentPreferences.soundEnabled) playCompletionSound()
      if (currentPreferences.notificationsEnabled) {
        const title =
          mode === 'focus'
            ? t('pomodoro.focusComplete')
            : t('pomodoro.breakComplete')
        const body =
          mode === 'focus'
            ? t('pomodoro.focusCompleteBody')
            : t('pomodoro.breakCompleteBody')
        if (isTauri()) {
          void invoke('show_desktop_notification', { title, body }).catch(
            (error: unknown) => {
              console.error('Masaüstü bildirimi gösterilemedi.', error)
            },
          )
        } else if (
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification(title, { body, icon: '/favicon.svg' })
        }
      }
    },
    [t],
  )

  useEffect(() => {
    if (!isReady || !timer.isRunning || timer.endsAt === null) return

    const tick = () => {
      const current = timerRef.current
      if (!current.isRunning || current.endsAt === null) return
      const remaining = Math.ceil((current.endsAt - Date.now()) / 1000)
      if (remaining > 0) {
        if (remaining !== current.remainingSeconds) {
          const updated = { ...current, remainingSeconds: remaining }
          timerRef.current = updated
          setTimer(updated)
        }
        return
      }

      const today = localDateKey()
      const currentForToday =
        current.todayKey === today
          ? current
          : { ...current, todayKey: today, completedToday: 0, focusMinutesToday: 0 }
      const finishedMode = currentForToday.mode
      const currentPreferences = preferencesRef.current
      let next: TimerSnapshot
      if (finishedMode === 'focus') {
        const completedInCycle = currentForToday.completedInCycle + 1
        const longBreakDue = completedInCycle >= currentPreferences.longBreakEvery
        const nextMode: PomodoroMode = longBreakDue ? 'longBreak' : 'shortBreak'
        next = {
          ...currentForToday,
          mode: nextMode,
          isRunning: false,
          remainingSeconds: durationForMode(nextMode, currentPreferences),
          endsAt: null,
          completedInCycle: longBreakDue ? 0 : completedInCycle,
          completedToday: currentForToday.completedToday + 1,
          focusMinutesToday:
            currentForToday.focusMinutesToday + currentPreferences.focusMinutes,
          totalCompleted: currentForToday.totalCompleted + 1,
        }
      } else {
        next = {
          ...currentForToday,
          mode: 'focus',
          isRunning: false,
          remainingSeconds: durationForMode('focus', currentPreferences),
          endsAt: null,
        }
      }
      commitTimer(next)
      announceCompletion(finishedMode)
    }

    let timeoutId = 0
    const schedule = () => {
      const current = timerRef.current
      const delay = current.endsAt === null
        ? 1000
        : Math.max(50, Math.min(1000, (current.endsAt - Date.now()) % 1000 + 15))
      timeoutId = window.setTimeout(() => {
        tick()
        if (timerRef.current.isRunning && timerRef.current.endsAt !== null) {
          schedule()
        }
      }, delay)
    }
    tick()
    if (timerRef.current.isRunning && timerRef.current.endsAt !== null) {
      schedule()
    }
    return () => window.clearTimeout(timeoutId)
  }, [announceCompletion, commitTimer, isReady, timer.endsAt, timer.isRunning])

  const setMode = useCallback(
    (mode: PomodoroMode) => {
      commitTimer({
        ...timerRef.current,
        mode,
        isRunning: false,
        remainingSeconds: durationForMode(mode, preferencesRef.current),
        endsAt: null,
      })
    },
    [commitTimer],
  )

  const updatePreference = useCallback(
    async <K extends keyof PomodoroPreferences,>(
      key: K,
      value: PomodoroPreferences[K],
    ) => {
      const next = { ...preferencesRef.current, [key]: value }
      setPreferences(next)
      preferencesRef.current = next
      await saveSetting(PREFERENCES_KEY, JSON.stringify(next))

      const current = timerRef.current
      if (key === 'longBreakEvery') {
        const cycleLimit = Number(value)
        commitTimer({
          ...current,
          completedInCycle: current.completedInCycle % cycleLimit,
        })
      }
      if (
        !current.isRunning &&
        key === 'focusMinutes' &&
        current.mode === 'focus'
      ) {
        const updated = { ...current, remainingSeconds: Number(value) * 60 }
        commitTimer(updated)
      } else if (
        !current.isRunning &&
        key === 'shortBreakMinutes' &&
        current.mode === 'shortBreak'
      ) {
        commitTimer({ ...current, remainingSeconds: Number(value) * 60 })
      } else if (
        !current.isRunning &&
        key === 'longBreakMinutes' &&
        current.mode === 'longBreak'
      ) {
        commitTimer({ ...current, remainingSeconds: Number(value) * 60 })
      }
    },
    [commitTimer],
  )

  const startTimer = useCallback(() => {
    if (preferencesRef.current.soundEnabled) unlockCompletionAudio()
    const saved = timerRef.current
    const today = localDateKey()
    const current =
      saved.todayKey === today
        ? saved
        : { ...saved, todayKey: today, completedToday: 0, focusMinutesToday: 0 }
    if (current.isRunning) return
    const next: TimerSnapshot = {
      ...current,
      isRunning: true,
      endsAt: Date.now() + Math.max(1, current.remainingSeconds) * 1000,
    }
    commitTimer(next)
  }, [commitTimer])

  const pauseTimer = useCallback(() => {
    const current = timerRef.current
    if (!current.isRunning || current.endsAt === null) return
    const remainingSeconds = Math.max(
      0,
      Math.ceil((current.endsAt - Date.now()) / 1000),
    )
    commitTimer({ ...current, isRunning: false, remainingSeconds, endsAt: null })
  }, [commitTimer])

  const resetTimer = useCallback(() => {
    const current = timerRef.current
    commitTimer({
      ...current,
      isRunning: false,
      remainingSeconds: durationForMode(current.mode, preferencesRef.current),
      endsAt: null,
    })
  }, [commitTimer])

  const skipPhase = useCallback(() => {
    const current = timerRef.current
    const nextMode: PomodoroMode =
      current.mode === 'focus' ? 'shortBreak' : 'focus'
    commitTimer({
      ...current,
      mode: nextMode,
      isRunning: false,
      remainingSeconds: durationForMode(nextMode, preferencesRef.current),
      endsAt: null,
    })
  }, [commitTimer])

  const restoreDefaults = useCallback(() => {
    const reset = { ...DEFAULT_PREFERENCES }
    setPreferences(reset)
    preferencesRef.current = reset
    void saveSetting(PREFERENCES_KEY, JSON.stringify(reset))
    const current = timerRef.current
    if (!current.isRunning) {
      commitTimer({
        ...current,
        remainingSeconds: durationForMode(current.mode, reset),
        completedInCycle: 0,
      })
    }
  }, [commitTimer])

  const requestNotifications = useCallback(async () => {
    setNotificationError('')
    if (preferencesRef.current.notificationsEnabled) {
      await updatePreference('notificationsEnabled', false)
      return
    }
    if (isTauri()) {
      try {
        await invoke('show_desktop_notification', {
          title: t('pomodoro.notificationTestTitle'),
          body: t('pomodoro.notificationTestBody'),
        })
        await updatePreference('notificationsEnabled', true)
      } catch (error) {
        console.error('Masaüstü bildirimi etkinleştirilemedi.', error)
        setNotificationError(t('pomodoro.notificationError'))
      }
      return
    }
    if (!('Notification' in window)) return
    const permission = await Notification.requestPermission()
    await updatePreference('notificationsEnabled', permission === 'granted')
    if (permission !== 'granted') {
      setNotificationError(t('pomodoro.notificationError'))
    }
  }, [t, updatePreference])

  const unlockAudio = useCallback(() => {
    unlockCompletionAudio()
  }, [])

  const value = useMemo(
    () => ({
      preferences,
      timer,
      isReady,
      loadError,
      notificationError,
      setMode,
      startTimer,
      pauseTimer,
      resetTimer,
      skipPhase,
      updatePreference,
      restoreDefaults,
      requestNotifications,
      unlockAudio,
    }),
    [
      preferences,
      timer,
      isReady,
      loadError,
      notificationError,
      setMode,
      startTimer,
      pauseTimer,
      resetTimer,
      skipPhase,
      updatePreference,
      restoreDefaults,
      requestNotifications,
      unlockAudio,
    ],
  )

  return (
    <PomodoroContext.Provider value={value}>
      {children}
    </PomodoroContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePomodoro(): PomodoroContextValue {
  const value = useContext(PomodoroContext)
  if (!value) {
    throw new Error('usePomodoro, PomodoroProvider içinde kullanılmalıdır.')
  }
  return value
}
