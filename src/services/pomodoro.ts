/**
 * Pure Pomodoro helpers: types, defaults, parsing and completion audio.
 * Kept free of React and database access so the pointer/state logic can be
 * reused by the provider and unit tested in isolation.
 */

export type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak'

export interface PomodoroPreferences {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  longBreakEvery: number
  soundEnabled: boolean
  notificationsEnabled: boolean
}

export interface TimerSnapshot {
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

export const PREFERENCES_KEY = 'pomodoro.preferences'
export const TIMER_KEY = 'pomodoro.timer'

export const DEFAULT_PREFERENCES: PomodoroPreferences = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  soundEnabled: true,
  notificationsEnabled: false,
}

export function localDateKey(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function durationForMode(
  mode: PomodoroMode,
  preferences: PomodoroPreferences,
): number {
  if (mode === 'focus') return preferences.focusMinutes * 60
  if (mode === 'shortBreak') return preferences.shortBreakMinutes * 60
  return preferences.longBreakMinutes * 60
}

export function createInitialTimer(
  preferences: PomodoroPreferences,
): TimerSnapshot {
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

export function parsePreferences(value: unknown): PomodoroPreferences {
  if (!value || typeof value !== 'object') return DEFAULT_PREFERENCES
  const input = value as Partial<PomodoroPreferences>
  const validMinutes = (candidate: unknown, fallback: number, max: number) =>
    typeof candidate === 'number' &&
    Number.isInteger(candidate) &&
    candidate >= 1 &&
    candidate <= max
      ? candidate
      : fallback

  return {
    focusMinutes: validMinutes(input.focusMinutes, 25, 180),
    shortBreakMinutes: validMinutes(input.shortBreakMinutes, 5, 60),
    longBreakMinutes: validMinutes(input.longBreakMinutes, 15, 90),
    longBreakEvery: validMinutes(input.longBreakEvery, 4, 12),
    soundEnabled:
      typeof input.soundEnabled === 'boolean' ? input.soundEnabled : true,
    notificationsEnabled:
      typeof input.notificationsEnabled === 'boolean'
        ? input.notificationsEnabled
        : false,
  }
}

export function parseTimer(
  value: unknown,
  preferences: PomodoroPreferences,
): TimerSnapshot {
  const initial = createInitialTimer(preferences)
  if (!value || typeof value !== 'object') return initial
  const input = value as Partial<TimerSnapshot>
  const mode: PomodoroMode =
    input.mode === 'shortBreak' || input.mode === 'longBreak'
      ? input.mode
      : 'focus'
  const todayKey =
    typeof input.todayKey === 'string' ? input.todayKey : localDateKey()
  const isSameDay = todayKey === localDateKey()
  const completedInCycle =
    Number.isInteger(input.completedInCycle) &&
    Number(input.completedInCycle) >= 0
      ? Number(input.completedInCycle) % preferences.longBreakEvery
      : 0

  const endsAt = typeof input.endsAt === 'number' && Number.isFinite(input.endsAt)
    ? input.endsAt
    : null

  return {
    mode,
    isRunning: input.isRunning === true && endsAt !== null,
    remainingSeconds:
      Number.isFinite(input.remainingSeconds) &&
      Number(input.remainingSeconds) >= 0
        ? Math.floor(Number(input.remainingSeconds))
        : durationForMode(mode, preferences),
    endsAt,
    completedInCycle,
    todayKey: localDateKey(),
    completedToday:
      isSameDay && Number.isInteger(input.completedToday)
        ? Math.max(0, Number(input.completedToday))
        : 0,
    focusMinutesToday:
      isSameDay && Number.isFinite(input.focusMinutesToday)
        ? Math.max(0, Number(input.focusMinutesToday))
        : 0,
    totalCompleted: Number.isInteger(input.totalCompleted)
      ? Math.max(0, Number(input.totalCompleted))
      : 0,
  }
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

let completionAudioContext: AudioContext | null = null

export function unlockCompletionAudio(): void {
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

export function playCompletionSound(): void {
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
