import { openDatabase } from './schema'
import { invalidateSettingsCache } from './settings'
import { getCategories } from './categories'
import { getSubjects } from './subjects'
import { getAllStudyRecords } from './records'
import { getSettings } from './settings'
import { getCourseResources, getResources } from './resources'
import type { BackupPayload } from '../types/backup'

export type SyncedDataSnapshot = BackupPayload['data']

/** Reads every persisted entity for Google Drive synchronization. */
export async function exportSyncData(): Promise<SyncedDataSnapshot> {
  const [categories, subjects, records, settings, resources, courseResources] =
    await Promise.all([
      getCategories(),
      getSubjects(),
      getAllStudyRecords(),
      getSettings(),
      getResources(),
      getCourseResources(),
    ])
  return { categories, subjects, records, settings, resources, courseResources }
}

/**
 * Replaces local data with a merged sync snapshot in one transaction. The
 * caller is responsible for including local-only protected settings (for
 * example Google connection settings) in `snapshot.settings`.
 */
export async function replaceSyncedData(snapshot: SyncedDataSnapshot): Promise<void> {
  const db = await openDatabase()
  const tx = db.transaction(
    ['categories', 'subjects', 'records', 'settings', 'resources', 'courseResources'],
    'readwrite',
  )
  const categoryStore = tx.objectStore('categories')
  const subjectStore = tx.objectStore('subjects')
  const recordStore = tx.objectStore('records')
  const settingsStore = tx.objectStore('settings')
  const resourceStore = tx.objectStore('resources')
  const courseResourceStore = tx.objectStore('courseResources')

  try {
    const existingSettings = await settingsStore.getAll()
    const snapshotSettingKeys = new Set(snapshot.settings.map((setting) => setting.key))
    const preservedLocalSettings = existingSettings.filter(
      (setting) =>
        (setting.key.startsWith('google.') || setting.key.startsWith('sync.')) &&
        !snapshotSettingKeys.has(setting.key),
    )
    await Promise.all([
      categoryStore.clear(),
      subjectStore.clear(),
      recordStore.clear(),
      settingsStore.clear(),
      resourceStore.clear(),
      courseResourceStore.clear(),
    ])
    for (const category of snapshot.categories) await categoryStore.put(category)
    for (const resource of snapshot.resources) await resourceStore.put(resource)
    for (const subject of snapshot.subjects) await subjectStore.put(subject)
    for (const record of snapshot.records) await recordStore.put(record)
    for (const relation of snapshot.courseResources) await courseResourceStore.put(relation)
    for (const setting of [...snapshot.settings, ...preservedLocalSettings]) await settingsStore.put(setting)
    await tx.done
    invalidateSettingsCache()
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // Transaction may have already completed.
    }
    throw error
  }
}
