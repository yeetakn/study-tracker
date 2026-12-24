import { getSettings, saveSetting } from '../../db/database'
import type { CalendarEventLink, CalendarLinkMap } from '../../types/google'
import type { DailyPlanner, DailyPlannerTask } from '../../types/planner'
import {
  DAILY_PLAN_SETTING_KEY,
  EMPTY_DAILY_PLAN,
  createDailyTask,
  parseDailyPlanner,
  serializeDailyPlanner,
} from '../planner'
import { dateFromKey, dateKey } from '../../utils/datetime'
import { createId } from '../../utils/id'
import { GOOGLE_CALENDAR_LINKS_KEY } from './constants'
import { googleFetch, readGoogleError } from './oauth'
import { signatureFor } from './syncMerge'

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const APP_TAG = 'calisma-defteri'

interface GoogleEventDateTime {
  date?: string
  dateTime?: string
  timeZone?: string
}

export interface GoogleCalendarEvent {
  id: string
  status?: string
  summary?: string
  description?: string
  start?: GoogleEventDateTime
  end?: GoogleEventDateTime
  created?: string
  updated?: string
  extendedProperties?: {
    private?: Record<string, string>
  }
}

export function calendarTaskSignature(task: DailyPlannerTask): string {
  return signatureFor({
    date: task.date,
    title: task.title,
    notes: task.notes,
    time: task.time,
    endTime: task.endTime ?? '',
  })
}

function isBase32Hex(value: string): boolean {
  return /^[a-v0-9]+$/.test(value)
}

/** Deterministic Calendar event id derived from the local task id. */
export async function calendarEventIdForTask(taskId: string): Promise<string> {
  const uuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
  if (uuid.test(taskId)) {
    return `cd${taskId.replaceAll('-', '').toLowerCase()}`
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(taskId))
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  const candidate = `cd${hex.slice(0, 32)}`
  return isBase32Hex(candidate) ? candidate : `cd${createId().replaceAll('-', '').toLowerCase()}`
}

function nextDateKey(value: string): string {
  const date = dateFromKey(value)
  date.setDate(date.getDate() + 1)
  return dateKey(date)
}

function combineLocalDateTime(date: string, time: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hours, minutes] = time.split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes, 0, 0)
}

function taskStartEnd(task: DailyPlannerTask): { start: Date; end: Date } {
  const start = combineLocalDateTime(task.date, task.time || '00:00')
  let end: Date
  if (task.time && task.endTime) {
    end = combineLocalDateTime(task.date, task.endTime)
    if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 60 * 60 * 1000)
  } else {
    end = new Date(start.getTime() + 60 * 60 * 1000)
  }
  return { start, end }
}

/** Builds the Google Calendar API event payload for a daily task. */
export function buildCalendarEventPayload(
  task: DailyPlannerTask,
  includeId?: string,
): Record<string, unknown> {
  const startEnd = task.time ? taskStartEnd(task) : null
  const extendedProperties = {
    private: { app: APP_TAG, taskId: task.id },
  }
  return {
    ...(includeId ? { id: includeId } : {}),
    summary: task.title,
    description: task.notes,
    ...(startEnd
      ? {
          start: { dateTime: startEnd.start.toISOString() },
          end: { dateTime: startEnd.end.toISOString() },
        }
      : {
          start: { date: task.date },
          end: { date: nextDateKey(task.date) },
        }),
    extendedProperties,
  }
}

/**
 * Patch payload clears the opposite start/end format field with an explicit
 * null. Google merges nested PATCH objects, so without this an all-day <-> timed
 * conversion leaves both `date` and `dateTime` set and the API rejects it.
 */
export function buildCalendarPatchPayload(task: DailyPlannerTask): Record<string, unknown> {
  const payload = buildCalendarEventPayload(task)
  const start = payload.start as Record<string, unknown>
  const end = payload.end as Record<string, unknown>
  const cleared = 'dateTime' in start ? { date: null } : { dateTime: null }
  return {
    ...payload,
    start: { ...start, ...cleared },
    end: { ...end, ...cleared },
  }
}

