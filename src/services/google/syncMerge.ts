import type { AppSetting, Category, StudyRecord, StudyTopic, Subject } from '../../types/study'
import type { CourseResource, Resource } from '../../types/resource'
import type { SyncedDataSnapshot } from '../../db/sync'
import { normalizeName } from '../../utils/normalize'

export type SyncCollection =
  | 'categories'
  | 'subjects'
  | 'records'
  | 'resources'
  | 'courseResources'
  | 'settings'

export const SYNC_COLLECTIONS: readonly SyncCollection[] = [
  'categories',
  'subjects',
  'records',
  'resources',
  'courseResources',
  'settings',
]

export interface SyncEntry {
  updatedAt: string
  deleted?: boolean
  data?: unknown
}

export interface SyncConflict {
  collection: SyncCollection
  key: string
  rejectedAt: string
  kept: 'local' | 'remote'
  deleted: boolean
  data?: unknown
}

export interface DriveSyncDocument {
  format: 'calisma-defteri-drive-sync'
  version: 1
  updatedAt: string
  deviceId: string
  entities: Record<SyncCollection, Record<string, SyncEntry>>
  conflicts?: SyncConflict[]
}

export interface LocalSyncBaseline {
  entities: Record<SyncCollection, Record<string, string | null>>
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`
}

/** Deterministic 64-bit FNV-1a digest used to detect local/remote changes. */
export function signatureFor(value: unknown): string {
  const text = canonicalJson(value)
  let low = 0x811c9dc5
  let high = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    low ^= code
    low = Math.imul(low, 0x01000193) >>> 0
    high ^= (code + index) & 0xffff
    high = Math.imul(high, 0x01000193) >>> 0
  }
  return `${low.toString(16).padStart(8, '0')}${high.toString(16).padStart(8, '0')}`
}

function emptyLocalMaps(): Record<SyncCollection, Map<string, SnapshotEntity>> {
  return {
    categories: new Map(),
    subjects: new Map(),
    records: new Map(),
    resources: new Map(),
    courseResources: new Map(),
    settings: new Map(),
  }
}

function emptyEntityMap<T>(): Record<SyncCollection, Record<string, T>> {
  return {
    categories: {},
    subjects: {},
    records: {},
    resources: {},
    courseResources: {},
    settings: {},
  }
}

export function emptyDriveSyncDocument(now: string, deviceId: string): DriveSyncDocument {
  return {
    format: 'calisma-defteri-drive-sync',
    version: 1,
    updatedAt: now,
    deviceId,
    entities: emptyEntityMap<SyncEntry>(),
    conflicts: [],
  }
}

export function emptyBaseline(): LocalSyncBaseline {
  return { entities: emptyEntityMap<string | null>() }
}

type SnapshotEntity = Category | Subject | StudyRecord | Resource | CourseResource | AppSetting

function snapshotToMaps(data: SyncedDataSnapshot): Record<SyncCollection, Map<string, SnapshotEntity>> {
  const maps: Record<SyncCollection, Map<string, SnapshotEntity>> = {
    categories: new Map(data.categories.map((item) => [item.id, item])),
    subjects: new Map(data.subjects.map((item) => [item.id, item])),
    records: new Map(data.records.map((item) => [item.id, item])),
    resources: new Map(data.resources.map((item) => [item.id, item])),
    courseResources: new Map(data.courseResources.map((item) => [item.id, item])),
    settings: new Map(data.settings.map((item) => [item.key, item])),
  }
  return maps
}

function mapsToSnapshot(maps: Record<SyncCollection, Map<string, SnapshotEntity>>): SyncedDataSnapshot {
  return {
    categories: [...maps.categories.values()] as Category[],
    subjects: [...maps.subjects.values()] as Subject[],
    records: [...maps.records.values()] as StudyRecord[],
    resources: [...maps.resources.values()] as Resource[],
    courseResources: [...maps.courseResources.values()] as CourseResource[],
    settings: [...maps.settings.values()] as AppSetting[],
  }
}

function entityTimestamp(value: unknown, fallback: string): string {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.updatedAt === 'string' && Number.isFinite(Date.parse(record.updatedAt))) {
      return record.updatedAt
    }
    if (typeof record.createdAt === 'string' && Number.isFinite(Date.parse(record.createdAt))) {
      return record.createdAt
    }
  }
  return fallback
}

function timeValue(value: string | undefined): number {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export interface MergeResult {
  merged: SyncedDataSnapshot
  document: DriveSyncDocument
  baseline: LocalSyncBaseline
  conflictsAdded: number
}

/**
 * Three-way merge between local data, the remote Drive document and the local
 * baseline from the previous sync. Unchanged sides keep their value; one-sided
 * changes win; two-sided conflicts are resolved deterministically by entity
 * modification time (then device id) and the losing version is preserved in
 * the conflict log so no user data is silently discarded.
 */
export function mergeDriveSync(
  local: SyncedDataSnapshot,
  remote: DriveSyncDocument | null,
  baseline: LocalSyncBaseline | null,
  now: string,
  deviceId: string,
): MergeResult {
  const localMaps = snapshotToMaps(local)
  const mergedMaps = emptyLocalMaps()
  const baselineEntries = emptyEntityMap<string | null>()
  const entities = emptyEntityMap<SyncEntry>()
  const conflicts: SyncConflict[] = [...(remote?.conflicts ?? [])]
  let conflictsAdded = 0
  const remoteDeviceId = remote?.deviceId ?? ''

  for (const collection of SYNC_COLLECTIONS) {
    const localMap = localMaps[collection]
    const baseMap = baseline?.entities[collection] ?? {}
    const remoteMap = remote?.entities[collection] ?? {}
    const keys = new Set<string>([
      ...localMap.keys(),
      ...Object.keys(baseMap),
      ...Object.keys(remoteMap),
    ])

    for (const key of [...keys].sort()) {
      const localValue = localMap.get(key)
      const localPresent = localValue !== undefined
      const localSig = localPresent ? signatureFor(localValue) : null
      const baseHas = Object.prototype.hasOwnProperty.call(baseMap, key)
      const baseSig = baseHas ? baseMap[key] : undefined
      const remoteEntry = Object.prototype.hasOwnProperty.call(remoteMap, key)
        ? remoteMap[key]
        : undefined
      const remotePresent = remoteEntry !== undefined
      const remoteSig = remoteEntry
        ? (remoteEntry.deleted ? null : signatureFor(remoteEntry.data))
        : undefined

      const localChanged = baseHas
        ? (localPresent ? localSig : null) !== baseSig
        : localPresent
      const remoteChanged = remotePresent
        ? (baseHas ? remoteSig !== baseSig : true)
        : false

      let finalEntry: SyncEntry | undefined
      let finalValue: SnapshotEntity | undefined

      if (!localChanged && !remoteChanged) {
        if (remotePresent) {
          finalEntry = remoteEntry
          finalValue = remoteEntry.deleted
            ? undefined
            : localPresent ? localValue : undefined
          if (!remoteEntry.deleted && !localPresent && remoteEntry.data !== undefined) {
            finalValue = remoteEntry.data as SnapshotEntity
          }
        } else if (localPresent) {
          finalEntry = {
            updatedAt: entityTimestamp(localValue, now),
            data: localValue,
          }
          finalValue = localValue
        }
      } else if (localChanged && !remoteChanged) {
        if (localPresent) {
          finalEntry = { updatedAt: entityTimestamp(localValue, now), data: localValue }
          finalValue = localValue
        } else {
          finalEntry = { updatedAt: now, deleted: true }
        }
      } else if (!localChanged && remoteChanged) {
        finalEntry = remoteEntry
        if (remoteEntry && !remoteEntry.deleted) {
          finalValue = (remoteEntry.data ?? localValue) as SnapshotEntity
        }
      } else if (
        collection === 'settings' &&
        key === 'study.topics' &&
        localPresent &&
        remoteEntry &&
        !remoteEntry.deleted
      ) {
        // Topic progress is additive: combine rows from both sides instead of
        // discarding one device's completions when the setting changed offline.
        const mergedTopicSetting = mergeTopicSettings(localValue, remoteEntry.data)
        if (mergedTopicSetting) {
          finalEntry = {
            updatedAt: mergedTopicSetting.updatedAt,
            data: mergedTopicSetting,
          }
          finalValue = mergedTopicSetting
        } else {
          const localTime = entityTimestamp(localValue, now)
          const remoteTime = remoteEntry.updatedAt
          const localWins = timeValue(localTime) > timeValue(remoteTime) ||
            (timeValue(localTime) === timeValue(remoteTime) && deviceId > remoteDeviceId)
          if (localWins) {
            finalEntry = { updatedAt: localTime, data: localValue }
            finalValue = localValue
            conflicts.push({
              collection,
              key,
              rejectedAt: now,
              kept: 'local',
              deleted: false,
              data: remoteEntry.data,
            })
          } else {
            finalEntry = remoteEntry
            finalValue = remoteEntry.data as SnapshotEntity
            conflicts.push({
              collection,
              key,
              rejectedAt: now,
              kept: 'remote',
              deleted: false,
              data: localValue,
            })
          }
          conflictsAdded += 1
        }
      } else {
        // Both sides changed since the last sync.
        const sameResult = (localPresent ? localSig : null) === (remoteEntry?.deleted ? null : remoteSig)
        if (sameResult) {
          finalEntry = remoteEntry
          if (localPresent) finalValue = localValue
        } else {
          const localTime = localPresent ? entityTimestamp(localValue, now) : now
          const remoteTime = remoteEntry?.updatedAt ?? ''
          const localMs = timeValue(localTime)
          const remoteMs = timeValue(remoteTime)
          const localWins = localMs > remoteMs ||
            (localMs === remoteMs && deviceId > remoteDeviceId)
          if (localWins) {
            finalEntry = localPresent
              ? { updatedAt: localTime, data: localValue }
              : { updatedAt: localTime, deleted: true }
            if (localPresent) finalValue = localValue
            conflicts.push({
              collection,
              key,
              rejectedAt: now,
              kept: 'local',
              deleted: !remoteEntry || Boolean(remoteEntry.deleted),
              ...(remoteEntry?.deleted === false ? { data: remoteEntry.data } : {}),
            })
          } else {
            finalEntry = remoteEntry ?? { updatedAt: now, deleted: true }
            if (remoteEntry && !remoteEntry.deleted) {
              finalValue = remoteEntry.data as SnapshotEntity
            }
            conflicts.push({
              collection,
              key,
              rejectedAt: now,
              kept: 'remote',
              deleted: !localPresent,
              ...(localPresent ? { data: localValue } : {}),
            })
          }
          conflictsAdded += 1
        }
      }

      if (finalEntry) entities[collection][key] = finalEntry
      if (finalValue !== undefined) mergedMaps[collection].set(key, finalValue)
      baselineEntries[collection][key] = finalValue !== undefined ? signatureFor(finalValue) : null
    }
  }

  // Canonicalize merged collections so identical entities created on different
  // devices (for example independently seeded default curriculum rows) are
  // collapsed into one row before they are written locally or uploaded back.
  canonicalizeSyncedMaps(mergedMaps, entities, now)

  // Rebuild baseline signatures after canonicalization so merged-away rows are
  // tracked as tombstones and surviving rows keep their new signatures.
  for (const collection of SYNC_COLLECTIONS) {
    baselineEntries[collection] = {}
    for (const key of Object.keys(entities[collection])) {
      const value = mergedMaps[collection].get(key)
      baselineEntries[collection][key] = value !== undefined ? signatureFor(value) : null
    }
  }

  const trimmedConflicts = conflicts.slice(-50)
  const document: DriveSyncDocument = {
    format: 'calisma-defteri-drive-sync',
    version: 1,
    updatedAt: now,
    deviceId,
    entities,
    conflicts: trimmedConflicts,
  }

  return {
    merged: mapsToSnapshot(mergedMaps),
    document,
    baseline: { entities: baselineEntries },
    conflictsAdded,
  }
}



function parseTopicRows(value: string): StudyTopic[] | null {
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return null
    return parsed.filter((item): item is StudyTopic => {
      if (!isRecord(item)) return false
      return typeof item.id === 'string' && typeof item.subjectId === 'string' &&
        typeof item.name === 'string' && typeof item.completed === 'boolean' &&
        typeof item.createdAt === 'string' && typeof item.updatedAt === 'string'
    })
  } catch {
    return null
  }
}

function mergeTopicSettings(localValue: unknown, remoteValue: unknown): AppSetting | null {
  const local = localValue as AppSetting | undefined
  const remote = remoteValue as AppSetting | undefined
  if (!local || !remote || typeof local.value !== 'string' || typeof remote.value !== 'string') {
    return null
  }
  const localTopics = parseTopicRows(local.value)
  const remoteTopics = parseTopicRows(remote.value)
  if (!localTopics || !remoteTopics) return null
  const merged = new Map<string, StudyTopic>()
  for (const topic of [...localTopics, ...remoteTopics]) {
    const key = `${topic.subjectId}\u0000${normalizeName(topic.name)}`
    const existing = merged.get(key)
    if (!existing) {
      merged.set(key, topic)
      continue
    }
    merged.set(key, {
      ...existing,
      completed: existing.completed || topic.completed,
      priority: existing.priority === 'high' || topic.priority === 'high'
        ? 'high'
        : (existing.priority ?? topic.priority),
      createdAt: existing.createdAt < topic.createdAt ? existing.createdAt : topic.createdAt,
      updatedAt: existing.updatedAt > topic.updatedAt ? existing.updatedAt : topic.updatedAt,
      ...(existing.completedAt || topic.completedAt
        ? { completedAt: [existing.completedAt, topic.completedAt].filter(Boolean).sort().at(-1) as string }
        : {}),
    })
  }
  return {
    ...local,
    value: JSON.stringify([...merged.values()]),
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
  }
}

function canonicalizeSyncedMaps(
  maps: Record<SyncCollection, Map<string, SnapshotEntity>>,
  entities: Record<SyncCollection, Record<string, SyncEntry>>,
  now: string,
): void {
  const retire = (collection: SyncCollection, key: string) => {
    maps[collection].delete(key)
    entities[collection][key] = { updatedAt: now, deleted: true }
  }
  const keep = (collection: SyncCollection, key: string, value: SnapshotEntity) => {
    const existing = entities[collection][key]
    entities[collection][key] = {
      updatedAt: existing && !existing.deleted ? existing.updatedAt : now,
      data: value,
    }
  }
  const pickSurvivor = <T extends { id: string; createdAt: string }>(
    items: T[],
    score: (item: T) => number,
  ): T =>
    [...items].sort(
      (left, right) =>
        score(right) - score(left) ||
        left.createdAt.localeCompare(right.createdAt) ||
        left.id.localeCompare(right.id),
    )[0]

  // Categories: same normalized name is the same category.
  const subjectCountByCategory = new Map<string, number>()
  for (const subject of maps.subjects.values() as Iterable<Subject>) {
    if (subject.categoryId) {
      subjectCountByCategory.set(subject.categoryId, (subjectCountByCategory.get(subject.categoryId) ?? 0) + 1)
    }
  }
  const categoryGroups = new Map<string, Category[]>()
  for (const category of maps.categories.values() as Iterable<Category>) {
    const key = normalizeName(category.name)
    const group = categoryGroups.get(key) ?? []
    group.push(category)
    categoryGroups.set(key, group)
  }
  const categoryIdMap = new Map<string, string>()
  for (const group of categoryGroups.values()) {
    const survivor = pickSurvivor(group, (item) => subjectCountByCategory.get(item.id) ?? 0)
    keep('categories', survivor.id, survivor)
    for (const category of group) {
      categoryIdMap.set(category.id, survivor.id)
      if (category.id !== survivor.id) retire('categories', category.id)
    }
  }
  for (const subject of [...(maps.subjects.values() as Iterable<Subject>)]) {
    if (subject.categoryId && categoryIdMap.has(subject.categoryId)) {
      const remapped = { ...subject, categoryId: categoryIdMap.get(subject.categoryId) }
      maps.subjects.set(subject.id, remapped)
      keep('subjects', subject.id, remapped)
    }
  }

  // Topics are stored inside a setting; parse them so counts and remapping can
  // include topic progress while subjects are deduplicated.
  const topicsSetting = maps.settings.get('study.topics') as AppSetting | undefined
  const topicRows = topicsSetting && typeof topicsSetting.value === 'string'
    ? parseTopicRows(topicsSetting.value)
    : null
  const topicCountBySubject = new Map<string, number>()
  for (const topic of topicRows ?? []) {
    topicCountBySubject.set(topic.subjectId, (topicCountBySubject.get(topic.subjectId) ?? 0) + 1)
  }
  const recordCountBySubject = new Map<string, number>()
  for (const record of maps.records.values() as Iterable<StudyRecord>) {
    recordCountBySubject.set(record.subjectId, (recordCountBySubject.get(record.subjectId) ?? 0) + 1)
  }

  // Subjects: same category + normalized name (ignoring a redundant category
  // prefix such as "TYT Matematik" inside TYT) is the same subject.
  const categoryNameById = new Map<string, string>()
  for (const category of maps.categories.values() as Iterable<Category>) {
    categoryNameById.set(category.id, normalizeName(category.name))
  }
  const subjectGroups = new Map<string, Subject[]>()
  for (const subject of maps.subjects.values() as Iterable<Subject>) {
    let normalizedName = normalizeName(subject.name)
    const categoryName = subject.categoryId ? categoryNameById.get(subject.categoryId) : undefined
    if (categoryName) {
      const prefix = `${categoryName} `
      if (normalizedName.startsWith(prefix)) normalizedName = normalizedName.slice(prefix.length)
    }
    const key = `${subject.categoryId ?? ''}\u0000${normalizedName}`
    const group = subjectGroups.get(key) ?? []
    group.push(subject)
    subjectGroups.set(key, group)
  }
  const subjectIdMap = new Map<string, string>()
  for (const group of subjectGroups.values()) {
    const survivor = pickSurvivor(
      group,
      (item) => (recordCountBySubject.get(item.id) ?? 0) * 1000 + (topicCountBySubject.get(item.id) ?? 0),
    )
    keep('subjects', survivor.id, survivor)
    for (const subject of group) {
      subjectIdMap.set(subject.id, survivor.id)
      if (subject.id !== survivor.id) retire('subjects', subject.id)
    }
  }
  for (const record of [...(maps.records.values() as Iterable<StudyRecord>)]) {
    if (subjectIdMap.has(record.subjectId)) {
      const remapped = { ...record, subjectId: subjectIdMap.get(record.subjectId)! }
      maps.records.set(record.id, remapped)
      keep('records', record.id, remapped)
    }
  }
  for (const relation of [...(maps.courseResources.values() as Iterable<CourseResource>)]) {
    if (subjectIdMap.has(relation.subjectId)) {
      const remapped = { ...relation, subjectId: subjectIdMap.get(relation.subjectId)! }
      maps.courseResources.set(relation.id, remapped)
      keep('courseResources', relation.id, remapped)
    }
  }

  // Resources: same normalized name is the same resource.
  const relationCountByResource = new Map<string, number>()
  for (const relation of maps.courseResources.values() as Iterable<CourseResource>) {
    relationCountByResource.set(relation.resourceId, (relationCountByResource.get(relation.resourceId) ?? 0) + 1)
  }
  const resourceGroups = new Map<string, Resource[]>()
  for (const resource of maps.resources.values() as Iterable<Resource>) {
    const key = normalizeName(resource.name)
    const group = resourceGroups.get(key) ?? []
    group.push(resource)
    resourceGroups.set(key, group)
  }
  const resourceIdMap = new Map<string, string>()
  for (const group of resourceGroups.values()) {
    const survivor = pickSurvivor(group, (item) => relationCountByResource.get(item.id) ?? 0)
    keep('resources', survivor.id, survivor)
    for (const resource of group) {
      resourceIdMap.set(resource.id, survivor.id)
      if (resource.id !== survivor.id) retire('resources', resource.id)
    }
  }
  for (const record of [...(maps.records.values() as Iterable<StudyRecord>)]) {
    if (record.resourceId && resourceIdMap.has(record.resourceId)) {
      const remapped = { ...record, resourceId: resourceIdMap.get(record.resourceId)! }
      maps.records.set(record.id, remapped)
      keep('records', record.id, remapped)
    }
  }
  for (const relation of [...(maps.courseResources.values() as Iterable<CourseResource>)]) {
    if (resourceIdMap.has(relation.resourceId)) {
      const remapped = { ...relation, resourceId: resourceIdMap.get(relation.resourceId)! }
      maps.courseResources.set(relation.id, remapped)
      keep('courseResources', relation.id, remapped)
    }
  }

  // Course resources: one relation per subject + resource.
  const relationGroups = new Map<string, CourseResource[]>()
  for (const relation of maps.courseResources.values() as Iterable<CourseResource>) {
    const key = `${relation.subjectId}\u0000${relation.resourceId}`
    const group = relationGroups.get(key) ?? []
    group.push(relation)
    relationGroups.set(key, group)
  }
  for (const group of relationGroups.values()) {
    const survivor = pickSurvivor(group, () => 0)
    let merged: CourseResource = { ...survivor }
    for (const relation of group) {
      if (relation.id === survivor.id) continue
      merged = {
        ...merged,
        completed: merged.completed || relation.completed,
        updatedAt: merged.updatedAt > relation.updatedAt ? merged.updatedAt : relation.updatedAt,
        ...(merged.completedAt || relation.completedAt
          ? { completedAt: [merged.completedAt, relation.completedAt].filter(Boolean).sort().at(-1) as string }
          : {}),
      }
      retire('courseResources', relation.id)
    }
    maps.courseResources.set(survivor.id, merged)
    keep('courseResources', survivor.id, merged)
  }

  // Study topics: remap to surviving subjects and merge identical topic names.
  if (topicRows && topicsSetting) {
    const mergedTopics = new Map<string, StudyTopic>()
    for (const topic of topicRows) {
      const subjectId = subjectIdMap.get(topic.subjectId) ?? topic.subjectId
      const current: StudyTopic = { ...topic, subjectId }
      const key = `${subjectId}\u0000${normalizeName(topic.name)}`
      const existing = mergedTopics.get(key)
      if (!existing) {
        mergedTopics.set(key, current)
        continue
      }
      mergedTopics.set(key, {
        ...existing,
        completed: existing.completed || current.completed,
        priority: existing.priority === 'high' || current.priority === 'high'
          ? 'high'
          : (existing.priority ?? current.priority),
        createdAt: existing.createdAt < current.createdAt ? existing.createdAt : current.createdAt,
        updatedAt: existing.updatedAt > current.updatedAt ? existing.updatedAt : current.updatedAt,
        ...(existing.completedAt || current.completedAt
          ? { completedAt: [existing.completedAt, current.completedAt].filter(Boolean).sort().at(-1) as string }
          : {}),
      })
    }
    const nextTopics = [...mergedTopics.values()]
    const nextValue = JSON.stringify(nextTopics)
    if (nextValue !== topicsSetting.value) {
      const updatedSetting: AppSetting = { ...topicsSetting, value: nextValue, updatedAt: now }
      maps.settings.set('study.topics', updatedSetting)
      keep('settings', 'study.topics', updatedSetting)
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateDriveSyncDocument(value: unknown): DriveSyncDocument {
  if (
    !isRecord(value) ||
    value.format !== 'calisma-defteri-drive-sync' ||
    value.version !== 1 ||
    typeof value.updatedAt !== 'string' ||
    typeof value.deviceId !== 'string' ||
    !isRecord(value.entities)
  ) {
    throw new Error('Google Drive senkronizasyon dosyası geçersiz veya desteklenmeyen biçimde.')
  }

  const entities = emptyEntityMap<SyncEntry>()
  for (const collection of SYNC_COLLECTIONS) {
    const rawCollection = value.entities[collection]
    if (!isRecord(rawCollection)) {
      throw new Error('Google Drive senkronizasyon dosyasında eksik veri bölümü var.')
    }
    for (const [key, rawEntry] of Object.entries(rawCollection)) {
      if (!key || !isRecord(rawEntry) || typeof rawEntry.updatedAt !== 'string') {
        throw new Error('Google Drive senkronizasyon dosyasında hatalı kayıt bulundu.')
      }
      if (rawEntry.deleted === true) {
        entities[collection][key] = { updatedAt: rawEntry.updatedAt, deleted: true }
        continue
      }
      if (!('data' in rawEntry) || !isRecord(rawEntry.data)) {
        throw new Error('Google Drive senkronizasyon dosyasında hatalı kayıt verisi bulundu.')
      }
      const data = rawEntry.data as Record<string, unknown>
      if (collection === 'settings') {
        if (data.key !== key) {
          throw new Error('Google Drive senkronizasyon dosyasında ayar anahtarı uyuşmuyor.')
        }
      } else if (data.id !== key) {
        throw new Error('Google Drive senkronizasyon dosyasında kayıt kimliği uyuşmuyor.')
      }
      entities[collection][key] = { updatedAt: rawEntry.updatedAt, data: rawEntry.data }
    }
  }

  const conflicts: SyncConflict[] = []
  if (Array.isArray(value.conflicts)) {
    for (const raw of value.conflicts) {
      if (!isRecord(raw)) continue
      if (
        typeof raw.collection !== 'string' ||
        !SYNC_COLLECTIONS.includes(raw.collection as SyncCollection) ||
        typeof raw.key !== 'string' ||
        typeof raw.rejectedAt !== 'string' ||
        (raw.kept !== 'local' && raw.kept !== 'remote') ||
        typeof raw.deleted !== 'boolean'
      ) {
        continue
      }
      conflicts.push({
        collection: raw.collection as SyncCollection,
        key: raw.key,
        rejectedAt: raw.rejectedAt,
        kept: raw.kept,
        deleted: raw.deleted,
        ...(raw.data !== undefined ? { data: raw.data } : {}),
      })
    }
  }

  return {
    format: 'calisma-defteri-drive-sync',
    version: 1,
    updatedAt: value.updatedAt,
    deviceId: value.deviceId,
    entities,
    conflicts,
  }
}

export function parseBaseline(raw: unknown): LocalSyncBaseline | null {
  if (!isRecord(raw) || !isRecord(raw.entities)) return null
  const entities = emptyEntityMap<string | null>()
  for (const collection of SYNC_COLLECTIONS) {
    const source = raw.entities[collection]
    if (!isRecord(source)) continue
    for (const [key, value] of Object.entries(source)) {
      if (value === null || typeof value === 'string') entities[collection][key] = value
    }
  }
  return { entities }
}

