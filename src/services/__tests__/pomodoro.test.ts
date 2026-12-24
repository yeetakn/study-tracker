import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PREFERENCES,
  createInitialTimer,
  durationForMode,
  formatTime,
  localDateKey,
  parsePreferences,
  parseTimer,
} from '../pomodoro'

describe('durationForMode', () => {
  it('uses the configured minutes per mode', () => {
    const preferences = {
      ...DEFAULT_PREFERENCES,
      focusMinutes: 30,
      shortBreakMinutes: 7,
      longBreakMinutes: 20,
    }
    expect(durationForMode('focus', preferences)).toBe(30 * 60)
    expect(durationForMode('shortBreak', preferences)).toBe(7 * 60)
    expect(durationForMode('longBreak', preferences)).toBe(20 * 60)
  })
})

describe('formatTime', () => {
  it('formats seconds as zero-padded mm:ss', () => {
    expect(formatTime(0)).toBe('00:00')
    expect(formatTime(65)).toBe('01:05')
    expect(formatTime(1500)).toBe('25:00')
  })

  it('clamps negative values', () => {
    expect(formatTime(-5)).toBe('00:00')
  })
})

describe('parsePreferences', () => {
  it('falls back to defaults for invalid input', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences({})).toEqual(DEFAULT_PREFERENCES)
  })

  it('keeps valid values and clamps out-of-range minutes', () => {
    const parsed = parsePreferences({
      focusMinutes: 45,
      shortBreakMinutes: 999,
      longBreakEvery: 3,
      soundEnabled: false,
    })
    expect(parsed.focusMinutes).toBe(45)
    expect(parsed.shortBreakMinutes).toBe(DEFAULT_PREFERENCES.shortBreakMinutes)
    expect(parsed.longBreakEvery).toBe(3)
    expect(parsed.soundEnabled).toBe(false)
  })
})

describe('createInitialTimer', () => {
  it('starts from the focus duration', () => {
    const timer = createInitialTimer(DEFAULT_PREFERENCES)
    expect(timer.mode).toBe('focus')
    expect(timer.isRunning).toBe(false)
    expect(timer.remainingSeconds).toBe(25 * 60)
    expect(timer.endsAt).toBeNull()
  })
})

describe('parseTimer', () => {
  it('returns an initial timer for invalid input', () => {
    expect(parseTimer(undefined, DEFAULT_PREFERENCES)).toEqual(
      createInitialTimer(DEFAULT_PREFERENCES),
    )
  })

  it('restores a running timer from endsAt', () => {
    const now = Date.now()
    const timer = parseTimer(
      {
        mode: 'focus',
        isRunning: true,
        remainingSeconds: 100,
        endsAt: now + 60_000,
        completedInCycle: 2,
        todayKey: localDateKey(),
        completedToday: 3,
        focusMinutesToday: 75,
        totalCompleted: 10,
      },
      DEFAULT_PREFERENCES,
    )
    expect(timer.isRunning).toBe(true)
    expect(timer.endsAt).toBe(now + 60_000)
    expect(timer.completedInCycle).toBe(2)
    expect(timer.completedToday).toBe(3)
    expect(timer.focusMinutesToday).toBe(75)
  })

  it('wraps the cycle counter by the long-break frequency', () => {
    const timer = parseTimer(
      { ...createInitialTimer(DEFAULT_PREFERENCES), completedInCycle: 9 },
      { ...DEFAULT_PREFERENCES, longBreakEvery: 4 },
    )
    expect(timer.completedInCycle).toBe(1)
  })

  it('drops stale daily counters from a previous day', () => {
    const timer = parseTimer(
      {
        ...createInitialTimer(DEFAULT_PREFERENCES),
        todayKey: '2000-01-01',
        completedToday: 5,
        focusMinutesToday: 125,
      },
      DEFAULT_PREFERENCES,
    )
    expect(timer.completedToday).toBe(0)
    expect(timer.focusMinutesToday).toBe(0)
  })

  it('does not treat a timer as running without an endsAt', () => {
    const timer = parseTimer(
      {
        ...createInitialTimer(DEFAULT_PREFERENCES),
        isRunning: true,
        endsAt: null,
      },
      DEFAULT_PREFERENCES,
    )
    expect(timer.isRunning).toBe(false)
  })
})