function eventStartEndToTaskFields(event: GoogleCalendarEvent): Pick<DailyPlannerTask, 'date' | 'time' | 'endTime'> | null {
  const start = event.start
  const end = event.end
  if (!start) return null
  if (start.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start.date)) return null
    return { date: start.date, time: '' }
  }
  if (!start.dateTime) return null
  const startDate = new Date(start.dateTime)
  if (Number.isNaN(startDate.getTime())) return null
  const date = dateKey(startDate)
  const time = `${String(startDate.getHours()).padStart(2, '0')}:${String(startDate.getMinutes()).padStart(2, '0')}`
  let endTime: string | undefined
  if (end?.dateTime) {
    const endDate = new Date(end.dateTime)
    if (!Number.isNaN(endDate.getTime()) && endDate.getTime() > startDate.getTime()) {
      if (dateKey(endDate) === date) {
        const value = `${String(endDate.getHours()).padStart(2, '0')}:${String(endDate.getMinutes()).padStart(2, '0')}`
        if (value > time) endTime = value
      }
    }
  }
  return { date, time, ...(endTime ? { endTime } : {}) }
}

function eventContentFields(event: GoogleCalendarEvent): Pick<DailyPlannerTask, 'title' | 'notes'> {
  return {
    title: (event.summary ?? '').trim() || 'Google Takvim etkinliği',
    notes: event.description ?? '',
  }
}

function eventUpdated(event: GoogleCalendarEvent | undefined, fallback: string): string {
  return event?.updated && Number.isFinite(Date.parse(event.updated))
    ? event.updated
    : fallback
}

function isCancelled(event: GoogleCalendarEvent | undefined): boolean {
  return !event || event.status === 'cancelled'
}

function applyEventToTask(
  task: DailyPlannerTask,
  event: GoogleCalendarEvent,
  now: string,
): DailyPlannerTask | null {
  const fields = eventStartEndToTaskFields(event)
  if (!fields) return null
  const content = eventContentFields(event)
  return {
    ...task,
    ...content,
    date: fields.date,
    time: fields.time,
    ...(fields.endTime ? { endTime: fields.endTime } : { endTime: undefined }),
    calendarSync: true,
    updatedAt: eventUpdated(event, now),
  }
}

function createTaskFromEvent(event: GoogleCalendarEvent, now: string): DailyPlannerTask | null {
  const fields = eventStartEndToTaskFields(event)
  if (!fields) return null
  const content = eventContentFields(event)
  const createdAt = event.created && Number.isFinite(Date.parse(event.created)) ? event.created : now
  return {
    id: createId(),
    ...fields,
    ...content,
    completed: false,
    calendarSync: true,
    createdAt,
    updatedAt: eventUpdated(event, now),
  }
}

function conflictCopyFromTask(task: DailyPlannerTask, label: string, now: string): DailyPlannerTask {
  return {
    ...createDailyTask(
      task.date,
      `${task.title} (${label})`,
      task.time,
      task.notes,
      task.endTime ?? '',
      false,
    ),
    completed: task.completed,
    createdAt: now,
    updatedAt: now,
  }
}

function eventSignatureFromTask(task: DailyPlannerTask): string {
  return calendarTaskSignature(task)
}

function parseLinks(raw: unknown): CalendarLinkMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const links: CalendarLinkMap = {}
  for (const [taskId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue
    const candidate = value as Partial<CalendarEventLink>
    if (
      typeof candidate.taskId !== 'string' ||
      typeof candidate.eventId !== 'string' ||
      typeof candidate.baseSignature !== 'string' ||
      typeof candidate.syncedAt !== 'string'
    ) {
      continue
    }
    links[taskId] = {
      taskId: candidate.taskId,
      eventId: candidate.eventId,
      baseSignature: candidate.baseSignature,
      ...(typeof candidate.remoteUpdatedAt === 'string'
        ? { remoteUpdatedAt: candidate.remoteUpdatedAt }
        : {}),
      syncedAt: candidate.syncedAt,
    }
  }
  return links
}

