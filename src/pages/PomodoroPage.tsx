import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  Check,
  Clock3,
  Coffee,
  Play,
  Pause,
  RotateCcw,
  Settings2,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getSettings, saveSetting } from '../db/database'
import { useI18n } from '../localization/i18n'

type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak'

type PomodoroPreferences = {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  longBreakEvery: number
  soundEnabled: boolean
  notificationsEnabled: boolean
}

type TimerSnapshot = {
  mode: PomodoroMode
  isRunning: boolean
  remainingSeconds: number
  endsAt: number | null
  completedInCycle: number
  todayKey: string
  completedToday: number
  focusMinutesToday: number
  totalCompleted: number
}

const PREFERENCES_KEY = 'pomodoro.preferences'
const TIMER_KEY = 'pomodoro.timer'

const DEFAULT_PREFERENCES: PomodoroPreferences = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  soundEnabled: true,
  notificationsEnabled: false,
}

function localDateKey() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function durationForMode(mode: PomodoroMode, preferences: PomodoroPreferences) {
  if (mode === 'focus') return preferences.focusMinutes * 60
  if (mode === 'shortBreak') return preferences.shortBreakMinutes * 60
  return preferences.longBreakMinutes * 60
}

function createInitialTimer(preferences: PomodoroPreferences): TimerSnapshot {
  return {
    mode: 'focus',
    isRunning: false,
    remainingSeconds: preferences.focusMinutes * 60,
    endsAt: null,
    completedInCycle: 0,
    todayKey: localDateKey(),
    completedToday: 0,
    focusMinutesToday: 0,
    totalCompleted: 0,
  }
}

function parsePreferences(value: unknown): PomodoroPreferences {
  if (!value || typeof value !== 'object') return DEFAULT_PREFERENCES
  const input = value as Partial<PomodoroPreferences>
  const validMinutes = (candidate: unknown, fallback: number, max: number) =>
    typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 1 && candidate <= max
      ? candidate
      : fallback

  return {
    focusMinutes: validMinutes(input.focusMinutes, 25, 180),
    shortBreakMinutes: validMinutes(input.shortBreakMinutes, 5, 60),
    longBreakMinutes: validMinutes(input.longBreakMinutes, 15, 90),
    longBreakEvery: validMinutes(input.longBreakEvery, 4, 12),
    soundEnabled: typeof input.soundEnabled === 'boolean' ? input.soundEnabled : true,
    notificationsEnabled: typeof input.notificationsEnabled === 'boolean' ? input.notificationsEnabled : false,
  }
}

function parseTimer(value: unknown, preferences: PomodoroPreferences): TimerSnapshot {
  const initial = createInitialTimer(preferences)
  if (!value || typeof value !== 'object') return initial
  const input = value as Partial<TimerSnapshot>
  const mode: PomodoroMode = input.mode === 'shortBreak' || input.mode === 'longBreak' ? input.mode : 'focus'
  const todayKey = typeof input.todayKey === 'string' ? input.todayKey : localDateKey()
  const isSameDay = todayKey === localDateKey()
  const completedInCycle = Number.isInteger(input.completedInCycle) && Number(input.completedInCycle) >= 0
    ? Number(input.completedInCycle) % preferences.longBreakEvery
    : 0

  return {
    mode,
    isRunning: input.isRunning === true && typeof input.endsAt === 'number',
    remainingSeconds: Number.isFinite(input.remainingSeconds) && Number(input.remainingSeconds) >= 0
      ? Math.floor(Number(input.remainingSeconds))
      : durationForMode(mode, preferences),
    endsAt: typeof input.endsAt === 'number' ? input.endsAt : null,
    completedInCycle,
    todayKey: localDateKey(),
    completedToday: isSameDay && Number.isInteger(input.completedToday) ? Math.max(0, Number(input.completedToday)) : 0,
    focusMinutesToday: isSameDay && Number.isFinite(input.focusMinutesToday) ? Math.max(0, Number(input.focusMinutesToday)) : 0,
    totalCompleted: Number.isInteger(input.totalCompleted) ? Math.max(0, Number(input.totalCompleted)) : 0,
  }
}

