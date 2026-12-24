import { openDatabase } from './schema'
import { createId } from '../utils/id'
import type { Category, Subject } from '../types/study'
import { emitLocalDataChange } from './changeBus'

export async function getCategories(): Promise<Category[]> {
  const db = await openDatabase()
  return (await db.getAll('categories')).sort((a, b) =>
    a.name.localeCompare(b.name, 'tr'),
  )
}

export async function addCategory(name: string): Promise<Category> {
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Kategori adı boş olamaz.')
  if (trimmedName.length > 80) {
    throw new Error('Kategori adı en fazla 80 karakter olabilir.')
  }

  const db = await openDatabase()
  const categories = await db.getAll('categories')
  const normalized = trimmedName.toLocaleLowerCase('tr-TR')
  if (
    categories.some(
      (category) =>
        category.name.trim().toLocaleLowerCase('tr-TR') === normalized,
    )
  ) {
    throw new Error('Bu isimde bir kategori zaten var.')
  }

  const now = new Date().toISOString()
  const category: Category = {
    id: createId(),
    name: trimmedName,
    createdAt: now,
    updatedAt: now,
  }
  await db.add('categories', category)
  emitLocalDataChange()
  return category
}

export async function renameCategory(
  id: string,
  name: string,
): Promise<Category> {
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Kategori adı boş olamaz.')
  if (trimmedName.length > 80) {
    throw new Error('Kategori adı en fazla 80 karakter olabilir.')
  }

  const db = await openDatabase()
  const category = await db.get('categories', id)
  if (!category) throw new Error('Kategori bulunamadı.')

  const normalized = trimmedName.toLocaleLowerCase('tr-TR')
  const categories = await db.getAll('categories')
  if (
    categories.some(
      (item) =>
        item.id !== id &&
        item.name.trim().toLocaleLowerCase('tr-TR') === normalized,
    )
  ) {
    throw new Error('Bu isimde bir kategori zaten var.')
  }

  const updated: Category = {
    ...category,
    name: trimmedName,
    updatedAt: new Date().toISOString(),
  }
  await db.put('categories', updated)
  emitLocalDataChange()
  return updated
}

export async function deleteCategory(id: string): Promise<number> {
  const db = await openDatabase()
  const tx = db.transaction(['categories', 'subjects'], 'readwrite')
  const categoryStore = tx.objectStore('categories')
  const subjectStore = tx.objectStore('subjects')
  const category = await categoryStore.get(id)

  if (!category) {
    await tx.done
    throw new Error('Kategori bulunamadı.')
  }

  const subjects = await subjectStore.getAll()
  const attached = subjects.filter((subject) => subject.categoryId === id)
  for (const subject of attached) {
    const updated: Subject = { ...subject }
    delete updated.categoryId
    delete updated.examType
    await subjectStore.put(updated)
  }

  await categoryStore.delete(id)
  await tx.done
  emitLocalDataChange()
  return attached.length
}
