import type { StudyRecord } from '../types/study'

export interface RecordMetrics {
  recordCount: number
  totalQuestions: number
  correct: number
  incorrect: number
  blank: number
  studyDays: number
}

/**
 * Aggregates study records into the metrics used by the overview and reports:
 * question totals, the optional correct/incorrect/blank breakdown, and the
 * number of distinct study days.
 */
export function summarizeRecords(records: StudyRecord[]): RecordMetrics {
  let totalQuestions = 0
  let correct = 0
  let incorrect = 0
  let blank = 0
  const days = new Set<string>()

  for (const record of records) {
    totalQuestions += record.questionCount
    correct += record.correctCount ?? 0
    incorrect += record.incorrectCount ?? 0
    blank += record.blankCount ?? 0
    days.add(record.date)
  }

  return {
    recordCount: records.length,
    totalQuestions,
    correct,
    incorrect,
    blank,
    studyDays: days.size,
  }
}
