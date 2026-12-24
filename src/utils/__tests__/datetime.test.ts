import { describe, expect, it } from 'vitest'
import {
  capitalizeFirst,
  dateFromKey,
  formatDateKeyDisplay,
  formatDateTimeDisplay,
  formatLongDateDisplay,
  parseDisplayDate,
  dateKey,
  dateLocale,
  numberLocale,
} from '../datetime'

describe('dateKey', () => {
  it('formats a Date as a local YYYY-MM-DD key', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(dateKey(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31')
  })
})

describe('dateFromKey', () => {
  it('parses a key into a local noon Date', () => {
    const date = dateFromKey('2026-01-05')
    expect(date.getFullYear()).toBe(2026)
    expect(date.getMonth()).toBe(0)
    expect(date.getDate()).toBe(5)
    expect(date.getHours()).toBe(12)
  })

  it('round-trips with dateKey', () => {
    expect(dateKey(dateFromKey('2027-09-19'))).toBe('2027-09-19')
  })
})

describe('numberLocale', () => {
  it('maps the language to a BCP-47 locale', () => {
    expect(numberLocale('tr')).toBe('tr-TR')
    expect(numberLocale('en')).toBe('en-US')
  })
})

describe('dateLocale', () => {
  it('returns a distinct date-fns locale per language', () => {
    expect(dateLocale('tr')).toBeTruthy()
    expect(dateLocale('en')).toBeTruthy()
    expect(dateLocale('tr')).not.toBe(dateLocale('en'))
  })
})

describe('capitalizeFirst', () => {
  it('uppercases the first character in the language locale', () => {
    expect(capitalizeFirst('salı', 'tr')).toBe('Salı')
    expect(capitalizeFirst('monday', 'en')).toBe('Monday')
  })
})

describe('Turkish display formatting', () => {
  it('formats date keys as DD.MM.YYYY without timezone shifts', () => {
    expect(formatDateKeyDisplay('2027-06-19')).toBe('19.06.2027')
    expect(formatDateKeyDisplay('2028-02-29')).toBe('29.02.2028')
  })

  it('formats timestamps in Europe/Istanbul 24h time', () => {
    expect(formatDateTimeDisplay('2026-12-31T21:05:00.000Z')).toBe('01.01.2027 00:05')
  })

  it('formats long Turkish dates with day names', () => {
    expect(formatLongDateDisplay(new Date(2027, 5, 19, 12))).toContain('19.06.2027')
    expect(formatLongDateDisplay(new Date(2027, 5, 19, 12))).toContain('Cumartesi')
  })
})

describe('parseDisplayDate', () => {
  it('parses Turkish DD.MM.YYYY entries without day shifts', () => {
    expect(parseDisplayDate('19.06.2027')).toBe('2027-06-19')
    expect(parseDisplayDate('29.02.2028')).toBe('2028-02-29')
    expect(parseDisplayDate('01.01.2027')).toBe('2027-01-01')
  })

  it('rejects invalid or impossible dates', () => {
    expect(parseDisplayDate('29.02.2027')).toBeNull()
    expect(parseDisplayDate('19/06/2027')).toBeNull()
    expect(parseDisplayDate('')).toBeNull()
  })
})
