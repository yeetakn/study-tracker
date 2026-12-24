import { openDatabase } from './schema'
import type { AppSetting } from '../types/study'
import { emitLocalDataChange } from './changeBus'

let settingsCache: AppSetting[] | undefined
let settingsLoad: Promise<AppSetting[]> | undefined
let settingsRevision = 0

/** Drops cached settings after direct store/transaction writes elsewhere. */
export function invalidateSettingsCache(): void {
  settingsRevision += 1
  settingsCache = undefined
  settingsLoad = undefined
}

export async function getSettings(): Promise<AppSetting[]> {
  if (settingsCache) return settingsCache.slice()
  if (!settingsLoad) {
    const revision = settingsRevision
    const promise = (async () => {
      const db = await openDatabase()
      const settings = await db.getAll('settings')
      if (settingsRevision === revision && !settingsCache) settingsCache = settings
      return settings
    })()
    settingsLoad = promise
    void promise
      .finally(() => {
        if (settingsLoad === promise) settingsLoad = undefined
      })
      .catch(() => undefined)
  }
  return settingsLoad
}

function updateCache(setting: AppSetting): void {
  if (!settingsCache) return
  const index = settingsCache.findIndex((item) => item.key === setting.key)
  if (index === -1) {
    settingsCache = [...settingsCache, setting]
    return
  }
  const next = settingsCache.slice()
  next[index] = setting
  settingsCache = next
}

export async function saveSetting(
  key: string,
  value: AppSetting['value'],
): Promise<void> {
  const db = await openDatabase()
  const setting: AppSetting = {
    key,
    value,
    updatedAt: new Date().toISOString(),
  }
  await db.put('settings', setting)
  settingsRevision += 1
  updateCache(setting)
  if (!key.startsWith('google.') && !key.startsWith('sync.')) emitLocalDataChange()
}

export async function deleteSetting(key: string): Promise<void> {
  const db = await openDatabase()
  await db.delete('settings', key)
  settingsRevision += 1
  if (settingsCache) {
    settingsCache = settingsCache.filter((item) => item.key !== key)
  }
  if (!key.startsWith('google.') && !key.startsWith('sync.')) emitLocalDataChange()
}