async function listCalendarEvents(timeMin: string, timeMax: string): Promise<GoogleCalendarEvent[]> {
  const events: GoogleCalendarEvent[] = []
  let pageToken: string | undefined
  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: 'true',
      showDeleted: 'true',
      maxResults: '2500',
      fields: 'nextPageToken,items(id,status,summary,description,start,end,created,updated,extendedProperties)',
    })
    if (pageToken) params.set('pageToken', pageToken)
    const response = await googleFetch(`${CALENDAR_API}?${params.toString()}`)
    if (!response.ok) {
      throw new Error(await readGoogleError(response, 'Google Calendar etkinlikleri alınamadı'))
    }
    const data = await response.json() as { items?: GoogleCalendarEvent[]; nextPageToken?: string }
    events.push(...(data.items ?? []))
    if (!data.nextPageToken) break
    pageToken = data.nextPageToken
  }
  return events
}

async function getCalendarEvent(eventId: string): Promise<GoogleCalendarEvent | null> {
  const response = await googleFetch(
    `${CALENDAR_API}/${encodeURIComponent(eventId)}?fields=id,status,summary,description,start,end,created,updated,extendedProperties`,
  )
  if (response.status === 404 || response.status === 410) return null
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Calendar etkinliği okunamadı'))
  }
  return response.json() as Promise<GoogleCalendarEvent>
}

async function patchCalendarEvent(
  task: DailyPlannerTask,
  eventId: string,
  now: string,
): Promise<{ event: GoogleCalendarEvent; eventId: string } | null> {
  const response = await googleFetch(
    `${CALENDAR_API}/${encodeURIComponent(eventId)}?sendUpdates=none&fields=id,status,summary,description,start,end,created,updated,extendedProperties`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildCalendarPatchPayload(task)),
    },
  )
  if (response.status === 404 || response.status === 410) return null
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Calendar etkinliği güncellenemedi'))
  }
  const event = await response.json() as GoogleCalendarEvent
  return { event: { ...event, updated: event.updated ?? now }, eventId }
}

async function insertCalendarEvent(
  task: DailyPlannerTask,
  eventId: string,
  now: string,
): Promise<{ event: GoogleCalendarEvent; eventId: string }> {
  // First try the deterministic id so multiple devices converge on one event.
  let candidateId = eventId
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await googleFetch(
      `${CALENDAR_API}?sendUpdates=none&fields=id,status,summary,description,start,end,created,updated,extendedProperties`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildCalendarEventPayload(task, candidateId)),
      },
    )
    if (response.status === 409) {
      const existing = await getCalendarEvent(candidateId)
      if (existing && !isCancelled(existing)) {
        // The deterministic event already exists (for example after a local
        // move or a lost link). Update it instead of leaving stale dates behind.
        const patched = await patchCalendarEvent(task, candidateId, now)
        if (patched) return patched
      }
      candidateId = `${eventId.slice(0, 20)}${Date.now().toString(32)}`
      continue
    }
    if (!response.ok) {
      throw new Error(await readGoogleError(response, 'Google Calendar etkinliği oluşturulamadı'))
    }
    const event = await response.json() as GoogleCalendarEvent
    return {
      event: { ...event, updated: event.updated ?? now },
      eventId: candidateId,
    }
  }
  throw new Error('Google Calendar etkinliği için benzersiz kimlik oluşturulamadı.')
}

async function updateCalendarEvent(
  task: DailyPlannerTask,
  eventId: string,
  now: string,
): Promise<{ event: GoogleCalendarEvent; eventId: string }> {
  const patched = await patchCalendarEvent(task, eventId, now)
  if (patched) return patched
  return insertCalendarEvent(task, await calendarEventIdForTask(task.id), now)
}

async function tagImportedEvent(
  event: GoogleCalendarEvent,
  taskId: string,
): Promise<GoogleCalendarEvent> {
  const privateProps = {
    ...(event.extendedProperties?.private ?? {}),
    app: APP_TAG,
    taskId,
  }
  const response = await googleFetch(
    `${CALENDAR_API}/${encodeURIComponent(event.id)}?sendUpdates=none&fields=id,status,summary,description,start,end,created,updated,extendedProperties`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extendedProperties: { private: privateProps } }),
    },
  )
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Calendar etkinliği ilişkilendirilemedi'))
  }
  const updated = await response.json() as GoogleCalendarEvent
  return { ...event, ...updated }
}

async function deleteCalendarEvent(eventId: string): Promise<void> {
  const response = await googleFetch(`${CALENDAR_API}/${encodeURIComponent(eventId)}?sendUpdates=none`, {
    method: 'DELETE',
  })
  if (response.status === 404 || response.status === 410) return
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Calendar etkinliği silinemedi'))
  }
}

