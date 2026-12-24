/**
 * Public data-access barrel.
 *
 * The implementation is split into focused modules (schema, categories,
 * subjects, records, settings, maintenance). This file keeps the original
 * `../db/database` import surface unchanged so existing callers do not need
 * to be touched.
 */
export { LEGACY_AYT_CATEGORY_ID, LEGACY_TYT_CATEGORY_ID } from './schema'

export {
  addCategory,
  deleteCategory,
  getCategories,
  renameCategory,
} from './categories'

export {
  addSubject,
  deleteSubject,
  getSubjects,
  renameSubject,
  updateSubjectCategory,
} from './subjects'

export {
  deleteStudyRecord,
  getAllStudyRecords,
  getStudyRecordsByDate,
  getStudyRecordsForDateRange,
  saveStudyRecord,
} from './records'

export { deleteSetting, getSettings, saveSetting } from './settings'

export { exportSyncData, replaceSyncedData } from './sync'
export type { SyncedDataSnapshot } from './sync'

export {
  assignResourceToSubject,
  createResource,
  deleteResource,
  getCourseResources,
  getCourseResourcesBySubject,
  getResources,
  getResourcesForSubject,
  removeResourceFromSubject,
  setResourceCompletion,
} from './resources'
export type { SubjectResourceEntry } from './resources'

export {
  deduplicateCourseData,
  mergeBackupData,
  resetAllData,
} from './maintenance'
