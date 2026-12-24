import type {
  DailyPlanner,
  DailyPlannerTask,
  PlannerTaskKind,
  WeeklyPlanner,
  WeeklyPlannerTask,
} from '../types/planner'
import { dateFromKey } from '../utils/datetime'
import { createId } from '../utils/id'

export const DAILY_PLAN_SETTING_KEY = 'planner.daily.v1'
export const WEEKLY_PLAN_SETTING_KEY = 'planner.weekly.v1'

export const EMPTY_DAILY_PLAN: DailyPlanner = { tasks: [] }
export const EMPTY_WEEKLY_PLAN: WeeklyPlanner = { tasks: [] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isValidPlannerDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = dateFromKey(value)
  return date.getFullYear() === Number(value.slice(0, 4)) &&
    date.getMonth() + 1 === Number(value.slice(5, 7)) &&
    date.getDate() === Number(value.slice(8, 10))
}

export function isPlannerTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function createDailyTask(
  date: string,
  title: string,
  time = '',
  notes = '',
  endTime = '',
  calendarSync = true,
): DailyPlannerTask {
  const now = new Date().toISOString()
  return {
    id: createId(),
    date,
    title: title.trim(),
    notes: notes.trim(),
    time: isPlannerTime(time) ? time : '',
    ...(isPlannerTime(endTime) ? { endTime } : {}),
    completed: false,
    calendarSync,
    createdAt: now,
    updatedAt: now,
  }
}

export function moveDailyTask(tasks: DailyPlannerTask[], taskId: string, nextDate: string): DailyPlannerTask[] {
  if (!isValidPlannerDate(nextDate)) return tasks
  const now = new Date().toISOString()
  return tasks.map((task) => task.id === taskId
    ? { ...task, date: nextDate, updatedAt: now }
    : task)
}

export function createWeeklyTask(
  day: number,
  kind: PlannerTaskKind,
  title: string,
  time = '',
  notes = '',
): WeeklyPlannerTask {
  const now = new Date().toISOString()
  return {
    id: createId(),
    day,
    kind,
    title: title.trim(),
    notes: notes.trim(),
    time: isPlannerTime(time) ? time : '',
    completed: false,
    createdAt: now,
    updatedAt: now,
  }
}

function readTaskBase(record: Record<string, unknown>) {
  if (
    typeof record.id !== 'string' || record.id.length === 0 ||
    typeof record.title !== 'string' || record.title.trim().length === 0 ||
    typeof record.completed !== 'boolean'
  ) {
    return null
  }

  const time = record.time === '' || record.time === undefined
    ? ''
    : (isPlannerTime(record.time) ? record.time : '')
  const notes = typeof record.notes === 'string' ? record.notes : ''
  const completedAt = typeof record.completedAt === 'string' ? record.completedAt : undefined
  const createdAt = typeof record.createdAt === 'string' ? record.createdAt : ''
  const updatedAt = typeof record.updatedAt === 'string' ? record.updatedAt : ''
  const endTime = record.endTime === '' || record.endTime === undefined
    ? ''
    : (isPlannerTime(record.endTime) ? record.endTime : '')
  const calendarSync = typeof record.calendarSync === 'boolean' ? record.calendarSync : undefined

  return {
    id: record.id,
    title: record.title.trim(),
    notes,
    time,
    ...(endTime ? { endTime } : {}),
    completed: record.completed,
    ...(completedAt ? { completedAt } : {}),
    ...(calendarSync !== undefined ? { calendarSync } : {}),
    createdAt,
    updatedAt,
  }
}

export function parseDailyPlanner(value: string): DailyPlanner | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (!isRecord(parsed) || !Array.isArray(parsed.tasks)) return null
    const tasks = parsed.tasks.flatMap((item): DailyPlannerTask[] => {
      if (!isRecord(item) || !isValidPlannerDate(item.date)) return []
      const base = readTaskBase(item)
      if (!base) return []
      return [{ ...base, date: item.date }]
    })
    return { tasks }
  } catch {
    return null
  }
}

export function parseWeeklyPlanner(value: string): WeeklyPlanner | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (!isRecord(parsed) || !Array.isArray(parsed.tasks)) return null
    const tasks = parsed.tasks.flatMap((item): WeeklyPlannerTask[] => {
      if (!isRecord(item)) return []
      const day = item.day
      if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) return []
      const base = readTaskBase(item)
      if (!base) return []
      const kind: PlannerTaskKind = item.kind === 'event' ? 'event' : 'task'
      return [{ ...base, day, kind }]
    })
    return { tasks }
  } catch {
    return null
  }
}

export function serializeDailyPlanner(planner: DailyPlanner): string {
  return JSON.stringify(planner)
}

export function serializeWeeklyPlanner(planner: WeeklyPlanner): string {
  return JSON.stringify(planner)
}
