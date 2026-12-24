import { describe, expect, it } from 'vitest'
import {
  DAILY_PLAN_SETTING_KEY,
  EMPTY_DAILY_PLAN,
  EMPTY_WEEKLY_PLAN,
  WEEKLY_PLAN_SETTING_KEY,
  createDailyTask,
  createWeeklyTask,
  isPlannerTime,
  isValidPlannerDate,
  moveDailyTask,
  parseDailyPlanner,
  parseWeeklyPlanner,
  serializeDailyPlanner,
  serializeWeeklyPlanner,
} from '../planner'

describe('planner validation helpers', () => {
  it('validates calendar dates and times', () => {
    expect(isValidPlannerDate('2026-12-18')).toBe(true)
    expect(isValidPlannerDate('2026-02-30')).toBe(false)
    expect(isValidPlannerDate('18-12-2026')).toBe(false)
    expect(isPlannerTime('09:30')).toBe(true)
    expect(isPlannerTime('24:00')).toBe(false)
    expect(isPlannerTime('9:30')).toBe(false)
  })

  it('keeps daily and weekly storage keys independent', () => {
    expect(DAILY_PLAN_SETTING_KEY).not.toBe(WEEKLY_PLAN_SETTING_KEY)
    expect(DAILY_PLAN_SETTING_KEY).not.toBe('schedule.weekly.v1')
    expect(WEEKLY_PLAN_SETTING_KEY).not.toBe('schedule.weekly.v1')
  })
})

describe('daily planner serialization', () => {
  it('round-trips tasks and keeps completion state', () => {
    const task = {
      ...createDailyTask('2026-12-18', 'Matematik çöz', '09:30', 'TYT denemesi'),
      completed: true,
      completedAt: '2026-12-18T10:00:00.000Z',
    }
    const parsed = parseDailyPlanner(serializeDailyPlanner({ tasks: [task] }))
    expect(parsed?.tasks).toHaveLength(1)
    expect(parsed?.tasks[0]).toMatchObject({
      id: task.id,
      date: '2026-12-18',
      title: 'Matematik çöz',
      time: '09:30',
      notes: 'TYT denemesi',
      completed: true,
    })
  })

  it('moves a daily task to another valid date only', () => {
    const task = createDailyTask('2026-12-18', 'Matematik çöz')
    const moved = moveDailyTask([task], task.id, '2026-12-20')
    expect(moved[0]).toMatchObject({ id: task.id, date: '2026-12-20' })
    expect(moved[0].updatedAt >= task.updatedAt).toBe(true)
    expect(moveDailyTask([task], task.id, '2026-13-40')).toEqual([task])
  })

  it('drops malformed tasks and returns null for invalid input', () => {
    expect(parseDailyPlanner('not json')).toBeNull()
    expect(parseDailyPlanner(serializeDailyPlanner(EMPTY_DAILY_PLAN))?.tasks).toEqual([])
    const parsed = parseDailyPlanner(JSON.stringify({
      tasks: [
        { id: 'ok', date: '2026-12-18', title: 'Görev', completed: false, time: '08:00', notes: '' },
        { id: 'bad-date', date: '2026-13-40', title: 'Görev', completed: false },
        { id: 'bad-title', date: '2026-12-18', title: '   ', completed: false },
      ],
    }))
    expect(parsed?.tasks).toHaveLength(1)
    expect(parsed?.tasks[0].id).toBe('ok')
  })
})

describe('weekly planner serialization', () => {
  it('round-trips weekday tasks and events', () => {
    const task = createWeeklyTask(2, 'task', 'Fizik tekrarı', '14:00', 'Kuvvet konusu')
    const event = createWeeklyTask(4, 'event', 'Deneme sınavı', '10:00', '')
    const parsed = parseWeeklyPlanner(serializeWeeklyPlanner({ tasks: [task, event] }))
    expect(parsed?.tasks).toHaveLength(2)
    expect(parsed?.tasks[0]).toMatchObject({ day: 2, kind: 'task', title: 'Fizik tekrarı' })
    expect(parsed?.tasks[1]).toMatchObject({ day: 4, kind: 'event', title: 'Deneme sınavı' })
  })

  it('drops invalid weekday entries and returns empty for valid empty data', () => {
    expect(parseWeeklyPlanner('not json')).toBeNull()
    expect(parseWeeklyPlanner(serializeWeeklyPlanner(EMPTY_WEEKLY_PLAN))?.tasks).toEqual([])
    const parsed = parseWeeklyPlanner(JSON.stringify({
      tasks: [
        { id: 'ok', day: 0, kind: 'event', title: 'Etkinlik', completed: true },
        { id: 'bad-day', day: 7, kind: 'task', title: 'Görev', completed: false },
        { id: 'bad-title', day: 1, kind: 'task', title: '', completed: false },
      ],
    }))
    expect(parsed?.tasks).toHaveLength(1)
    expect(parsed?.tasks[0]).toMatchObject({ id: 'ok', day: 0, kind: 'event', completed: true })
  })
})
