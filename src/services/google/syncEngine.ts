import type { GoogleSyncStatus } from '../../types/google'
import { getGoogleSyncConfig, getGoogleSyncStatus, saveGoogleSyncStatus } from './config'
import { loadGoogleToken } from './oauth'
import { runDriveSync } from './driveSync'
import { runCalendarSync } from './calendarSync'

let activeSync: Promise<GoogleSyncStatus> | null = null
let queued = false

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

async function performSync(): Promise<GoogleSyncStatus> {
  const previous = await getGoogleSyncStatus()
  const token = await loadGoogleToken()
  if (!token) {
    const status: GoogleSyncStatus = {
      ...previous,
      state: 'disconnected',
      pending: false,
      error: undefined,
    }
    await saveGoogleSyncStatus(status)
    return status
  }

  const config = await getGoogleSyncConfig()
  if (!config.driveEnabled && !config.calendarEnabled) {
    const status: GoogleSyncStatus = {
      ...previous,
      state: 'idle',
      pending: false,
      error: undefined,
    }
    await saveGoogleSyncStatus(status)
    return status
  }

  if (!isOnline()) {
    const status: GoogleSyncStatus = {
      ...previous,
      state: 'offline',
      pending: true,
      error: 'İnternet bağlantısı yok. Değişiklikler bağlantı gelince senkronize edilecek.',
    }
    await saveGoogleSyncStatus(status)
    return status
  }

  const syncingStatus: GoogleSyncStatus = {
    ...previous,
    state: 'syncing',
    error: undefined,
  }
  await saveGoogleSyncStatus(syncingStatus)

  const errors: string[] = []
  let lastDriveSyncAt = previous.lastDriveSyncAt
  let lastCalendarSyncAt = previous.lastCalendarSyncAt
  let conflictCount = previous.conflictCount

  if (config.driveEnabled) {
    try {
      const driveResult = await runDriveSync()
      lastDriveSyncAt = new Date().toISOString()
      conflictCount = driveResult.conflictCount
    } catch (caught) {
      errors.push(caught instanceof Error ? caught.message : 'Google Drive senkronizasyonu başarısız oldu.')
    }
  }

  if (config.calendarEnabled) {
    try {
      await runCalendarSync()
      lastCalendarSyncAt = new Date().toISOString()
    } catch (caught) {
      errors.push(caught instanceof Error ? caught.message : 'Google Calendar senkronizasyonu başarısız oldu.')
    }
  }

  const tokenAfter = await loadGoogleToken()
  if (!tokenAfter) {
    const status: GoogleSyncStatus = {
      ...previous,
      state: 'disconnected',
      pending: false,
      error: errors.length > 0 ? errors.join(' | ') : undefined,
    }
    await saveGoogleSyncStatus(status)
    return status
  }

  const finishedAt = new Date().toISOString()
  const success = errors.length === 0
  const status: GoogleSyncStatus = {
    state: success ? 'idle' : 'error',
    lastSyncAt: success ? finishedAt : previous.lastSyncAt,
    ...(lastDriveSyncAt ? { lastDriveSyncAt } : {}),
    ...(lastCalendarSyncAt ? { lastCalendarSyncAt } : {}),
    ...(success ? {} : { error: errors.join(' | ') }),
    pending: !success,
    firstSyncDone: previous.firstSyncDone || success,
    ...(conflictCount !== undefined ? { conflictCount } : {}),
  }
  await saveGoogleSyncStatus(status)
  return status
}

export function syncGoogleNow(): Promise<GoogleSyncStatus> {
  if (!activeSync) {
    activeSync = (async () => {
      let status: GoogleSyncStatus
      do {
        queued = false
        status = await performSync()
      } while (queued)
      return status
    })().finally(() => {
      activeSync = null
    })
  } else {
    queued = true
  }
  return activeSync
}

/** Records offline/pending state without attempting network requests. */
export async function markGoogleSyncPending(offline: boolean): Promise<GoogleSyncStatus> {
  const previous = await getGoogleSyncStatus()
  const status: GoogleSyncStatus = {
    ...previous,
    ...(offline
      ? {
          state: 'offline' as const,
          pending: true,
          error: 'İnternet bağlantısı yok. Değişiklikler bağlantı gelince senkronize edilecek.',
        }
      : {
          state: previous.state === 'offline' ? 'idle' as const : previous.state,
          pending: previous.pending,
          error: previous.state === 'offline' ? undefined : previous.error,
        }),
  }
  await saveGoogleSyncStatus(status)
  return status
}

export { isOnline as isGoogleSyncOnline }
