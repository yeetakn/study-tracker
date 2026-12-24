import type {
  AppSetting,
  Category,
  Subject,
  StudyRecord,
} from './study'
import type { CourseResource, Resource } from './resource'

export interface BackupPayload {
  format: 'calisma-defteri-backup'
  backupVersion: 3
  appVersion: string
  createdAt: string
  data: {
    categories: Category[]
    subjects: Subject[]
    records: StudyRecord[]
    settings: AppSetting[]
    resources: Resource[]
    courseResources: CourseResource[]
  }
}

export interface BackupImportResult {
  categoriesAdded: number
  subjectsAdded: number
  recordsAdded: number
  recordsSkipped: number
  settingsAdded: number
  resourcesAdded: number
  courseResourcesAdded: number
}
