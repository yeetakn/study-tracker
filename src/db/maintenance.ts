import { openDatabase } from './schema'
import { invalidateSettingsCache } from './settings'
import { normalizeName } from '../utils/normalize'
import type { BackupImportResult, BackupPayload } from '../types/backup'
import type { Category, StudyTopic, Subject } from '../types/study'
import type { CourseResource } from '../types/resource'

/**
 * Repair duplicate categories/subjects that may have entered through older
 * imports or legacy migrations. Study records and topic progress are remapped
 * to a single surviving subject before duplicate rows are removed.
 */
export async function deduplicateCourseData(): Promise<{ categoriesMerged: number; subjectsMerged: number }> {
  const db = await openDatabase()
  const tx = db.transaction(['categories', 'subjects', 'records', 'settings', 'courseResources'], 'readwrite')
  const categoryStore = tx.objectStore('categories')
  const subjectStore = tx.objectStore('subjects')
  const recordStore = tx.objectStore('records')
  const settingsStore = tx.objectStore('settings')
  const courseResourceStore = tx.objectStore('courseResources')

  try {
    const [categories, subjects, records, settings, courseResources] = await Promise.all([
      categoryStore.getAll(),
      subjectStore.getAll(),
      recordStore.getAll(),
      settingsStore.getAll(),
      courseResourceStore.getAll(),
    ])

    const categoryById = new Map(categories.map((category) => [category.id, category]))
    const categoryGroups = new Map<string, Category[]>()
    for (const category of categories) {
      const key = normalizeName(category.name)
      const group = categoryGroups.get(key) ?? []
      group.push(category)
      categoryGroups.set(key, group)
    }

    const categoryIdMap = new Map<string, string>()
    const duplicateCategoryIds = new Set<string>()
    for (const group of categoryGroups.values()) {
      group.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      const survivor = group[0]
      for (const category of group) {
        categoryIdMap.set(category.id, survivor.id)
        if (category.id !== survivor.id) duplicateCategoryIds.add(category.id)
      }
    }

    const recordCounts = new Map<string, number>()
    for (const record of records) recordCounts.set(record.subjectId, (recordCounts.get(record.subjectId) ?? 0) + 1)

    let topicRows: StudyTopic[] = []
    const topicsSetting = settings.find((setting) => setting.key === 'study.topics')
    if (topicsSetting && typeof topicsSetting.value === 'string') {
      try {
        const parsed: unknown = JSON.parse(topicsSetting.value)
        if (Array.isArray(parsed)) {
          topicRows = parsed.filter((item): item is StudyTopic => {
            if (!item || typeof item !== 'object') return false
            const topic = item as Partial<StudyTopic>
            return typeof topic.id === 'string' && typeof topic.subjectId === 'string' &&
              typeof topic.name === 'string' && typeof topic.completed === 'boolean' &&
              typeof topic.createdAt === 'string' && typeof topic.updatedAt === 'string'
          })
        }
      } catch {
        // Leave malformed topic data untouched; do not risk losing user data.
      }
    }
    const topicCounts = new Map<string, number>()
    for (const topic of topicRows) topicCounts.set(topic.subjectId, (topicCounts.get(topic.subjectId) ?? 0) + 1)

    const groups = new Map<string, Subject[]>()
    for (const subject of subjects) {
      const canonicalCategoryId = subject.categoryId ? (categoryIdMap.get(subject.categoryId) ?? subject.categoryId) : undefined
      const categoryName = canonicalCategoryId ? categoryById.get(canonicalCategoryId)?.name : undefined
      let normalizedName = normalizeName(subject.name)
      if (categoryName) {
        const categoryPrefix = `${normalizeName(categoryName)} `
        if (normalizedName.startsWith(categoryPrefix)) normalizedName = normalizedName.slice(categoryPrefix.length)
      }
      const key = `${canonicalCategoryId ?? ''}\u0000${normalizedName}`
      const group = groups.get(key) ?? []
      group.push(subject)
      groups.set(key, group)
    }

    const subjectIdMap = new Map<string, string>()
    const duplicateSubjectIds = new Set<string>()
    const updatedSubjects: Subject[] = []
    for (const group of groups.values()) {
      group.sort((a, b) => {
        const aScore = (recordCounts.get(a.id) ?? 0) * 1000 + (topicCounts.get(a.id) ?? 0)
        const bScore = (recordCounts.get(b.id) ?? 0) * 1000 + (topicCounts.get(b.id) ?? 0)
        return bScore - aScore || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
      })
      const survivor = group[0]
      const canonicalCategoryId = survivor.categoryId ? (categoryIdMap.get(survivor.categoryId) ?? survivor.categoryId) : undefined
      updatedSubjects.push({ ...survivor, ...(canonicalCategoryId ? { categoryId: canonicalCategoryId } : {}) })
      for (const subject of group) {
        subjectIdMap.set(subject.id, survivor.id)
        if (subject.id !== survivor.id) duplicateSubjectIds.add(subject.id)
      }
    }

    for (const record of records) {
      const canonicalSubjectId = subjectIdMap.get(record.subjectId)
      if (canonicalSubjectId && canonicalSubjectId !== record.subjectId) {
        await recordStore.put({ ...record, subjectId: canonicalSubjectId })
      }
    }

    const relationsByKey = new Map<string, CourseResource>()
    for (const relation of courseResources as CourseResource[]) {
      const canonicalSubjectId = subjectIdMap.get(relation.subjectId) ?? relation.subjectId
      const key = `${canonicalSubjectId}\u0000${relation.resourceId}`
      const existing = relationsByKey.get(key)
      if (!existing) {
        const mapped = canonicalSubjectId !== relation.subjectId
          ? { ...relation, subjectId: canonicalSubjectId }
          : relation
        if (mapped !== relation) await courseResourceStore.put(mapped)
        relationsByKey.set(key, mapped)
        continue
      }
      const merged: CourseResource = {
        ...existing,
        completed: existing.completed || relation.completed,
        updatedAt: existing.updatedAt > relation.updatedAt ? existing.updatedAt : relation.updatedAt,
        ...(existing.completedAt || relation.completedAt
          ? { completedAt: [existing.completedAt, relation.completedAt].filter(Boolean).sort().at(-1) as string }
          : {}),
      }
      await courseResourceStore.put(merged)
      await courseResourceStore.delete(relation.id)
      relationsByKey.set(key, merged)
    }

    if (topicsSetting && typeof topicsSetting.value === 'string' && topicRows.length > 0) {
      const mergedTopics = new Map<string, StudyTopic>()
      for (const topic of topicRows) {
        const subjectId = subjectIdMap.get(topic.subjectId) ?? topic.subjectId
        const normalizedName = normalizeName(topic.name)
        const key = `${subjectId}\u0000${normalizedName}`
        const existing = mergedTopics.get(key)
        const current: StudyTopic = { ...topic, subjectId }
        if (!existing) {
          mergedTopics.set(key, current)
          continue
        }
        mergedTopics.set(key, {
          ...existing,
          completed: existing.completed || current.completed,
          priority: existing.priority === 'high' || current.priority === 'high' ? 'high' : (existing.priority ?? current.priority),
          createdAt: existing.createdAt < current.createdAt ? existing.createdAt : current.createdAt,
          updatedAt: existing.updatedAt > current.updatedAt ? existing.updatedAt : current.updatedAt,
          ...(existing.completedAt || current.completedAt
            ? { completedAt: [existing.completedAt, current.completedAt].filter(Boolean).sort().at(-1) }
            : {}),
        })
      }
      await settingsStore.put({ ...topicsSetting, value: JSON.stringify([...mergedTopics.values()]), updatedAt: new Date().toISOString() })
    }

    for (const subject of updatedSubjects) await subjectStore.put(subject)
    for (const id of duplicateSubjectIds) await subjectStore.delete(id)
    for (const id of duplicateCategoryIds) await categoryStore.delete(id)
    await tx.done
    invalidateSettingsCache()

    return { categoriesMerged: duplicateCategoryIds.size, subjectsMerged: duplicateSubjectIds.size }
  } catch (error) {
    tx.abort()
    throw error
  }
}

