import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { isSqliteRuntime, openSqliteDatabaseAdapter } from './sqliteAdapter'
import type {
  AppSetting,
  Category,
  ExamType,
  StudyRecord,
  Subject,
} from '../types/study'
import type { CourseResource, Resource } from '../types/resource'

export interface StudyDatabase extends DBSchema {
  categories: {
    key: string
    value: Category
  }
  subjects: {
    key: string
    value: Subject
    indexes: {
      'by-exam-type': ExamType
      'by-category': string
    }
  }
  records: {
    key: string
    value: StudyRecord
    indexes: {
      'by-date': string
      'by-subject': string
    }
  }
  settings: {
    key: string
    value: AppSetting
  }
  resources: {
    key: string
    value: Resource
  }
  courseResources: {
    key: string
    value: CourseResource
    indexes: {
      'by-subject': string
      'by-resource': string
    }
  }
}

const DATABASE_NAME = 'calisma-defteri'
const DATABASE_VERSION = 3
export const LEGACY_TYT_CATEGORY_ID = 'legacy-tyt'
export const LEGACY_AYT_CATEGORY_ID = 'legacy-ayt'

let databasePromise: Promise<IDBPDatabase<StudyDatabase>> | undefined

function makeLegacyCategory(id: string, name: string, now: string): Category {
  return { id, name, createdAt: now, updatedAt: now }
}

export function openDatabase(): Promise<IDBPDatabase<StudyDatabase>> {
  if (!databasePromise) {
    const opening = isSqliteRuntime()
      ? openSqliteDatabaseAdapter().then((adapter) => adapter as IDBPDatabase<StudyDatabase>)
      : openDB<StudyDatabase>(
          DATABASE_NAME,
          DATABASE_VERSION,
          {
            upgrade(db, oldVersion, _newVersion, tx) {
              if (!db.objectStoreNames.contains('categories')) {
                db.createObjectStore('categories', { keyPath: 'id' })
              }

              if (!db.objectStoreNames.contains('subjects')) {
                const store = db.createObjectStore('subjects', { keyPath: 'id' })
                store.createIndex('by-exam-type', 'examType')
                store.createIndex('by-category', 'categoryId')
              } else {
                const store = tx.objectStore('subjects')
                if (!store.indexNames.contains('by-exam-type')) store.createIndex('by-exam-type', 'examType')
                if (!store.indexNames.contains('by-category')) store.createIndex('by-category', 'categoryId')
              }

              if (!db.objectStoreNames.contains('records')) {
                const store = db.createObjectStore('records', { keyPath: 'id' })
                store.createIndex('by-date', 'date')
                store.createIndex('by-subject', 'subjectId')
              } else {
                const store = tx.objectStore('records')
                if (!store.indexNames.contains('by-date')) store.createIndex('by-date', 'date')
                if (!store.indexNames.contains('by-subject')) store.createIndex('by-subject', 'subjectId')
              }

              if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' })

              if (!db.objectStoreNames.contains('resources')) {
                db.createObjectStore('resources', { keyPath: 'id' })
              }

              if (!db.objectStoreNames.contains('courseResources')) {
                const store = db.createObjectStore('courseResources', { keyPath: 'id' })
                store.createIndex('by-subject', 'subjectId')
                store.createIndex('by-resource', 'resourceId')
              } else {
                const store = tx.objectStore('courseResources')
                if (!store.indexNames.contains('by-subject')) store.createIndex('by-subject', 'subjectId')
                if (!store.indexNames.contains('by-resource')) store.createIndex('by-resource', 'resourceId')
              }

              // Version 1 users have TYT/AYT subjects. Preserve IDs and record links.
              if (oldVersion > 0 && oldVersion < 2) {
                const now = new Date().toISOString()
                const categoryStore = tx.objectStore('categories')
                categoryStore.put(makeLegacyCategory(LEGACY_TYT_CATEGORY_ID, 'TYT', now))
                categoryStore.put(makeLegacyCategory(LEGACY_AYT_CATEGORY_ID, 'AYT', now))
                const subjectStore = tx.objectStore('subjects')
                const migrateExistingSubjects = async () => {
                  let cursor = await subjectStore.openCursor()
                  while (cursor) {
                    const subject = cursor.value as Subject
                    const categoryId = subject.examType === 'AYT' ? LEGACY_AYT_CATEGORY_ID : LEGACY_TYT_CATEGORY_ID
                    await cursor.update({ ...subject, categoryId })
                    cursor = await cursor.continue()
                  }
                }
                void migrateExistingSubjects()
              }
            },
          },
        )

    databasePromise = opening.catch((error: unknown) => {
      databasePromise = undefined
      throw error
    })
  }

  return databasePromise
}

export function legacyExamTypeForCategory(categoryId?: string): ExamType | undefined {
  if (categoryId === LEGACY_TYT_CATEGORY_ID) return 'TYT'
  if (categoryId === LEGACY_AYT_CATEGORY_ID) return 'AYT'
  return undefined
}
