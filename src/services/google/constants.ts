export const GOOGLE_CLIENT_ID_KEY = 'google.clientId'
export const GOOGLE_CLIENT_SECRET_KEY = 'google.clientSecret'
export const GOOGLE_DRIVE_ENABLED_KEY = 'google.drive.enabled'
export const GOOGLE_CALENDAR_ENABLED_KEY = 'google.calendar.enabled'
export const GOOGLE_AUTO_ENABLED_KEY = 'google.auto.enabled'
export const GOOGLE_STATUS_KEY = 'google.sync.status'
export const GOOGLE_BASELINE_KEY = 'google.drive.baseline'
export const GOOGLE_CALENDAR_LINKS_KEY = 'google.calendar.links'
export const GOOGLE_DEVICE_ID_KEY = 'google.deviceId'

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/calendar.events',
] as const

export const DRIVE_SYNC_FILE_NAME = 'calisma-defteri-sync-v1.json'
export const GOOGLE_AUTH_CHANGED_EVENT = 'calisma-google-auth-changed'
export const GOOGLE_SYNC_STATUS_EVENT = 'calisma-google-sync-status'

/** Settings owned by the local device/account and never uploaded to Drive. */
export function isProtectedSettingKey(key: string): boolean {
  return key.startsWith('google.') || key.startsWith('sync.')
}

export function defaultSyncConfig() {
  return { driveEnabled: true, calendarEnabled: true, autoEnabled: true }
}
