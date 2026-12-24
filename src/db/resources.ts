import { openDatabase } from './schema'
import { createId } from '../utils/id'
import { normalizeText } from '../utils/normalize'
import type { CourseResource, Resource, ResourceDraft } from '../types/resource'
import { emitLocalDataChange } from './changeBus'

export interface SubjectResourceEntry {
  resource: Resource
  relation: CourseResource
}

const MAX_NAME_LENGTH = 120

function normalizeDraft(draft: ResourceDraft): ResourceDraft {
  const name = draft.name.trim()
  if (!name) throw new Error('Kaynak adı boş olamaz.')
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error(`Kaynak adı en fazla ${MAX_NAME_LENGTH} karakter olabilir.`)
  }
  const publisher = draft.publisher?.trim()
  const notes = draft.notes?.trim()
  return {
    name,
    ...(publisher ? { publisher } : {}),
    ...(notes ? { notes } : {}),
  }
}

export async function getResources(): Promise<Resource[]> {
  const db = await openDatabase()
  return (await db.getAll('resources')).sort((a, b) =>
    a.name.localeCompare(b.name, 'tr'),
  )
}

export async function createResource(draft: ResourceDraft): Promise<Resource> {
  const normalized = normalizeDraft(draft)
  const db = await openDatabase()
  const resources = await db.getAll('resources')
  const key = normalizeText(normalized.name)
  if (resources.some((resource) => normalizeText(resource.name) === key)) {
    throw new Error('Bu isimde bir kaynak zaten var.')
  }

  const now = new Date().toISOString()
  const resource: Resource = {
    id: createId(),
    name: normalized.name,
    ...(normalized.publisher ? { publisher: normalized.publisher } : {}),
    ...(normalized.notes ? { notes: normalized.notes } : {}),
    createdAt: now,
    updatedAt: now,
  }
  await db.add('resources', resource)
  emitLocalDataChange()
  return resource
}

/**
 * Deletes a central resource and all of its subject assignments. Deletion is
 * blocked while any study record still references the resource so history is
 * preserved (mirrors the subject delete policy).
 */
export async function deleteResource(
  id: string,
): Promise<{ removedRelations: number }> {
  const db = await openDatabase()
  const tx = db.transaction(['resources', 'courseResources', 'records'], 'readwrite')
  const resourceStore = tx.objectStore('resources')
  const courseResourceStore = tx.objectStore('courseResources')
  const recordStore = tx.objectStore('records')

  const resource = await resourceStore.get(id)
  if (!resource) {
    await tx.done
    throw new Error('Kaynak bulunamadı.')
  }

  const records = await recordStore.getAll()
  const linkedRecordCount = records.filter((record) => record.resourceId === id).length
  if (linkedRecordCount > 0) {
    await tx.done
    throw new Error(
      `Bu kaynağa bağlı ${linkedRecordCount} çalışma kaydı var. Geçmişi korumak için önce kayıtları düzenle veya sil.`,
    )
  }

  const relations = await courseResourceStore.getAll()
  const attached = relations.filter((relation) => relation.resourceId === id)
  for (const relation of attached) await courseResourceStore.delete(relation.id)

  await resourceStore.delete(id)
  await tx.done
  emitLocalDataChange()
  return { removedRelations: attached.length }
}

export async function getCourseResources(): Promise<CourseResource[]> {
  const db = await openDatabase()
  return db.getAll('courseResources')
}

export async function getCourseResourcesBySubject(
  subjectId: string,
): Promise<CourseResource[]> {
  const db = await openDatabase()
  return db.getAllFromIndex('courseResources', 'by-subject', subjectId)
}

/** Joins a subject's assigned resources with their central records. */
export async function getResourcesForSubject(
  subjectId: string,
): Promise<SubjectResourceEntry[]> {
  const db = await openDatabase()
  const [relations, resources] = await Promise.all([
    db.getAllFromIndex('courseResources', 'by-subject', subjectId),
    db.getAll('resources'),
  ])
  const resourceById = new Map(resources.map((resource) => [resource.id, resource]))
  const entries: SubjectResourceEntry[] = []
  for (const relation of relations) {
    const resource = resourceById.get(relation.resourceId)
    if (resource) entries.push({ resource, relation })
  }
  return entries.sort((a, b) => a.resource.name.localeCompare(b.resource.name, 'tr'))
}

/**
 * Assigns a resource to a subject. Existing assignment is returned unchanged,
 * so re-adding never duplicates the relation.
 */
export async function assignResourceToSubject(
  resourceId: string,
  subjectId: string,
): Promise<CourseResource> {
  const db = await openDatabase()
  const [resource, subject] = await Promise.all([
    db.get('resources', resourceId),
    db.get('subjects', subjectId),
  ])
  if (!resource) throw new Error('Kaynak bulunamadı.')
  if (!subject) throw new Error('Ders bulunamadı.')

  const existing = await db.getAllFromIndex('courseResources', 'by-subject', subjectId)
  const already = existing.find((relation) => relation.resourceId === resourceId)
  if (already) return already

  const now = new Date().toISOString()
  const relation: CourseResource = {
    id: createId(),
    resourceId,
    subjectId,
    completed: false,
    createdAt: now,
    updatedAt: now,
  }
  await db.add('courseResources', relation)
  emitLocalDataChange()
  return relation
}

/** Removes only the subject↔resource relation; the central resource and its
 * other subject assignments are untouched. */
export async function removeResourceFromSubject(id: string): Promise<void> {
  const db = await openDatabase()
  await db.delete('courseResources', id)
  emitLocalDataChange()
}

export async function setResourceCompletion(
  id: string,
  completed: boolean,
): Promise<CourseResource> {
  const db = await openDatabase()
  const relation = await db.get('courseResources', id)
  if (!relation) throw new Error('Ders kaynağı bulunamadı.')
  const now = new Date().toISOString()
  const updated: CourseResource = {
    ...relation,
    completed,
    updatedAt: now,
    ...(completed ? { completedAt: now } : {}),
  }
  if (!completed) {
    delete updated.completedAt
  }
  await db.put('courseResources', updated)
  emitLocalDataChange()
  return updated
}