export async function mergeBackupData(
  data: BackupPayload['data'],
): Promise<BackupImportResult> {
  const db = await openDatabase()
  const tx = db.transaction(
    ['categories', 'subjects', 'records', 'settings', 'resources', 'courseResources'],
    'readwrite',
  )

  try {
    const categoryStore = tx.objectStore('categories')
    const subjectStore = tx.objectStore('subjects')
    const recordStore = tx.objectStore('records')
    const settingsStore = tx.objectStore('settings')
    const resourceStore = tx.objectStore('resources')
    const courseResourceStore = tx.objectStore('courseResources')
    const [currentCategories, currentSubjects, currentRecords, currentSettings, currentResources, currentCourseResources] =
      await Promise.all([
        categoryStore.getAll(),
        subjectStore.getAll(),
        recordStore.getAll(),
        settingsStore.getAll(),
        resourceStore.getAll(),
        courseResourceStore.getAll(),
      ])

    const knownCategories = [...currentCategories]
    const categoryIdMap = new Map<string, string>()
    let categoriesAdded = 0
    for (const incoming of data.categories) {
      const sameId = knownCategories.find((category) => category.id === incoming.id)
      if (sameId) {
        categoryIdMap.set(incoming.id, sameId.id)
        continue
      }

      const normalizedName = incoming.name.trim().toLocaleLowerCase('tr-TR')
      const sameName = knownCategories.find(
        (category) =>
          category.name.trim().toLocaleLowerCase('tr-TR') === normalizedName,
      )
      if (sameName) {
        categoryIdMap.set(incoming.id, sameName.id)
        continue
      }

      await categoryStore.add(incoming)
      knownCategories.push(incoming)
      categoryIdMap.set(incoming.id, incoming.id)
      categoriesAdded += 1
    }

    const knownResources = [...currentResources]
    const resourceIdMap = new Map<string, string>()
    let resourcesAdded = 0
    for (const incoming of data.resources) {
      const sameId = knownResources.find((resource) => resource.id === incoming.id)
      if (sameId) {
        resourceIdMap.set(incoming.id, sameId.id)
        continue
      }
      const normalizedName = normalizeName(incoming.name)
      const sameName = knownResources.find(
        (resource) => normalizeName(resource.name) === normalizedName,
      )
      if (sameName) {
        resourceIdMap.set(incoming.id, sameName.id)
        continue
      }
      await resourceStore.add(incoming)
      knownResources.push(incoming)
      resourceIdMap.set(incoming.id, incoming.id)
      resourcesAdded += 1
    }

    const knownSubjects = [...currentSubjects]
    const subjectIdMap = new Map<string, string>()
    let subjectsAdded = 0
    let recordsAdded = 0
    let recordsSkipped = 0
    let settingsAdded = 0

    for (const incoming of data.subjects) {
      const mappedCategoryId = incoming.categoryId
        ? categoryIdMap.get(incoming.categoryId) ?? incoming.categoryId
        : undefined

      const sameId = knownSubjects.find((subject) => subject.id === incoming.id)
      if (sameId) {
        subjectIdMap.set(incoming.id, sameId.id)
        continue
      }

      const normalizedName = incoming.name.trim().toLocaleLowerCase('tr-TR')
      const sameName = knownSubjects.find(
        (subject) =>
          (subject.categoryId ?? '') === (mappedCategoryId ?? '') &&
          subject.name.trim().toLocaleLowerCase('tr-TR') === normalizedName,
      )
      if (sameName) {
        subjectIdMap.set(incoming.id, sameName.id)
        continue
      }

      const mappedSubject: Subject = {
        ...incoming,
        ...(mappedCategoryId ? { categoryId: mappedCategoryId } : {}),
      }
      await subjectStore.add(mappedSubject)
      knownSubjects.push(mappedSubject)
      subjectIdMap.set(incoming.id, mappedSubject.id)
      subjectsAdded += 1
    }

    const knownRecordIds = new Set(currentRecords.map((record) => record.id))
    for (const incoming of data.records) {
      if (knownRecordIds.has(incoming.id)) {
        recordsSkipped += 1
        continue
      }

      const mappedSubjectId =
        subjectIdMap.get(incoming.subjectId) ??
        knownSubjects.find((subject) => subject.id === incoming.subjectId)?.id
      if (!mappedSubjectId) {
        throw new Error(
          `"${incoming.topic}" kaydının dersi bulunamadı. Yedek içe aktarılmadı.`,
        )
      }

      const mappedResourceId = incoming.resourceId
        ? resourceIdMap.get(incoming.resourceId) ?? incoming.resourceId
        : undefined
      await recordStore.add({
        ...incoming,
        subjectId: mappedSubjectId,
        ...(mappedResourceId ? { resourceId: mappedResourceId } : {}),
      })
      knownRecordIds.add(incoming.id)
      recordsAdded += 1
    }

    let courseResourcesAdded = 0
    const knownRelationIds = new Set(currentCourseResources.map((relation) => relation.id))
    const knownRelationByKey = new Map<string, CourseResource>()
    for (const relation of currentCourseResources) {
      knownRelationByKey.set(`${relation.subjectId}\u0000${relation.resourceId}`, relation)
    }
    for (const incoming of data.courseResources) {
      if (knownRelationIds.has(incoming.id)) continue
      const mappedSubjectId = subjectIdMap.get(incoming.subjectId) ?? incoming.subjectId
      const mappedResourceId = resourceIdMap.get(incoming.resourceId) ?? incoming.resourceId
      const key = `${mappedSubjectId}\u0000${mappedResourceId}`
      const existing = knownRelationByKey.get(key)
      if (existing) {
        const merged: CourseResource = {
          ...existing,
          completed: existing.completed || incoming.completed,
          updatedAt: existing.updatedAt > incoming.updatedAt ? existing.updatedAt : incoming.updatedAt,
          ...(existing.completedAt || incoming.completedAt
            ? { completedAt: [existing.completedAt, incoming.completedAt].filter(Boolean).sort().at(-1) as string }
            : {}),
        }
        await courseResourceStore.put(merged)
        knownRelationByKey.set(key, merged)
        continue
      }
      const mapped: CourseResource = { ...incoming, subjectId: mappedSubjectId, resourceId: mappedResourceId }
      await courseResourceStore.add(mapped)
      knownRelationIds.add(incoming.id)
      knownRelationByKey.set(key, mapped)
      courseResourcesAdded += 1
    }

    const knownSettingKeys = new Set(currentSettings.map((setting) => setting.key))
    const portablePreferenceKeys = new Set(['ui.theme', 'ui.accent', 'ui.language'])
    for (const setting of data.settings) {
      // Appearance and language preferences travel with the backup.
      if (portablePreferenceKeys.has(setting.key)) {
        await settingsStore.put(setting)
        if (!knownSettingKeys.has(setting.key)) settingsAdded += 1
        knownSettingKeys.add(setting.key)
        continue
      }

      // The desktop app seeds starter topics before the user imports their
      // browser backup. Merge topic rows instead of skipping the setting, so
      // IDs, custom topics and completed-state history survive the migration.
      if (setting.key === 'study.topics' && typeof setting.value === 'string') {
        const existingSetting = currentSettings.find((item) => item.key === setting.key)
        let incomingTopics: StudyTopic[] = []
        let existingTopics: StudyTopic[] = []
        try {
          const parsed: unknown = JSON.parse(setting.value)
          if (Array.isArray(parsed)) {
            incomingTopics = parsed.filter((item): item is StudyTopic => {
              if (!item || typeof item !== 'object') return false
              const topic = item as Partial<StudyTopic>
              return typeof topic.id === 'string' && typeof topic.subjectId === 'string' &&
                typeof topic.name === 'string' && typeof topic.completed === 'boolean' &&
                typeof topic.createdAt === 'string' && typeof topic.updatedAt === 'string'
            })
          }
        } catch {
          // Invalid incoming topic data is not allowed to replace valid local data.
          if (!existingSetting) {
            await settingsStore.add(setting)
            knownSettingKeys.add(setting.key)
            settingsAdded += 1
          }
          continue
        }
        if (existingSetting && typeof existingSetting.value === 'string') {
          try {
            const parsed: unknown = JSON.parse(existingSetting.value)
            if (Array.isArray(parsed)) {
              existingTopics = parsed.filter((item): item is StudyTopic => {
                if (!item || typeof item !== 'object') return false
                const topic = item as Partial<StudyTopic>
                return typeof topic.id === 'string' && typeof topic.subjectId === 'string' &&
                  typeof topic.name === 'string' && typeof topic.completed === 'boolean' &&
                  typeof topic.createdAt === 'string' && typeof topic.updatedAt === 'string'
              })
            }
          } catch {
            existingTopics = []
          }
        }

        const mergedTopics = new Map<string, StudyTopic>()
        const topicKey = (topic: StudyTopic) => `${topic.subjectId}\u0000${normalizeName(topic.name)}`
        for (const topic of existingTopics) mergedTopics.set(topicKey(topic), topic)
        for (const incomingTopic of incomingTopics) {
          const mappedSubjectId = subjectIdMap.get(incomingTopic.subjectId) ?? incomingTopic.subjectId
          const incoming = { ...incomingTopic, subjectId: mappedSubjectId }
          const key = topicKey(incoming)
          const existing = mergedTopics.get(key)
          if (!existing) {
            mergedTopics.set(key, incoming)
            continue
          }
          mergedTopics.set(key, {
            ...existing,
            ...incoming,
            completed: existing.completed || incoming.completed,
            priority: existing.priority === 'high' || incoming.priority === 'high' ? 'high' : (incoming.priority ?? existing.priority),
            createdAt: existing.createdAt < incoming.createdAt ? existing.createdAt : incoming.createdAt,
            updatedAt: existing.updatedAt > incoming.updatedAt ? existing.updatedAt : incoming.updatedAt,
            ...(existing.completedAt || incoming.completedAt
              ? { completedAt: [existing.completedAt, incoming.completedAt].filter(Boolean).sort().at(-1) }
              : {}),
          })
        }
        await settingsStore.put({ ...setting, value: JSON.stringify([...mergedTopics.values()]), updatedAt: new Date().toISOString() })
        if (!knownSettingKeys.has(setting.key)) settingsAdded += 1
        knownSettingKeys.add(setting.key)
        continue
      }

      if (knownSettingKeys.has(setting.key)) continue
      await settingsStore.add(setting)
      knownSettingKeys.add(setting.key)
      settingsAdded += 1
    }

    await tx.done
    invalidateSettingsCache()
    return {
      categoriesAdded,
      subjectsAdded,
      recordsAdded,
      recordsSkipped,
      settingsAdded,
      resourcesAdded,
      courseResourcesAdded,
    }
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // The transaction may already have completed or been aborted.
    }
    try {
      await tx.done
    } catch {
      // Consume the abort completion error.
    }
    throw error
  }
}

/** Clears local data explicitly requested by the user. The settings workflow reseeds the starter curriculum afterwards. */
export async function resetAllData(): Promise<number> {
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
  const recordsDeleted = await recordStore.count()

  await Promise.all([
    categoryStore.clear(),
    subjectStore.clear(),
    recordStore.clear(),
    settingsStore.clear(),
    resourceStore.clear(),
    courseResourceStore.clear(),
  ])
  await tx.done
  invalidateSettingsCache()
  return recordsDeleted
}
