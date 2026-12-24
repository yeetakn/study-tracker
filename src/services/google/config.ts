import { getSettings, saveSetting } from '../../db/database'
import { createId } from '../../utils/id'
import type { GoogleSyncConfig, GoogleSyncStatus } from '../../types/google'
import {
  GOOGLE_AUTO_ENABLED_KEY,
  GOOGLE_CALENDAR_ENABLED_KEY,
  GOOGLE_CLIENT_ID_KEY,
  GOOGLE_CLIENT_SECRET_KEY,
  GOOGLE_DEVICE_ID_KEY,
  GOOGLE_DRIVE_ENABLED_KEY,
  GOOGLE_STATUS_KEY,
  GOOGLE_SYNC_STATUS_EVENT,
  defaultSyncConfig,
} from './constants'
import { setCachedClientId, setCachedClientSecret } from './clientCache'

type SettingRecord = Awaited<ReturnType<typeof getSettings>>

export async function getGoogleClientId(): Promise<string> {
  const settings = await getSettings()
  const stored = settings.find((setting) => setting.key === GOOGLE_CLIENT_ID_KEY)?.value
  const envValue = typeof import.meta.env.VITE_GOOGLE_CLIENT_ID === 'string'
    ? import.meta.env.VITE_GOOGLE_CLIENT_ID
    : ''
  const value = typeof stored === 'string' && stored.trim() ? stored.trim() : envValue.trim()
  setCachedClientId(value || null)
  return value
}

export async function saveGoogleClientId(clientId: string): Promise<void> {
  const trimmed = clientId.trim()
  await saveSetting(GOOGLE_CLIENT_ID_KEY, trimmed)
  setCachedClientId(trimmed || null)
}

export async function getGoogleClientSecret(): Promise<string> {
  const settings = await getSettings()
  const stored = settings.find((setting) => setting.key === GOOGLE_CLIENT_SECRET_KEY)?.value
  const envValue = typeof import.meta.env.VITE_GOOGLE_CLIENT_SECRET === 'string'
    ? import.meta.env.VITE_GOOGLE_CLIENT_SECRET
    : ''
  const value = typeof stored === 'string' && stored.trim() ? stored.trim() : envValue.trim()
  setCachedClientSecret(value || null)
  return value
}

export async function saveGoogleClientSecret(clientSecret: string): Promise<void> {
  const trimmed = clientSecret.trim()
  await saveSetting(GOOGLE_CLIENT_SECRET_KEY, trimmed)
  setCachedClientSecret(trimmed || null)
}

function booleanValue(settings: SettingRecord, key: string, fallback: boolean): boolean {
  const value = settings.find((setting) => setting.key === key)?.value
  return typeof value === 'boolean' ? value : fallback
}

export async function getGoogleSyncConfig(): Promise<GoogleSyncConfig> {
  const defaults = defaultSyncConfig()
  const settings = await getSettings()
  return {
    driveEnabled: booleanValue(settings, GOOGLE_DRIVE_ENABLED_KEY, defaults.driveEnabled),
    calendarEnabled: booleanValue(settings, GOOGLE_CALENDAR_ENABLED_KEY, defaults.calendarEnabled),
    autoEnabled: booleanValue(settings, GOOGLE_AUTO_ENABLED_KEY, defaults.autoEnabled),
  }
}

export async function updateGoogleSyncConfig(patch: Partial<GoogleSyncConfig>): Promise<GoogleSyncConfig> {
  if (patch.driveEnabled !== undefined) await saveSetting(GOOGLE_DRIVE_ENABLED_KEY, patch.driveEnabled)
  if (patch.calendarEnabled !== undefined) await saveSetting(GOOGLE_CALENDAR_ENABLED_KEY, patch.calendarEnabled)
  if (patch.autoEnabled !== undefined) await saveSetting(GOOGLE_AUTO_ENABLED_KEY, patch.autoEnabled)
  return getGoogleSyncConfig()
}

export async function getGoogleSyncStatus(): Promise<GoogleSyncStatus> {
  const settings = await getSettings()
  const raw = settings.find((setting) => setting.key === GOOGLE_STATUS_KEY)?.value
  if (typeof raw !== 'string') return { state: 'disconnected' }
  try {
    const parsed = JSON.parse(raw) as Partial<GoogleSyncStatus>
    const validStates: GoogleSyncStatus['state'][] = ['disconnected', 'idle', 'syncing', 'error', 'offline']
    if (!parsed || !validStates.includes(parsed.state as GoogleSyncStatus['state'])) {
      return { state: 'disconnected' }
    }
    return {
      state: parsed.state as GoogleSyncStatus['state'],
      ...(typeof parsed.lastSyncAt === 'string' ? { lastSyncAt: parsed.lastSyncAt } : {}),
      ...(typeof parsed.lastDriveSyncAt === 'string' ? { lastDriveSyncAt: parsed.lastDriveSyncAt } : {}),
      ...(typeof parsed.lastCalendarSyncAt === 'string' ? { lastCalendarSyncAt: parsed.lastCalendarSyncAt } : {}),
      ...(typeof parsed.error === 'string' ? { error: parsed.error } : {}),
      ...(typeof parsed.pending === 'boolean' ? { pending: parsed.pending } : {}),
      ...(typeof parsed.firstSyncDone === 'boolean' ? { firstSyncDone: parsed.firstSyncDone } : {}),
      ...(typeof parsed.conflictCount === 'number' ? { conflictCount: parsed.conflictCount } : {}),
    }
  } catch {
    return { state: 'disconnected' }
  }
}

export function emitSyncStatus(status: GoogleSyncStatus): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(GOOGLE_SYNC_STATUS_EVENT, { detail: status }))
  }
}

export async function saveGoogleSyncStatus(status: GoogleSyncStatus): Promise<void> {
  await saveSetting(GOOGLE_STATUS_KEY, JSON.stringify(status))
  emitSyncStatus(status)
}

export async function getOrCreateDeviceId(): Promise<string> {
  const settings = await getSettings()
  const stored = settings.find((setting) => setting.key === GOOGLE_DEVICE_ID_KEY)?.value
  if (typeof stored === 'string' && stored.length > 0) return stored
  const deviceId = createId()
  await saveSetting(GOOGLE_DEVICE_ID_KEY, deviceId)
  return deviceId
}
