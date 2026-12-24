/**
 * Shared YKS exam countdown helpers used by the YKS page: date validation and
 * the day/date math behind the countdown card.
 */
import { dateFromKey, formatDateKeyDisplay } from '../utils/datetime'

/** True when the value is a `YYYY-MM-DD` key for a real calendar date. */
export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = dateFromKey(value)
  return date.getFullYear() === Number(value.slice(0, 4)) &&
    date.getMonth() + 1 === Number(value.slice(5, 7)) &&
    date.getDate() === Number(value.slice(8, 10))
}

/** Whole days between today (local midnight) and the target date. */
export function daysUntil(target: string, from: Date = new Date()): number {
  if (!isValidDateKey(target)) return 0
  const [year, month, day] = target.split('-').map(Number)
  const today = new Date(from)
  const targetUtc = Date.UTC(year, month - 1, day)
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.max(0, Math.round((targetUtc - todayUtc) / 86_400_000))
}

export function formatExamDate(value: string, language: 'tr' | 'en' = 'tr'): string {
  if (!isValidDateKey(value)) return '—'
  return formatDateKeyDisplay(value, language)
}
