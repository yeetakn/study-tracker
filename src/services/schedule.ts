import type {
  ScheduleClass,
  ScheduleMeeting,
  WeeklySchedule,
} from '../types/schedule'
import { createId } from '../utils/id'

export interface SchedulePaletteItem {
  background: string
  accent: string
}

export const SCHEDULE_PALETTE: SchedulePaletteItem[] = [
  { background: '#dce7e0', accent: '#6f8878' },
  { background: '#d8e9ee', accent: '#6b91a1' },
  { background: '#ffe6cc', accent: '#c58b55' },
  { background: '#f7d9d2', accent: '#c77f70' },
  { background: '#e5def1', accent: '#8e7baa' },
  { background: '#efd9e5', accent: '#b17f98' },
  { background: '#faedbd', accent: '#b49a4b' },
  { background: '#d2eee4', accent: '#61a38a' },
  { background: '#dfe4e8', accent: '#7b8998' },
  { background: '#eadbd2', accent: '#a47f6a' },
]

export const WEEKDAYS = [
  { tr: 'Pazartesi', en: 'Monday', shortTr: 'Pzt', shortEn: 'Mon', code: 'MO' },
  { tr: 'Salı', en: 'Tuesday', shortTr: 'Sal', shortEn: 'Tue', code: 'TU' },
  { tr: 'Çarşamba', en: 'Wednesday', shortTr: 'Çar', shortEn: 'Wed', code: 'WE' },
  { tr: 'Perşembe', en: 'Thursday', shortTr: 'Per', shortEn: 'Thu', code: 'TH' },
  { tr: 'Cuma', en: 'Friday', shortTr: 'Cum', shortEn: 'Fri', code: 'FR' },
  { tr: 'Cumartesi', en: 'Saturday', shortTr: 'Cmt', shortEn: 'Sat', code: 'SA' },
  { tr: 'Pazar', en: 'Sunday', shortTr: 'Paz', shortEn: 'Sun', code: 'SU' },
] as const

export const SCHEDULE_SETTING_KEY = 'schedule.weekly.v1'

export const DEFAULT_SCHEDULE: WeeklySchedule = {
  studentName: '',
  title: 'Haftalık Çalışma Programı',
  term: '',
  startTime: '06:00',
  endTime: '22:00',
  use12Hour: false,
  showWeekends: true,
  classes: [],
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

export function formatScheduleTime(
  value: string,
  use12Hour: boolean,
  language: 'tr' | 'en',
): string {
  const [hour, minute] = value.split(':').map(Number)
  if (!use12Hour) return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  const suffix = hour < 12 ? 'AM' : 'PM'
  const displayHour = hour % 12 || 12
  return language === 'tr'
    ? `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`
    : `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

export function visibleDays(schedule: WeeklySchedule): number[] {
  return schedule.showWeekends ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]
}

export interface PositionedMeeting {
  classItem: ScheduleClass
  meeting: ScheduleMeeting
  start: number
  end: number
  lane: number
  laneCount: number
}

/** Lays out the meetings of one weekday, clamping to the visible range and
 * assigning overlapping events to separate lanes. */
export function meetingsForDay(
  classes: ScheduleClass[],
  day: number,
  visibleStart: number,
  visibleEnd: number,
): PositionedMeeting[] {
  const items = classes.flatMap((classItem) =>
    classItem.meetings
      .filter((meeting) => meeting.days.includes(day))
      .map((meeting) => ({
        classItem,
        meeting,
        start: Math.max(timeToMinutes(meeting.startTime), visibleStart),
        end: Math.min(timeToMinutes(meeting.endTime), visibleEnd),
      }))
      .filter((meeting) => meeting.end > meeting.start),
  ).sort((a, b) => a.start - b.start || a.end - b.end)

  const laneEnds: number[] = []
  const assigned = items.map((item) => {
    let lane = laneEnds.findIndex((end) => end <= item.start)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = item.end
    return { ...item, lane }
  })
  const clusters: typeof assigned[] = []
  let currentCluster: typeof assigned = []
  let clusterEnd = -Infinity
  for (const item of assigned) {
    if (currentCluster.length > 0 && item.start >= clusterEnd) {
      clusters.push(currentCluster)
      currentCluster = []
      clusterEnd = -Infinity
    }
    currentCluster.push(item)
    clusterEnd = Math.max(clusterEnd, item.end)
  }
  if (currentCluster.length > 0) clusters.push(currentCluster)
  return clusters.flatMap((cluster) => {
    const laneCount = Math.max(...cluster.map((item) => item.lane)) + 1
    return cluster.map((item) => ({ ...item, laneCount }))
  })
}

export function createMeeting(
  days: number[] = [0, 2, 4],
  startTime = '09:00',
  endTime = '10:00',
): ScheduleMeeting {
  return { id: createId(), days, startTime, endTime }
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function parseSchedule(value: string): WeeklySchedule | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object') return null
    const candidate = parsed as Partial<WeeklySchedule>
    if (
      typeof candidate.title !== 'string' ||
      typeof candidate.studentName !== 'string' ||
      typeof candidate.term !== 'string' ||
      !isTime(candidate.startTime) ||
      !isTime(candidate.endTime) ||
      typeof candidate.use12Hour !== 'boolean' ||
      typeof candidate.showWeekends !== 'boolean' ||
      !Array.isArray(candidate.classes)
    ) {
      return null
    }

    const classes: ScheduleClass[] = candidate.classes.flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const record = item as ScheduleClass
      if (
        typeof record.id !== 'string' ||
        typeof record.name !== 'string' ||
        typeof record.teacher !== 'string' ||
        typeof record.room !== 'string' ||
        typeof record.color !== 'string' ||
        !Array.isArray(record.meetings)
      ) return []

      const meetings = record.meetings.filter((meeting) =>
        Boolean(meeting) &&
        typeof meeting.id === 'string' &&
        Array.isArray(meeting.days) &&
        meeting.days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
        isTime(meeting.startTime) &&
        isTime(meeting.endTime) &&
        timeToMinutes(meeting.endTime) > timeToMinutes(meeting.startTime),
      )
      if (meetings.length === 0) return []
      return [{ ...record, meetings }]
    })

    return { ...DEFAULT_SCHEDULE, ...candidate, classes }
  } catch {
    return null
  }
}

export function serializeSchedule(schedule: WeeklySchedule): string {
  return JSON.stringify(schedule)
}
