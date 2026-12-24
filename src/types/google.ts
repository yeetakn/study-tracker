export interface GoogleToken {
  accessToken: string
  refreshToken?: string
  expiresAt: number
  accountEmail: string
  accountName?: string
  scopes: string[]
}

export interface GoogleSyncStatus {
  state: 'disconnected' | 'idle' | 'syncing' | 'error' | 'offline'
  lastSyncAt?: string
  lastDriveSyncAt?: string
  lastCalendarSyncAt?: string
  error?: string
  pending?: boolean
  firstSyncDone?: boolean
  conflictCount?: number
}

export interface GoogleSyncConfig {
  driveEnabled: boolean
  calendarEnabled: boolean
  autoEnabled: boolean
}

export interface CalendarEventLink {
  taskId: string
  eventId: string
  baseSignature: string
  remoteUpdatedAt?: string
  syncedAt: string
}

export interface CalendarLinkMap {
  [taskId: string]: CalendarEventLink
}
