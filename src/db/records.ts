import { legacyExamTypeForCategory, openDatabase } from './schema'
import { createId } from '../utils/id'
import { dateFromKey } from '../utils/datetime'
import type { StudyRecord, StudyRecordDraft } from '../types/study'
import { emitLocalDataChange } from './changeBus'

export async function getStudyRecordsByDate(
  date: string,
): Promise<StudyRecord[]> {
  const db = await openDatabase()
  const records = await db.getAllFromIndex('records', 'by-date', date)
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function getStudyRecordsForDateRange(
  startDate: string,
  endDate: string,
): Promise<StudyRecord[]> {
  if (startDate > endDate) {
    throw new Error('Başlangıç tarihi bitiş tarihinden sonra olamaz.')
  }
  const db = await openDatabase()
  return db.getAllFromIndex(
    'records',
    'by-date',
    IDBKeyRange.bound(startDate, endDate),
  )
}

export async function getAllStudyRecords(): Promise<StudyRecord[]> {
  const db = await openDatabase()
  return db.getAll('records')
}

export async function saveStudyRecord(
  draft: StudyRecordDraft,
  existingRecord?: StudyRecord,
): Promise<StudyRecord> {
  const db = await openDatabase()
  const subject = await db.get('subjects', draft.subjectId)
  if (!subject) throw new Error('Seçilen ders bulunamadı.')

  if (
    draft.examType &&
    subject.examType &&
    subject.examType !== draft.examType
  ) {
    throw new Error('Seçilen ders, eski sınav türüyle eşleşmiyor.')
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
    throw new Error('Geçerli bir çalışma tarihi girilmelidir.')
  }
  const parsedDate = dateFromKey(draft.date)
  if (
    parsedDate.getFullYear() !== Number(draft.date.slice(0, 4)) ||
    parsedDate.getMonth() + 1 !== Number(draft.date.slice(5, 7)) ||
    parsedDate.getDate() !== Number(draft.date.slice(8, 10))
  ) {
    throw new Error('Geçerli bir çalışma tarihi girilmelidir.')
  }
  if (!Number.isInteger(draft.questionCount) || draft.questionCount < 0) {
    throw new Error('Soru sayısı negatif olmayan bir tam sayı olmalıdır.')
  }

  const counts = [draft.correctCount, draft.incorrectCount, draft.blankCount]
  for (const count of counts) {
    if (count !== undefined && (!Number.isInteger(count) || count < 0)) {
      throw new Error('Doğru, yanlış ve boş sayıları negatif olamaz.')
    }
  }

  const enteredCounts = counts.filter(
    (count): count is number => count !== undefined,
  )
  if (
    enteredCounts.length > 0 &&
    enteredCounts.reduce((total, count) => total + count, 0) >
      draft.questionCount
  ) {
    throw new Error(
      'Doğru, yanlış ve boş sayılarının toplamı çözülen soru sayısını aşamaz.',
    )
  }

  const now = new Date().toISOString()
  const examType = legacyExamTypeForCategory(subject.categoryId)
  const record: StudyRecord = {
    ...draft,
    examType,
    id: existingRecord?.id ?? createId(),
    createdAt: existingRecord?.createdAt ?? now,
    updatedAt: now,
  }
  await db.put('records', record)
  emitLocalDataChange()
  return record
}

export async function deleteStudyRecord(id: string): Promise<void> {
  const db = await openDatabase()
  await db.delete('records', id)
  emitLocalDataChange()
}