function computeSyncRange(tasks: DailyPlannerTask[]): { timeMin: string; timeMax: string } {
  const today = new Date()
  const dates: Date[] = [new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)]
  for (const task of tasks) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(task.date)) {
      const date = dateFromKey(task.date)
      if (!Number.isNaN(date.getTime())) dates.push(date)
    }
  }
  const min = new Date(Math.min(...dates.map((date) => date.getTime())))
  const max = new Date(Math.max(...dates.map((date) => date.getTime())))
  min.setDate(min.getDate() - 14)
  max.setDate(max.getDate() + 60)
  const start = new Date(min.getFullYear(), min.getMonth(), min.getDate(), 0, 0, 0)
  const end = new Date(max.getFullYear(), max.getMonth(), max.getDate(), 23, 59, 59)
  return { timeMin: start.toISOString(), timeMax: end.toISOString() }
}

export interface CalendarSyncResult {
  created: number
  updated: number
  deleted: number
  imported: number
  tasksChanged: boolean
  conflicts: number
}

export async function runCalendarSync(): Promise<CalendarSyncResult> {
  const settings = await getSettings()
  const dailySetting = settings.find((setting) => setting.key === DAILY_PLAN_SETTING_KEY)?.value
  let plan: DailyPlanner = EMPTY_DAILY_PLAN
  if (typeof dailySetting === 'string') {
    plan = parseDailyPlanner(dailySetting) ?? EMPTY_DAILY_PLAN
  }
  const links = parseLinks(
    (() => {
      const raw = settings.find((setting) => setting.key === GOOGLE_CALENDAR_LINKS_KEY)?.value
      if (typeof raw !== 'string') return null
      try {
        return JSON.parse(raw) as unknown
      } catch {
        return null
      }
    })(),
  )

  const now = new Date().toISOString()
  const initialSerialized = serializeDailyPlanner(plan)
  const initialLinksSerialized = JSON.stringify(links)
  const taskMap = new Map(plan.tasks.map((task) => [task.id, task]))
  const linksMap = new Map(Object.entries(links))
  const { timeMin, timeMax } = computeSyncRange(plan.tasks)
  const remoteEvents = await listCalendarEvents(timeMin, timeMax)
  const remoteById = new Map<string, GoogleCalendarEvent>()
  for (const event of remoteEvents) remoteById.set(event.id, event)
  const consumedEventIds = new Set<string>()
  const conflictsToAdd: DailyPlannerTask[] = []
  const result: CalendarSyncResult = {
    created: 0,
    updated: 0,
    deleted: 0,
    imported: 0,
    tasksChanged: false,
    conflicts: 0,
  }

  function saveLink(taskId: string, link: CalendarEventLink) {
    linksMap.set(taskId, link)
  }

  function removeLink(taskId: string) {
    linksMap.delete(taskId)
  }

  async function pushTask(task: DailyPlannerTask): Promise<CalendarEventLink> {
    const existingLink = linksMap.get(task.id)
    if (existingLink) {
      const updated = await updateCalendarEvent(task, existingLink.eventId, now)
      const remoteUpdatedAt = eventUpdated(updated.event, now)
      const link: CalendarEventLink = {
        taskId: task.id,
        eventId: updated.eventId,
        baseSignature: eventSignatureFromTask(task),
        remoteUpdatedAt,
        syncedAt: now,
      }
      saveLink(task.id, link)
      consumedEventIds.add(updated.eventId)
      result.updated += 1
      return link
    }
    const eventId = await calendarEventIdForTask(task.id)
    const created = await insertCalendarEvent(task, eventId, now)
    const link: CalendarEventLink = {
      taskId: task.id,
      eventId: created.eventId,
      baseSignature: eventSignatureFromTask(task),
      remoteUpdatedAt: eventUpdated(created.event, now),
      syncedAt: now,
    }
    saveLink(task.id, link)
    consumedEventIds.add(created.eventId)
    result.created += 1
    return link
  }

  // 1. Reconcile every linked task.
  for (const [taskId, link] of [...linksMap.entries()]) {
    const task = taskMap.get(taskId)
    let remote = remoteById.get(link.eventId)
    if (!remote) {
      // The linked event may have been moved outside the list time window
      // (for example after a local date change). Fetch it directly before
      // treating it as deleted so the same event is moved, not recreated.
      const fetched = await getCalendarEvent(link.eventId)
      if (fetched) {
        remote = fetched
        remoteById.set(fetched.id, fetched)
      }
    }
    const remoteDeleted = isCancelled(remote)
    const taskSignature = task ? eventSignatureFromTask(task) : null
    const localChanged = task
      ? taskSignature !== link.baseSignature || task.calendarSync !== true
      : true
    const remoteUpdatedAt = remoteDeleted ? '' : eventUpdated(remote, now)
    const remoteChanged = remoteDeleted || remoteUpdatedAt !== (link.remoteUpdatedAt ?? '')

    if (!task) {
      // Task was deleted locally: delete the remote event too.
      if (!remoteDeleted) {
        if (remoteUpdatedAt > link.syncedAt) {
          const recovered = createTaskFromEvent(remote!, now)
          if (recovered) {
            const copy = conflictCopyFromTask(recovered, 'takvim çakışması', now)
            conflictsToAdd.push(copy)
            result.conflicts += 1
          }
        }
        await deleteCalendarEvent(link.eventId)
        result.deleted += 1
      }
      consumedEventIds.add(link.eventId)
      removeLink(taskId)
      continue
    }

    if (task.calendarSync !== true) {
      if (!remoteDeleted) {
        await deleteCalendarEvent(link.eventId)
        result.deleted += 1
      }
      consumedEventIds.add(link.eventId)
      removeLink(taskId)
      continue
    }

    if (remoteDeleted) {
      if (!localChanged) {
        // Deleted in Google Calendar: remove the local task as well.
        taskMap.delete(taskId)
        removeLink(taskId)
        consumedEventIds.add(link.eventId)
        continue
      }
      const updatedTask: DailyPlannerTask = {
        ...task,
        calendarSync: true,
        updatedAt: now,
      }
      taskMap.set(taskId, updatedTask)
      removeLink(taskId)
      await pushTask(updatedTask)
      continue
    }

    if (!localChanged && !remoteChanged) {
      consumedEventIds.add(link.eventId)
      continue
    }

    if (localChanged && !remoteChanged) {
      await pushTask(task)
      continue
    }

    if (!localChanged && remoteChanged) {
      const updated = applyEventToTask(task, remote!, now)
      if (updated) {
        taskMap.set(taskId, updated)
        saveLink(taskId, {
          taskId,
          eventId: link.eventId,
          baseSignature: eventSignatureFromTask(updated),
          remoteUpdatedAt,
          syncedAt: now,
        })
      }
      consumedEventIds.add(link.eventId)
      continue
    }

    // Both sides changed: compare modification times and preserve the loser.
    const localTime = Date.parse(task.updatedAt)
    const remoteTime = Date.parse(remoteUpdatedAt)
    const localWins = Number.isFinite(localTime) && (!Number.isFinite(remoteTime) || localTime > remoteTime)
    if (localWins) {
      const remoteTask = applyEventToTask(task, remote!, now)
      if (remoteTask && eventSignatureFromTask(remoteTask) !== fieldSignature(task)) {
        conflictsToAdd.push(conflictCopyFromTask(remoteTask, 'takvim çakışması', now))
        result.conflicts += 1
      }
      await pushTask(task)
    } else {
      const updated = applyEventToTask(task, remote!, now)
      if (updated) {
        if (eventSignatureFromTask(updated) !== fieldSignature(task)) {
          conflictsToAdd.push(conflictCopyFromTask(task, 'takvim çakışması', now))
          result.conflicts += 1
        }
        taskMap.set(taskId, updated)
        saveLink(taskId, {
          taskId,
          eventId: link.eventId,
          baseSignature: eventSignatureFromTask(updated),
          remoteUpdatedAt,
          syncedAt: now,
        })
      }
      consumedEventIds.add(link.eventId)
    }
  }

  // 2. Push new calendar-enabled local tasks (or adopt matching remote events).
  const remoteByTaskId = new Map<string, GoogleCalendarEvent>()
  for (const event of remoteById.values()) {
    const taskId = event.extendedProperties?.private?.taskId
    if (taskId && event.extendedProperties?.private?.app === APP_TAG) {
      remoteByTaskId.set(taskId, event)
    }
  }
  for (const task of [...taskMap.values()]) {
    if (task.calendarSync !== true || linksMap.has(task.id)) continue
    const deterministicId = await calendarEventIdForTask(task.id)
    const matching = remoteByTaskId.get(task.id) ?? remoteById.get(deterministicId)
    if (matching && !isCancelled(matching)) {
      consumedEventIds.add(matching.id)
      const remoteUpdatedAt = eventUpdated(matching, now)
      const localTime = Date.parse(task.updatedAt)
      const remoteTime = Date.parse(remoteUpdatedAt)
      if (Number.isFinite(remoteTime) && (!Number.isFinite(localTime) || remoteTime > localTime)) {
        const updated = applyEventToTask(task, matching, now)
        if (updated) {
          taskMap.set(task.id, updated)
          saveLink(task.id, {
            taskId: task.id,
            eventId: matching.id,
            baseSignature: eventSignatureFromTask(updated),
            remoteUpdatedAt,
            syncedAt: now,
          })
        }
      } else {
        const link: CalendarEventLink = {
          taskId: task.id,
          eventId: matching.id,
          baseSignature: eventSignatureFromTask(task),
          remoteUpdatedAt,
          syncedAt: now,
        }
        saveLink(task.id, link)
        // Ensure remote has latest local content if it differs.
        const remoteFields = eventStartEndToTaskFields(matching)
        const remoteSig = signatureFor({
          date: remoteFields?.date,
          title: eventContentFields(matching).title,
          notes: eventContentFields(matching).notes,
          time: remoteFields?.time ?? '',
          endTime: remoteFields?.endTime ?? '',
        })
        if (eventSignatureFromTask(task) !== remoteSig) {
          await pushTask(task)
        }
      }
      continue
    }
    await pushTask(task)
  }

  // 3. Import new Google Calendar events from the sync window.
  for (const event of remoteById.values()) {
    if (isCancelled(event) || consumedEventIds.has(event.id)) continue
    const taggedTaskId = event.extendedProperties?.private?.taskId
    const isAppEvent = event.extendedProperties?.private?.app === APP_TAG
    // Orphaned app events (task removed on another device) are not re-imported.
    if (isAppEvent || taggedTaskId) continue
    if (linksMap.has(event.id)) continue
    const task = createTaskFromEvent(event, now)
    if (!task) continue
    const tagged = await tagImportedEvent(event, task.id)
    taskMap.set(task.id, task)
    saveLink(task.id, {
      taskId: task.id,
      eventId: event.id,
      baseSignature: eventSignatureFromTask(task),
      remoteUpdatedAt: eventUpdated(tagged, now),
      syncedAt: now,
    })
    consumedEventIds.add(event.id)
    result.imported += 1
  }

  for (const conflictTask of conflictsToAdd) taskMap.set(conflictTask.id, conflictTask)

  // Do not overwrite a local edit made while calendar requests were in flight.
  const latestSettings = await getSettings()
  const latestDaily = latestSettings.find((setting) => setting.key === DAILY_PLAN_SETTING_KEY)?.value
  const latestSerialized = typeof latestDaily === 'string'
    ? latestDaily
    : serializeDailyPlanner(EMPTY_DAILY_PLAN)
  if (latestSerialized !== initialSerialized) {
    // Keep local task edits and let the change listener schedule the next pass.
    return result
  }

  const nextPlan: DailyPlanner = { tasks: [...taskMap.values()] }
  const nextSerialized = serializeDailyPlanner(nextPlan)
  if (nextSerialized !== initialSerialized) {
    await saveSetting(DAILY_PLAN_SETTING_KEY, nextSerialized)
    result.tasksChanged = true
  }
  const nextLinks: CalendarLinkMap = Object.fromEntries(linksMap)
  const nextLinksSerialized = JSON.stringify(nextLinks)
  if (nextLinksSerialized !== initialLinksSerialized) {
    await saveSetting(GOOGLE_CALENDAR_LINKS_KEY, nextLinksSerialized)
  }
  return result
}

function fieldSignature(task: DailyPlannerTask): string {
  return signatureFor({
    date: task.date,
    title: task.title,
    notes: task.notes,
    time: task.time,
    endTime: task.endTime ?? '',
  })
}