function formatTime(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

let completionAudioContext: AudioContext | null = null

function unlockCompletionAudio() {
  try {
    if (!completionAudioContext && window.AudioContext) {
      completionAudioContext = new window.AudioContext()
    }
    if (completionAudioContext?.state === 'suspended') {
      void completionAudioContext.resume()
    }
  } catch (error) {
    console.warn('Pomodoro ses bağlamı başlatılamadı.', error)
  }
}

function playCompletionSound() {
  try {
    const context = completionAudioContext
    if (!context) return
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(660, context.currentTime)
    oscillator.frequency.setValueAtTime(880, context.currentTime + 0.16)
    gain.gain.setValueAtTime(0.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.42)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.45)
  } catch (error) {
    console.warn('Pomodoro sesi çalınamadı.', error)
  }
}

export default function PomodoroPage() {
  const { t, language } = useI18n()
  const [preferences, setPreferences] = useState<PomodoroPreferences>(DEFAULT_PREFERENCES)
  const [timer, setTimer] = useState<TimerSnapshot>(() => createInitialTimer(DEFAULT_PREFERENCES))
  const [isReady, setIsReady] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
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
      void saveSetting(TIMER_KEY, JSON.stringify(next)).catch((error: unknown) => {
        console.error('Pomodoro durumu kaydedilemedi.', error)
      })
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const settings = await getSettings()
        const savedPreferences = settings.find((item) => item.key === PREFERENCES_KEY)?.value
        const savedTimer = settings.find((item) => item.key === TIMER_KEY)?.value
        const nextPreferences = parsePreferences(
          typeof savedPreferences === 'string' ? JSON.parse(savedPreferences) : undefined,
        )
        let nextTimer = parseTimer(
          typeof savedTimer === 'string' ? JSON.parse(savedTimer) : undefined,
          nextPreferences,
        )

        if (nextTimer.isRunning && nextTimer.endsAt !== null) {
          const secondsRemaining = Math.ceil((nextTimer.endsAt - Date.now()) / 1000)
          if (secondsRemaining > 0) {
            nextTimer = { ...nextTimer, remainingSeconds: secondsRemaining }
          } else if (nextTimer.mode === 'focus') {
            const completedInCycle = nextTimer.completedInCycle + 1
            const longBreakDue = completedInCycle >= nextPreferences.longBreakEvery
            nextTimer = {
              ...nextTimer,
              mode: longBreakDue ? 'longBreak' : 'shortBreak',
              isRunning: false,
              remainingSeconds: durationForMode(longBreakDue ? 'longBreak' : 'shortBreak', nextPreferences),
              endsAt: null,
              completedInCycle: longBreakDue ? 0 : completedInCycle,
              completedToday: nextTimer.completedToday + 1,
              focusMinutesToday: nextTimer.focusMinutesToday + nextPreferences.focusMinutes,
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
        }

        if (cancelled) return
        setPreferences(nextPreferences)
        preferencesRef.current = nextPreferences
        commitTimer(nextTimer)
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

  const announceCompletion = useCallback((mode: PomodoroMode) => {
    const currentPreferences = preferencesRef.current
    if (currentPreferences.soundEnabled) playCompletionSound()
    if (currentPreferences.notificationsEnabled) {
      const title = mode === 'focus' ? t('pomodoro.focusComplete') : t('pomodoro.breakComplete')
      const body = mode === 'focus' ? t('pomodoro.focusCompleteBody') : t('pomodoro.breakCompleteBody')
      if (isTauri()) {
        void invoke('show_desktop_notification', { title, body }).catch((error: unknown) => {
          console.error('Masaüstü bildirimi gösterilemedi.', error)
        })
      } else if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/favicon.svg' })
      }
    }
  }, [t])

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
      const currentForToday = current.todayKey === today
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
          focusMinutesToday: currentForToday.focusMinutesToday + currentPreferences.focusMinutes,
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

    const interval = window.setInterval(tick, 250)
    tick()
    return () => window.clearInterval(interval)
  }, [announceCompletion, commitTimer, isReady, timer.endsAt, timer.isRunning])

  const modeColor = 'var(--accent-color)'
  const totalSeconds = durationForMode(timer.mode, preferences)
  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, 1 - timer.remainingSeconds / totalSeconds)) : 0
  const modeLabel = timer.mode === 'focus'
    ? t('pomodoro.focus')
    : timer.mode === 'shortBreak'
      ? t('pomodoro.shortBreak')
      : t('pomodoro.longBreak')

  const todayMinutesLabel = useMemo(() => {
    const hours = Math.floor(timer.focusMinutesToday / 60)
    const minutes = timer.focusMinutesToday % 60
    if (hours === 0) return `${minutes} ${t('pomodoro.minutes')}`
    return `${hours} ${t('pomodoro.hours')} ${minutes} ${t('pomodoro.minutes')}`
  }, [timer.focusMinutesToday, t])

  const updatePreference = async <K extends keyof PomodoroPreferences,>(key: K, value: PomodoroPreferences[K]) => {
    const next = { ...preferencesRef.current, [key]: value }
    setPreferences(next)
    preferencesRef.current = next
    await saveSetting(PREFERENCES_KEY, JSON.stringify(next))

    const current = timerRef.current
    if (key === 'longBreakEvery') {
      const cycleLimit = Number(value)
      commitTimer({ ...current, completedInCycle: current.completedInCycle % cycleLimit })
    }
    if (!current.isRunning && key === 'focusMinutes' && current.mode === 'focus') {
      const updated = { ...current, remainingSeconds: Number(value) * 60 }
      commitTimer(updated)
    } else if (!current.isRunning && key === 'shortBreakMinutes' && current.mode === 'shortBreak') {
      commitTimer({ ...current, remainingSeconds: Number(value) * 60 })
    } else if (!current.isRunning && key === 'longBreakMinutes' && current.mode === 'longBreak') {
      commitTimer({ ...current, remainingSeconds: Number(value) * 60 })
    }
  }

  const startTimer = () => {
    if (preferencesRef.current.soundEnabled) unlockCompletionAudio()
    const saved = timerRef.current
    const today = localDateKey()
    const current = saved.todayKey === today
      ? saved
      : { ...saved, todayKey: today, completedToday: 0, focusMinutesToday: 0 }
    if (current.isRunning) return
    const next: TimerSnapshot = {
      ...current,
      isRunning: true,
      endsAt: Date.now() + Math.max(1, current.remainingSeconds) * 1000,
    }
    commitTimer(next)
  }

  const pauseTimer = () => {
    const current = timerRef.current
    if (!current.isRunning || current.endsAt === null) return
    const remainingSeconds = Math.max(0, Math.ceil((current.endsAt - Date.now()) / 1000))
    commitTimer({ ...current, isRunning: false, remainingSeconds, endsAt: null })
  }

  const resetTimer = () => {
    const current = timerRef.current
    commitTimer({
      ...current,
      isRunning: false,
      remainingSeconds: durationForMode(current.mode, preferencesRef.current),
      endsAt: null,
    })
  }

  const skipPhase = () => {
    const current = timerRef.current
    const nextMode: PomodoroMode = current.mode === 'focus' ? 'shortBreak' : 'focus'
    commitTimer({
      ...current,
      mode: nextMode,
      isRunning: false,
      remainingSeconds: durationForMode(nextMode, preferencesRef.current),
      endsAt: null,
    })
  }

  const requestNotifications = async () => {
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
    if (permission !== 'granted') setNotificationError(t('pomodoro.notificationError'))
  }

  const cycleDots = Array.from({ length: preferences.longBreakEvery }, (_, index) => index < timer.completedInCycle)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#6d8a78]">{t('pomodoro.eyebrow')}</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{t('pomodoro.title')}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">{t('pomodoro.description')}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowSettings((value) => !value)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          <Settings2 size={16} />
          {t('pomodoro.settings')}
        </button>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{loadError}</div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.85fr)]">
        <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_12px_40px_rgba(25,43,34,0.05)] sm:p-8">
          <div className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: modeColor }} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {(['focus', 'shortBreak', 'longBreak'] as PomodoroMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={timer.isRunning}
                  onClick={() => commitTimer({
                    ...timerRef.current,
                    mode,
                    isRunning: false,
                    remainingSeconds: durationForMode(mode, preferencesRef.current),
                    endsAt: null,
                  })}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition sm:px-4 ${timer.mode === mode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'} disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {mode === 'focus' ? t('pomodoro.focus') : mode === 'shortBreak' ? t('pomodoro.shortBreak') : t('pomodoro.longBreak')}
                </button>
              ))}
            </div>
            <span className="rounded-full px-3 py-1.5 text-[11px] font-semibold" style={{ color: 'var(--accent-text-color)', backgroundColor: 'var(--accent-soft-color)' }}>
              {timer.isRunning ? t('pomodoro.running') : t('pomodoro.paused')}
            </span>
          </div>

          <div className="flex flex-col items-center py-8 sm:py-10">
            <div className="relative flex size-64 items-center justify-center rounded-full sm:size-[292px]" style={{ background: `conic-gradient(${modeColor} ${progress * 360}deg, var(--accent-track-color) 0deg)` }}>
              <div className="absolute inset-[9px] rounded-full bg-white shadow-inner" />
              <div className="relative z-10 flex flex-col items-center">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{modeLabel}</span>
                <span className="mt-3 font-mono text-[58px] font-semibold leading-none tracking-[-0.06em] text-slate-900 tabular-nums sm:text-[68px]">{formatTime(timer.remainingSeconds)}</span>
                <span className="mt-3 text-xs text-slate-400">{timer.isRunning ? t('pomodoro.timeRemaining') : t('pomodoro.ready')}</span>
              </div>
            </div>

            <div className="mt-7 flex items-center gap-2" aria-label={t('pomodoro.cycleProgress')}>
              {cycleDots.map((complete, index) => (
                <span key={index} className={`size-2.5 rounded-full ${complete ? 'pomodoro-cycle-dot-complete' : 'bg-slate-200'}`} />
              ))}
              <span className="ml-2 text-xs text-slate-500">{t('pomodoro.cycle')} {timer.completedInCycle}/{preferences.longBreakEvery}</span>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={!isReady}
                onClick={timer.isRunning ? pauseTimer : startTimer}
                className="inline-flex min-w-40 items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60"
                style={{ backgroundColor: modeColor }}
              >
                {timer.isRunning ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
                {timer.isRunning ? t('pomodoro.pause') : t('pomodoro.start')}
              </button>
              <button type="button" onClick={resetTimer} aria-label={t('pomodoro.reset')} title={t('pomodoro.reset')} className="flex size-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50">
                <RotateCcw size={17} />
              </button>
              <button type="button" onClick={skipPhase} aria-label={t('pomodoro.skip')} title={t('pomodoro.skip')} className="flex size-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50">
                <SkipForward size={17} />
              </button>
            </div>
            <p className="mt-5 max-w-md text-center text-xs leading-5 text-slate-400">
              {timer.mode === 'focus' ? t('pomodoro.focusHint') : t('pomodoro.breakHint')}
            </p>
          </div>
        </section>

        <aside className="space-y-5">
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_12px_40px_rgba(25,43,34,0.04)] sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-[#e8f0ea] text-[#557b68]"><Clock3 size={18} /></div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t('pomodoro.todayTitle')}</h3>
                <p className="mt-0.5 text-[11px] text-slate-400">{t('pomodoro.todaySubtitle')}</p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#f5f8f5] p-4">
                <p className="text-[11px] font-medium text-slate-500">{t('pomodoro.completedSessions')}</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{timer.completedToday}</p>
              </div>
              <div className="rounded-2xl bg-[#f5f8f5] p-4">
                <p className="text-[11px] font-medium text-slate-500">{t('pomodoro.focusTime')}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums text-slate-900">{todayMinutesLabel}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
              <span className="text-slate-500">{t('pomodoro.allTimeSessions')}</span>
              <span className="font-semibold tabular-nums text-slate-800">{timer.totalCompleted}</span>
            </div>
          </section>

          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_12px_40px_rgba(25,43,34,0.04)] sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-[#f3eee8] text-[#96785c]"><Coffee size={18} /></div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t('pomodoro.methodTitle')}</h3>
                <p className="mt-0.5 text-[11px] text-slate-400">{t('pomodoro.methodSubtitle')}</p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs"><span className="text-slate-600">{t('pomodoro.focus')}</span><strong className="font-semibold text-slate-900">{preferences.focusMinutes} {t('pomodoro.minutes')}</strong></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full pomodoro-progress-fill" style={{ width: '100%' }} /></div>
              <div className="flex items-center justify-between text-xs"><span className="text-slate-600">{t('pomodoro.shortBreak')}</span><strong className="font-semibold text-slate-900">{preferences.shortBreakMinutes} {t('pomodoro.minutes')}</strong></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full pomodoro-progress-fill" style={{ width: `${preferences.shortBreakMinutes / preferences.focusMinutes * 100}%` }} /></div>
              <div className="flex items-center justify-between text-xs"><span className="text-slate-600">{t('pomodoro.longBreak')}</span><strong className="font-semibold text-slate-900">{preferences.longBreakMinutes} {t('pomodoro.minutes')}</strong></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full pomodoro-progress-fill" style={{ width: `${preferences.longBreakMinutes / preferences.focusMinutes * 100}%` }} /></div>
            </div>
            <button type="button" onClick={() => setShowSettings(true)} className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-[#557b68] hover:text-[#3d5d4d]">
              <Settings2 size={14} />{t('pomodoro.customize')}
            </button>
          </section>

          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_12px_40px_rgba(25,43,34,0.04)] sm:p-6">
            <h3 className="text-sm font-semibold text-slate-900">{t('pomodoro.alertsTitle')}</h3>
            <div className="mt-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-600">{preferences.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}{t('pomodoro.sound')}</div>
              <button type="button" role="switch" aria-checked={preferences.soundEnabled} onClick={() => {
                if (!preferences.soundEnabled) unlockCompletionAudio()
                void updatePreference('soundEnabled', !preferences.soundEnabled)
              }} className={`relative h-6 w-11 rounded-full transition ${preferences.soundEnabled ? 'bg-[#557b68]' : 'bg-slate-300'}`}><span className={`absolute top-1 size-4 rounded-full bg-white shadow transition-all ${preferences.soundEnabled ? 'left-6' : 'left-1'}`} /></button>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-600">{preferences.notificationsEnabled ? <Bell size={16} /> : <BellOff size={16} />}{t('pomodoro.notifications')}</div>
              {(isTauri() || 'Notification' in window) ? (
                <button type="button" onClick={() => void requestNotifications()} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${preferences.notificationsEnabled ? 'bg-[#e7f0e9] text-[#426b52]' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  {preferences.notificationsEnabled ? t('pomodoro.enabled') : t('pomodoro.enable')}
                </button>
              ) : <span className="text-[11px] text-slate-400">{t('pomodoro.unsupported')}</span>}
            </div>
            {notificationError && <p role="alert" className="mt-2 text-[11px] text-rose-600">{notificationError}</p>}
          </section>
        </aside>
      </div>

      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettings(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="pomodoro-settings-title" className="my-auto w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="pomodoro-settings-title" className="text-lg font-semibold text-slate-900">{t('pomodoro.settingsTitle')}</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">{t('pomodoro.settingsDescription')}</p>
              </div>
              <button type="button" onClick={() => setShowSettings(false)} aria-label={t('pomodoro.close')} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
            </div>
            <div className="mt-6 space-y-4">
              {([
                ['focusMinutes', t('pomodoro.focusDuration'), 180],
                ['shortBreakMinutes', t('pomodoro.shortBreakDuration'), 60],
                ['longBreakMinutes', t('pomodoro.longBreakDuration'), 90],
                ['longBreakEvery', t('pomodoro.longBreakFrequency'), 12],
              ] as const).map(([key, label, max]) => (
                <label key={key} className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3">
                  <span className="text-sm font-medium text-slate-700">{label}</span>
                  <span className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={max}
                      value={preferences[key]}
                      disabled={timer.isRunning}
                      onChange={(event) => {
                        const value = Math.max(1, Math.min(max, Number(event.target.value) || 1))
                        void updatePreference(key, value)
                      }}
                      className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-right text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-[#8eac98] focus:ring-2 focus:ring-[#dce9df] disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    <span className="w-14 text-xs text-slate-400">{key === 'longBreakEvery' ? t('pomodoro.sessions') : t('pomodoro.minutes')}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              <button type="button" disabled={timer.isRunning} onClick={() => {
                const reset = { ...DEFAULT_PREFERENCES }
                setPreferences(reset)
                preferencesRef.current = reset
                void saveSetting(PREFERENCES_KEY, JSON.stringify(reset))
                const current = timerRef.current
                if (!current.isRunning) commitTimer({ ...current, remainingSeconds: durationForMode(current.mode, reset), completedInCycle: 0 })
              }} className="text-xs font-semibold text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">{t('pomodoro.restoreDefaults')}</button>
              <button type="button" onClick={() => setShowSettings(false)} className="inline-flex items-center gap-2 rounded-xl bg-[#557b68] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#476957]"><Check size={15} />{t('pomodoro.done')}</button>
            </div>
          </section>
        </div>
      )}

      <p className="text-center text-[11px] text-slate-400">{language === 'tr' ? 'Zamanlayıcı ve istatistiklerin bu cihazda saklanır.' : 'Your timer and statistics are saved on this device.'}</p>
    </div>
  )
}
