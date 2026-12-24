import { describe, expect, it } from 'vitest'
import { summarizeRecords } from '../analytics'
import type { StudyRecord } from '../../types/study'

function makeRecord(partial: Partial<StudyRecord>): StudyRecord {
  return {
    id: partial.id ?? 'r1',
    date: partial.date ?? '2026-01-01',
    subjectId: partial.subjectId ?? 's1',
    topic: partial.topic ?? 'Konu',
    questionCount: partial.questionCount ?? 0,
    createdAt: partial.createdAt ?? '2026-01-01T10:00:00.000Z',
    updatedAt: partial.updatedAt ?? '2026-01-01T10:00:00.000Z',
    ...partial,
  }
}

describe('summarizeRecords', () => {
  it('handles an empty list', () => {
    expect(summarizeRecords([])).toEqual({
      recordCount: 0,
      totalQuestions: 0,
      correct: 0,
      incorrect: 0,
      blank: 0,
      studyDays: 0,
    })
  })

  it('totals questions and the optional breakdown', () => {
    const metrics = summarizeRecords([
      makeRecord({ id: 'a', date: '2026-01-01', questionCount: 20, correctCount: 12, incorrectCount: 5, blankCount: 3 }),
      makeRecord({ id: 'b', date: '2026-01-01', questionCount: 10 }),
      makeRecord({ id: 'c', date: '2026-01-02', questionCount: 5, correctCount: 5 }),
    ])
    expect(metrics.recordCount).toBe(3)
    expect(metrics.totalQuestions).toBe(35)
    expect(metrics.correct).toBe(17)
    expect(metrics.incorrect).toBe(5)
    expect(metrics.blank).toBe(3)
    expect(metrics.studyDays).toBe(2)
  })
})
