import { describe, expect, it } from 'vitest'
import { normalizeName, normalizeText } from '../normalize'

describe('normalizeText', () => {
  it('trims and lowercases with the Turkish locale', () => {
    expect(normalizeText('  Ahmet  ')).toBe('ahmet')
    expect(normalizeText('I')).toBe('ı')
    expect(normalizeText('İ')).toBe('i')
  })

  it('does not collapse internal whitespace', () => {
    expect(normalizeText('a   b')).toBe('a   b')
  })
})

describe('normalizeName', () => {
  it('trims, lowercases and collapses internal whitespace', () => {
    expect(normalizeName('  A   B  ')).toBe('a b')
    expect(normalizeName('Matematik')).toBe('matematik')
  })

  it('applies NFKC composition', () => {
    // "ﬁ" (U+FB01) composes to "fi" under NFKC.
    expect(normalizeName('ﬁzik')).toBe('fizik')
  })
})
