import { describe, expect, it } from 'vitest'
import { daysUntil, formatExamDate, isValidDateKey } from '../yksCountdown'

describe('isValidDateKey', () => {
  it('accepts real calendar dates', () => {
    expect(isValidDateKey('2027-06-19')).toBe(true)
  })

  it('rejects malformed and impossible dates', () => {
    expect(isValidDateKey('2027-6-19')).toBe(false)
    expect(isValidDateKey('2027-02-30')).toBe(false)
    expect(isValidDateKey('')).toBe(false)
  })
})

describe('daysUntil', () => {
  it('counts whole days between today and the target', () => {
    expect(daysUntil('2027-06-19', new Date(2027, 5, 9))).toBe(10)
  })

  it('counts the target day itself as zero and never goes negative', () => {
    expect(daysUntil('2027-06-19', new Date(2027, 5, 19))).toBe(0)
    expect(daysUntil('2027-06-19', new Date(2027, 6, 1))).toBe(0)
  })

  it('ignores the time of day', () => {
    expect(daysUntil('2027-06-19', new Date(2027, 5, 18, 23, 59))).toBe(1)
  })
})

describe('formatExamDate', () => {
  it('formats a valid key and falls back for invalid input', () => {
    expect(formatExamDate('2027-06-19')).toContain('2027')
    expect(formatExamDate('nope')).toBe('—')
  })
})
