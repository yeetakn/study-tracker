import { describe, expect, it } from 'vitest'
import type { SyncedDataSnapshot } from '../../db/sync'
import {
  canonicalJson,
  mergeDriveSync,
  parseBaseline,
  signatureFor,
  validateDriveSyncDocument,
} from '../google/syncMerge'
import {
  buildCalendarEventPayload,
  buildCalendarPatchPayload,
  calendarEventIdForTask,
  calendarTaskSignature,
} from '../google/calendarSync'
import { isProtectedSettingKey } from '../google/constants'
import { createDailyTask, parseDailyPlanner, serializeDailyPlanner } from '../planner'

function makeSnapshot(): SyncedDataSnapshot {
  return {
    categories: [
      {
        id: 'cat-1',
        name: 'TYT',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    subjects: [
      {
        id: 'sub-1',
        name: 'Matematik',
        categoryId: 'cat-1',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    records: [
      {
        id: 'rec-1',
        date: '2026-12-01',
        subjectId: 'sub-1',
        topic: 'Problemler',
        questionCount: 20,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    resources: [],
    courseResources: [],
    settings: [
      {
        key: 'planner.daily.v1',
        value: JSON.stringify({ tasks: [] }),
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        key: 'google.clientId',
        value: 'secret-account-id.apps.googleusercontent.com',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ],
  }
}

describe('Drive sync three-way merge', () => {
  it('creates a remote document from local data on first sync', () => {
    const local = makeSnapshot()
    const result = mergeDriveSync(local, null, null, '2026-12-10T10:00:00.000Z', 'device-a')
    expect(result.document.format).toBe('calisma-defteri-drive-sync')
    expect(result.document.entities.categories['cat-1'].data).toBeDefined()
    expect(result.merged.records).toHaveLength(1)
    expect(result.baseline.entities.categories['cat-1']).toBe(signatureFor(local.categories[0]))
    expect(parseBaseline(JSON.parse(JSON.stringify(result.baseline)))).toEqual(result.baseline)
  })

  it('merges offline changes from two devices without data loss', () => {
    const base = makeSnapshot()
    const initial = mergeDriveSync(base, null, null, '2026-12-10T10:00:00.000Z', 'device-a')

    // Device A edits a category while offline.
    const localA = makeSnapshot()
    localA.categories[0] = {
      ...localA.categories[0],
      name: 'TYT Güncel',
      updatedAt: '2026-12-11T10:00:00.000Z',
    }
    const mergedA = mergeDriveSync(
      localA,
      initial.document,
      initial.baseline,
      '2026-12-11T10:05:00.000Z',
      'device-a',
    )

    // Device B adds a record while offline (same baseline as initial).
    const localB = makeSnapshot()
    localB.records.push({
      id: 'rec-2',
      date: '2026-12-02',
      subjectId: 'sub-1',
      topic: 'Türev',
      questionCount: 10,
      createdAt: '2026-12-11T11:00:00.000Z',
      updatedAt: '2026-12-11T11:00:00.000Z',
    })
    const mergedB = mergeDriveSync(
      localB,
      mergedA.document,
      initial.baseline,
      '2026-12-11T11:05:00.000Z',
      'device-b',
    )

    expect(mergedB.merged.categories[0].name).toBe('TYT Güncel')
    expect(mergedB.merged.records.map((record) => record.id).sort()).toEqual(['rec-1', 'rec-2'])
    expect(mergedB.conflictsAdded).toBe(0)
    expect(mergedB.document.entities.categories['cat-1'].data).toMatchObject({ name: 'TYT Güncel' })
  })

  it('propagates deletions with tombstones', () => {
    const base = makeSnapshot()
    const initial = mergeDriveSync(base, null, null, '2026-12-10T10:00:00.000Z', 'device-a')

    const localA = makeSnapshot()
    localA.records = []
    const mergedA = mergeDriveSync(
      localA,
      initial.document,
      initial.baseline,
      '2026-12-11T10:00:00.000Z',
      'device-a',
    )
    expect(mergedA.document.entities.records['rec-1']).toMatchObject({ deleted: true })
    expect(mergedA.merged.records).toHaveLength(0)

    const localB = makeSnapshot()
    const mergedB = mergeDriveSync(
      localB,
      mergedA.document,
      initial.baseline,
      '2026-12-11T10:05:00.000Z',
      'device-b',
    )
    expect(mergedB.merged.records).toHaveLength(0)
    expect(mergedB.baseline.entities.records['rec-1']).toBeNull()
  })

  it('resolves conflicts deterministically and preserves the losing version', () => {
    const base = makeSnapshot()
    const initial = mergeDriveSync(base, null, null, '2026-12-10T10:00:00.000Z', 'device-a')

    const localA = makeSnapshot()
    localA.categories[0] = {
      ...localA.categories[0],
      name: 'A sürümü',
      updatedAt: '2026-12-11T10:00:00.000Z',
    }
    const mergedA = mergeDriveSync(
      localA,
      initial.document,
      initial.baseline,
      '2026-12-11T10:01:00.000Z',
      'device-a',
    )

    const localB = makeSnapshot()
    localB.categories[0] = {
      ...localB.categories[0],
      name: 'B sürümü',
      updatedAt: '2026-12-11T10:00:00.000Z',
    }
    // Same entity timestamp: the lexicographically larger device id wins on both sides.
    const mergedB = mergeDriveSync(
      localB,
      mergedA.document,
      initial.baseline,
      '2026-12-11T10:02:00.000Z',
      'device-b',
    )
    const mergedAAgain = mergeDriveSync(
      localA,
      mergedB.document,
      mergedA.baseline,
      '2026-12-11T10:03:00.000Z',
      'device-a',
    )
    expect(mergedB.merged.categories[0].name).toBe('B sürümü')
    expect(mergedAAgain.merged.categories[0].name).toBe('B sürümü')
    expect(mergedB.conflictsAdded).toBe(1)
    expect(mergedB.document.conflicts?.at(-1)).toMatchObject({
      collection: 'categories',
      key: 'cat-1',
      kept: 'local',
    })
    expect(mergedAAgain.conflictsAdded).toBe(0)
  })

  it('rejects malformed remote documents and keeps signatures stable', () => {
    expect(() => validateDriveSyncDocument({ format: 'wrong' })).toThrow()
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }))
    expect(signatureFor({ a: 1 })).toBe(signatureFor({ a: 1 }))
    expect(signatureFor({ a: 1 })).not.toBe(signatureFor({ a: 2 }))
  })

  it('deduplicates independently seeded curriculum rows across devices and stays idempotent', () => {
    const deviceA: SyncedDataSnapshot = {
      ...makeSnapshot(),
      settings: [
        {
          key: 'study.topics',
          value: JSON.stringify([{
            id: 'topic-a',
            subjectId: 'sub-1',
            name: 'Problemler',
            completed: true,
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
          }]),
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    }
    const initial = mergeDriveSync(deviceA, null, null, '2026-12-10T10:00:00.000Z', 'device-a')

    // Device B independently seeded the same Turkish curriculum with new IDs.
    const deviceB = makeSnapshot()
    deviceB.categories = [{
      id: 'cat-b',
      name: ' tyt ',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    }]
    deviceB.subjects = [{
      id: 'sub-b',
      name: 'Matematik',
      categoryId: 'cat-b',
      createdAt: '2026-12-01T10:00:00.000Z',
    }]
    deviceB.records = [{
      ...deviceB.records[0],
      id: 'rec-b',
      subjectId: 'sub-b',
    }]
    deviceB.settings = [{
      key: 'study.topics',
      value: JSON.stringify([{
        id: 'topic-b',
        subjectId: 'sub-b',
        name: 'Problemler',
        completed: false,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      }]),
      updatedAt: '2026-12-01T10:00:00.000Z',
    }]

    const mergedB = mergeDriveSync(
      deviceB,
      initial.document,
      null,
      '2026-12-11T10:00:00.000Z',
      'device-b',
    )
    expect(mergedB.merged.categories).toHaveLength(1)
    expect(mergedB.merged.subjects).toHaveLength(1)
    expect(mergedB.merged.records).toHaveLength(2)
    const survivorSubjectId = mergedB.merged.subjects[0].id
    expect(mergedB.merged.records.every((record) => record.subjectId === survivorSubjectId)).toBe(true)
    const topics = JSON.parse(
      mergedB.merged.settings.find((setting) => setting.key === 'study.topics')?.value as string,
    ) as Array<{ subjectId: string; name: string; completed: boolean }>
    expect(topics).toHaveLength(1)
    expect(topics[0]).toMatchObject({ subjectId: survivorSubjectId, name: 'Problemler', completed: true })

    // Re-running sync on both sides must not create duplicates again.
    const repeatB = mergeDriveSync(
      mergedB.merged,
      mergedB.document,
      mergedB.baseline,
      '2026-12-12T10:00:00.000Z',
      'device-b',
    )
    expect(repeatB.merged.categories).toHaveLength(1)
    expect(repeatB.merged.subjects).toHaveLength(1)
    expect(JSON.parse(repeatB.merged.settings.find((setting) => setting.key === 'study.topics')?.value as string)).toHaveLength(1)
    const repeatA = mergeDriveSync(
      { ...deviceA, categories: mergedB.merged.categories, subjects: mergedB.merged.subjects, records: mergedB.merged.records, settings: mergedB.merged.settings },
      repeatB.document,
      initial.baseline,
      '2026-12-12T10:05:00.000Z',
      'device-a',
    )
    expect(repeatA.merged.categories).toHaveLength(1)
    expect(repeatA.merged.subjects).toHaveLength(1)
  })

  it('ignores malformed study topic rows instead of crashing the merge', () => {
    const local = makeSnapshot()
    local.settings = [{
      key: 'study.topics',
      value: JSON.stringify([
        null,
        { id: 'bad', subjectId: 'sub-1', name: 'Eksik', completed: 'yes' },
        {
          id: 'topic-1',
          subjectId: 'sub-1',
          name: 'Problemler',
          completed: true,
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ]),
      updatedAt: '2026-12-01T10:00:00.000Z',
    }]
    const result = mergeDriveSync(local, null, null, '2026-12-10T10:00:00.000Z', 'device-a')
    const topics = JSON.parse(
      result.merged.settings.find((setting) => setting.key === 'study.topics')?.value as string,
    ) as Array<{ id: string }>
    expect(topics.map((topic) => topic.id)).toEqual(['topic-1'])
  })

  it('keeps Google-owned settings out of Drive sync data', () => {
    expect(isProtectedSettingKey('google.clientId')).toBe(true)
    expect(isProtectedSettingKey('google.clientSecret')).toBe(true)
    expect(isProtectedSettingKey('google.sync.status')).toBe(true)
    expect(isProtectedSettingKey('planner.daily.v1')).toBe(false)
  })
})

describe('Daily planner calendar fields', () => {
  it('round-trips end time and calendar opt-in', () => {
    const task = createDailyTask('2026-12-18', 'Fizik', '09:30', 'Kuvvet', '10:45', true)
    const parsed = parseDailyPlanner(serializeDailyPlanner({ tasks: [task] }))
    expect(parsed?.tasks[0]).toMatchObject({
      time: '09:30',
      endTime: '10:45',
      calendarSync: true,
    })
  })

  it('preserves opt-out and drops invalid end times', () => {
    const parsed = parseDailyPlanner(JSON.stringify({
      tasks: [{
        id: 'task-1',
        date: '2026-12-18',
        title: 'Görev',
        completed: false,
        time: '09:00',
        endTime: '25:00',
        calendarSync: false,
      }],
    }))
    expect(parsed?.tasks[0].calendarSync).toBe(false)
    expect(parsed?.tasks[0].endTime).toBeUndefined()
  })
})

describe('Google Calendar event mapping', () => {
  it('creates deterministic base32hex event ids', async () => {
    const id = await calendarEventIdForTask('123e4567-e89b-12d3-a456-426614174000')
    expect(id).toBe('cd123e4567e89b12d3a456426614174000')
    expect(id).toMatch(/^[a-v0-9]+$/)
    const other = await calendarEventIdForTask('custom-task-id')
    expect(other).toBe(await calendarEventIdForTask('custom-task-id'))
    expect(other).toMatch(/^[a-v0-9]+$/)
    expect(other.length).toBeLessThanOrEqual(1024)
  })

  it('maps timed tasks with start/end and description', () => {
    const task = createDailyTask('2026-12-18', 'Matematik', '09:30', '40 soru', '10:45', true)
    const payload = buildCalendarEventPayload(task, 'event-id') as {
      id: string
      summary: string
      description: string
      start: { dateTime: string }
      end: { dateTime: string }
      extendedProperties: { private: Record<string, string> }
    }
    expect(payload.id).toBe('event-id')
    expect(payload.summary).toBe('Matematik')
    expect(payload.description).toBe('40 soru')
    expect(new Date(payload.end.dateTime).getTime() - new Date(payload.start.dateTime).getTime()).toBe(75 * 60 * 1000)
    expect(payload.extendedProperties.private).toMatchObject({
      app: 'calisma-defteri',
      taskId: task.id,
    })
  })

  it('uses an all-day event when the task has no time (never a random hour)', () => {
    const task = { ...createDailyTask('2026-12-18', 'Tekrar', '', '', '', true) }
    const payload = buildCalendarEventPayload(task) as {
      start: { date?: string; dateTime?: string }
      end: { date?: string; dateTime?: string }
    }
    expect(payload.start).toEqual({ date: '2026-12-18' })
    expect(payload.end).toEqual({ date: '2026-12-19' })
    expect(payload.start.dateTime).toBeUndefined()
  })

  it('clears the opposite format field in patch payloads for all-day/timed conversion', () => {
    const timed = createDailyTask('2026-12-18', 'Matematik', '09:30', '', '10:45', true)
    const timedPatch = buildCalendarPatchPayload(timed) as {
      start: { dateTime: string; date: null }
      end: { dateTime: string; date: null }
    }
    expect(timedPatch.start.dateTime).toBeDefined()
    expect(timedPatch.start.date).toBeNull()
    expect(timedPatch.end.date).toBeNull()

    const allDay = createDailyTask('2026-12-18', 'Tekrar', '', '', '', true)
    const allDayPatch = buildCalendarPatchPayload(allDay) as {
      start: { date: string; dateTime: null }
      end: { date: string; dateTime: null }
    }
    expect(allDayPatch.start.date).toBe('2026-12-18')
    expect(allDayPatch.start.dateTime).toBeNull()
    expect(allDayPatch.end.dateTime).toBeNull()
  })

  it('ignores completion changes in the calendar content signature', () => {
    const task = createDailyTask('2026-12-18', 'Matematik', '09:30', '40 soru', '10:45', true)
    const completed = {
      ...task,
      completed: true,
      completedAt: '2026-12-18T12:00:00.000Z',
      updatedAt: '2026-12-18T12:00:00.000Z',
    }
    expect(calendarTaskSignature(task)).toBe(calendarTaskSignature(completed))
    expect(calendarTaskSignature(task)).not.toBe(calendarTaskSignature({ ...task, title: 'Fizik' }))
  })
})
