import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SCHEDULE,
  formatScheduleTime,
  isTime,
  meetingsForDay,
  parseSchedule,
  serializeSchedule,
  timeToMinutes,
  visibleDays,
} from '../schedule'
import type { ScheduleClass } from '../../types/schedule'

describe('timeToMinutes', () => {
  it('converts HH:MM to minutes', () => {
    expect(timeToMinutes('00:00')).toBe(0)
    expect(timeToMinutes('09:30')).toBe(570)
    expect(timeToMinutes('23:59')).toBe(1439)
  })
})

describe('formatScheduleTime', () => {
  it('keeps 24h when use12Hour is false', () => {
    expect(formatScheduleTime('13:05', false, 'tr')).toBe('13:05')
  })

  it('formats 12h with AM/PM', () => {
    expect(formatScheduleTime('13:05', true, 'tr')).toBe('1:05 PM')
    expect(formatScheduleTime('00:30', true, 'tr')).toBe('12:30 AM')
  })
})

describe('isTime', () => {
  it('accepts valid times and rejects invalid ones', () => {
    expect(isTime('08:00')).toBe(true)
    expect(isTime('23:59')).toBe(true)
    expect(isTime('24:00')).toBe(false)
    expect(isTime('8:00')).toBe(false)
    expect(isTime('abc')).toBe(false)
  })
})

describe('visibleDays', () => {
  it('includes or excludes weekends', () => {
    expect(visibleDays({ ...DEFAULT_SCHEDULE, showWeekends: true })).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(visibleDays({ ...DEFAULT_SCHEDULE, showWeekends: false })).toEqual([0, 1, 2, 3, 4])
  })
})

describe('parseSchedule / serializeSchedule', () => {
  it('round-trips the default schedule', () => {
    const parsed = parseSchedule(serializeSchedule(DEFAULT_SCHEDULE))
    expect(parsed).not.toBeNull()
    expect(parsed?.title).toBe(DEFAULT_SCHEDULE.title)
    expect(parsed?.classes).toEqual([])
  })

  it('returns null for malformed or invalid input', () => {
    expect(parseSchedule('not json')).toBeNull()
    expect(parseSchedule('{}')).toBeNull()
  })

  it('keeps valid classes and drops invalid meetings', () => {
    const schedule = {
      ...DEFAULT_SCHEDULE,
      classes: [
        {
          id: 'c1',
          name: 'Matematik',
          teacher: '',
          room: '',
          color: '#dce7e0',
          meetings: [
            { id: 'm1', days: [0], startTime: '09:00', endTime: '10:00' },
            { id: 'm2', days: [1], startTime: '10:00', endTime: '10:00' },
          ],
        },
      ],
    }
    const parsed = parseSchedule(JSON.stringify(schedule))
    expect(parsed?.classes).toHaveLength(1)
    expect(parsed?.classes[0].meetings).toHaveLength(1)
    expect(parsed?.classes[0].meetings[0].id).toBe('m1')
  })
})

describe('meetingsForDay', () => {
  const classes: ScheduleClass[] = [
    {
      id: 'c1',
      name: 'A',
      teacher: '',
      room: '',
      color: '#dce7e0',
      meetings: [{ id: 'm1', days: [0], startTime: '09:00', endTime: '11:00' }],
    },
    {
      id: 'c2',
      name: 'B',
      teacher: '',
      room: '',
      color: '#d8e9ee',
      meetings: [{ id: 'm2', days: [0], startTime: '10:00', endTime: '12:00' }],
    },
  ]

  it('assigns overlapping events to separate lanes', () => {
    const positioned = meetingsForDay(classes, 0, 0, 24 * 60)
    expect(positioned).toHaveLength(2)
    expect(positioned[0].laneCount).toBe(2)
    expect(positioned[1].laneCount).toBe(2)
    expect(positioned[0].lane).not.toBe(positioned[1].lane)
  })

  it('gives non-overlapping events their own full-width lane group', () => {
    const withLater = [
      ...classes,
      {
        id: 'c3',
        name: 'C',
        teacher: '',
        room: '',
        color: '#ffe6cc',
        meetings: [{ id: 'm3', days: [0], startTime: '13:00', endTime: '14:00' }],
      },
    ]
    const positioned = meetingsForDay(withLater, 0, 0, 24 * 60)
    expect(positioned.find((item) => item.meeting.id === 'm3')?.laneCount).toBe(1)
    expect(positioned.find((item) => item.meeting.id === 'm1')?.laneCount).toBe(2)
  })

  it('clamps to the visible range and drops fully hidden events', () => {
    const positioned = meetingsForDay(classes, 0, 11 * 60, 24 * 60)
    expect(positioned).toHaveLength(1)
    expect(positioned[0].meeting.id).toBe('m2')
    expect(positioned[0].start).toBe(11 * 60)
  })
})
