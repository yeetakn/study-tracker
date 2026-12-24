/**
 * Parity guard between the KDE Plasma widget's QML JavaScript
 * (`plasma-widget/package/contents/ui/YksData.js`) and the application's own
 * date logic in `src/services/yksCountdown.ts`.
 *
 * The widget runs on QML's V4 engine, which cannot import the TypeScript
 * modules, so the date math is mirrored by hand. This test evaluates the QML
 * file and asserts the two implementations agree, so the mirror cannot silently
 * drift.
 */
import { describe, expect, it } from 'vitest'
import widgetSource from '../../../plasma-widget/package/contents/ui/YksData.js?raw'
import { daysUntil, formatExamDate, isValidDateKey } from '../yksCountdown'

// QML's `.pragma library` directive is not valid plain JavaScript, so strip it
// before evaluating the file in the test runtime.
const source = widgetSource.replace(/^\.pragma library\s*$/m, '')

const widget = new Function(
  `${source}\nreturn { isValidDateKey, daysUntil, addDays, formatExamDate, accentColor }`,
)() as {
  isValidDateKey: (value: unknown) => boolean
  daysUntil: (target: string, now?: Date) => number
  addDays: (key: string, amount: number) => string
  formatExamDate: (key: string) => string
  accentColor: (name: string) => string
}

describe('YksData.js parity with yksCountdown.ts', () => {
  it('agrees on isValidDateKey', () => {
    const samples = [
      '2027-06-19',
      '2026-12-31',
      '2026-02-29',
      '2024-02-29',
      '2027-13-01',
      '2027-00-10',
      '2027-06-31',
      'not-a-date',
      '',
    ]
    for (const value of samples) {
      expect(widget.isValidDateKey(value), value).toBe(isValidDateKey(value))
    }
  })

  it('agrees on daysUntil across year boundaries and leap years', () => {
    const from = new Date(2026, 11, 12, 15, 30)
    const targets = [
      '2026-12-12',
      '2026-12-13',
      '2027-01-01',
      '2027-06-19',
      '2028-02-29',
      '2026-12-11',
    ]
    for (const target of targets) {
      expect(widget.daysUntil(target, from), target).toBe(daysUntil(target, from))
    }
  })

  it('clamps past dates to zero like the application', () => {
    const from = new Date(2027, 5, 20)
    expect(widget.daysUntil('2027-06-19', from)).toBe(0)
    expect(daysUntil('2027-06-19', from)).toBe(0)
  })

  it('agrees on formatExamDate for Turkish dates', () => {
    for (const target of ['2027-06-19', '2026-01-05', '2028-02-29']) {
      expect(widget.formatExamDate(target), target).toBe(formatExamDate(target))
    }
  })

  it('derives AYT/YDT as the day after TYT', () => {
    expect(widget.addDays('2027-06-19', 1)).toBe('2027-06-20')
    expect(widget.addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(widget.addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('returns the default accent for unknown names', () => {
    expect(widget.accentColor('green')).toBe('#356a46')
    expect(widget.accentColor('unknown')).toBe('#356a46')
  })
})
