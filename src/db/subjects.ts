import { legacyExamTypeForCategory, openDatabase } from './schema'
import { createId } from '../utils/id'
import type { Subject } from '../types/study'
import { emitLocalDataChange } from './changeBus'
import { invalidateSettingsCache } from './settings'

export async function getSubjects(): Promise<Subject[]> {
  const db = await openDatabase()
  const [subjects, categories] = await Promise.all([
    db.getAll('subjects'),
    db.getAll('categories'),
  ])
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]))

  return subjects.sort((a, b) => {
    const categoryA = categoryNames.get(a.categoryId ?? '') ?? '\uffff'
    const categoryB = categoryNames.get(b.categoryId ?? '') ?? '\uffff'
    const examOrder = ['TYT', 'AYT', 'YDT']
    const rankA = examOrder.indexOf(categoryA) === -1 ? 3 : examOrder.indexOf(categoryA)
    const rankB = examOrder.indexOf(categoryB) === -1 ? 3 : examOrder.indexOf(categoryB)
    if (rankA !== rankB) return rankA - rankB
    const categoryOrder = categoryA.localeCompare(categoryB, 'tr')
    if (categoryOrder !== 0) return categoryOrder
    return a.name.localeCompare(b.name, 'tr')
  })
}

export async function addSubject(
  name: string,
  categoryId?: string,
): Promise<Subject> {
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Ders adı boş olamaz.')
  if (trimmedName.length > 80) {
    throw new Error('Ders adı en fazla 80 karakter olabilir.')
  }

  const db = await openDatabase()
  const [subjects, category] = await Promise.all([
    db.getAll('subjects'),
    categoryId ? db.get('categories', categoryId) : Promise.resolve(undefined),
  ])
  if (categoryId && !category) throw new Error('Seçilen kategori bulunamadı.')

  const normalized = trimmedName.toLocaleLowerCase('tr-TR')
  if (
    subjects.some(
      (subject) =>
        (subject.categoryId ?? '') === (categoryId ?? '') &&
        subject.name.trim().toLocaleLowerCase('tr-TR') === normalized,
    )
  ) {
    throw new Error('Bu kategoride aynı isimli bir ders zaten var.')
  }

  const subject: Subject = {
    id: createId(),
    name: trimmedName,
    ...(categoryId ? { categoryId } : {}),
    ...(legacyExamTypeForCategory(categoryId)
      ? { examType: legacyExamTypeForCategory(categoryId) }
      : {}),
    createdAt: new Date().toISOString(),
  }
  await db.add('subjects', subject)
  emitLocalDataChange()
  return subject
}

export async function updateSubjectCategory(
  id: string,
  categoryId?: string,
): Promise<Subject> {
  const db = await openDatabase()
  const subject = await db.get('subjects', id)
  if (!subject) throw new Error('Ders bulunamadı.')

  if (categoryId && !(await db.get('categories', categoryId))) {
    throw new Error('Seçilen kategori bulunamadı.')
  }

  const allSubjects = await db.getAll('subjects')
  const normalizedName = subject.name.trim().toLocaleLowerCase('tr-TR')
  if (
    allSubjects.some(
      (item) =>
        item.id !== id &&
        (item.categoryId ?? '') === (categoryId ?? '') &&
        item.name.trim().toLocaleLowerCase('tr-TR') === normalizedName,
    )
  ) {
    throw new Error('Bu kategoride aynı isimli bir ders zaten var.')
  }

  const updated: Subject = { ...subject }
  if (categoryId) updated.categoryId = categoryId
  else delete updated.categoryId

  const legacyType = legacyExamTypeForCategory(categoryId)
  if (legacyType) updated.examType = legacyType
  else delete updated.examType

  await db.put('subjects', updated)
  emitLocalDataChange()
  return updated
}

export async function renameSubject(
  id: string,
  name: string,
): Promise<Subject> {
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Ders adı boş olamaz.')
  if (trimmedName.length > 80) {
    throw new Error('Ders adı en fazla 80 karakter olabilir.')
  }

  const db = await openDatabase()
  const subject = await db.get('subjects', id)
  if (!subject) throw new Error('Ders bulunamadı.')

  const normalized = trimmedName.toLocaleLowerCase('tr-TR')
  const subjects = await db.getAll('subjects')
  if (
    subjects.some(
      (item) =>
        item.id !== id &&
        (item.categoryId ?? '') === (subject.categoryId ?? '') &&
        item.name.trim().toLocaleLowerCase('tr-TR') === normalized,
    )
  ) {
    throw new Error('Bu kategoride aynı isimli bir ders zaten var.')
  }

  const updated: Subject = { ...subject, name: trimmedName }
  await db.put('subjects', updated)
  emitLocalDataChange()
  return updated
}

export async function deleteSubject(id: string): Promise<void> {
  const db = await openDatabase()
  const tx = db.transaction(['subjects', 'records', 'settings', 'courseResources'], 'readwrite')
  const subjectStore = tx.objectStore('subjects')
  const recordStore = tx.objectStore('records')
  const settingsStore = tx.objectStore('settings')
  const courseResourceStore = tx.objectStore('courseResources')
  const [subject, linkedRecordCount, topicsSetting, relations] = await Promise.all([
    subjectStore.get(id),
    recordStore.index('by-subject').count(id),
    settingsStore.get('study.topics'),
    courseResourceStore.index('by-subject').getAll(id),
  ])

  if (!subject) {
    await tx.done
    throw new Error('Ders bulunamadı.')
  }
  if (linkedRecordCount > 0) {
    await tx.done
    throw new Error(
      `Bu derse ait ${linkedRecordCount} çalışma kaydı var. Geçmişi korumak için önce kayıtları düzenle veya sil.`,
    )
  }

  await subjectStore.delete(id)
  for (const relation of relations) await courseResourceStore.delete(relation.id)

  // Keep the topic setting free of entries that belong to a removed subject.
  if (topicsSetting && typeof topicsSetting.value === 'string') {
    try {
      const parsed: unknown = JSON.parse(topicsSetting.value)
      if (Array.isArray(parsed)) {
        const remaining = parsed.filter((item) => {
          if (!item || typeof item !== 'object') return true
          return (item as { subjectId?: unknown }).subjectId !== id
        })
        await settingsStore.put({
          ...topicsSetting,
          value: JSON.stringify(remaining),
          updatedAt: new Date().toISOString(),
        })
      }
    } catch {
      // Preserve malformed legacy settings rather than overwriting them.
    }
  }

  await tx.done
  invalidateSettingsCache()
  emitLocalDataChange()
}
