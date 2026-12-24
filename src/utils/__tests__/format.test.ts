import { describe, expect, it } from 'vitest'
import { formatNet } from '../format'

describe('formatNet', () => {
  it('uses the language decimal separator with two decimals', () => {
    expect(formatNet(12.5, 'tr')).toBe('12,50')
    expect(formatNet(12.5, 'en')).toBe('12.50')
  })

  it('rounds to two decimals', () => {
    expect(formatNet(12.345, 'en')).toBe('12.35')
  })

  it('formats zero', () => {
    expect(formatNet(0, 'en')).toBe('0.00')
    expect(formatNet(0, 'tr')).toBe('0,00')
  })
})
