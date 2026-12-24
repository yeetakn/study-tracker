import { format } from 'date-fns'
import { enUS, tr } from 'date-fns/locale'

export type LocaleLanguage = 'tr' | 'en'

/** Display timezone for user-facing Turkish date/time formatting. */
export const DISPLAY_TIME_ZONE = 'Europe/Istanbul'

/** date-fns locale for the selected interface language. */
export function dateLocale(language: LocaleLanguage) {
  return language === 'tr' ? tr : enUS
}

/** BCP-47 locale string for `Intl`/`toLocaleString` number formatting. */
export function numberLocale(language: LocaleLanguage): string {
  return language === 'tr' ? 'tr-TR' : 'en-US'
}

/** Formats a Date as a local-time `YYYY-MM-DD` key. */
export function dateKey(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

/**
 * Parses a `YYYY-MM-DD` key into a local noon Date, so daylight-saving and UTC
 * boundaries never shift the calendar day.
 */
export function dateFromKey(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

/** Formats a local calendar Date as `DD.MM.YYYY` (Turkish display standard). */
export function formatDateDisplay(
  date: Date,
  language: LocaleLanguage = 'tr',
): string {
  if (language !== 'tr') {
    return new Intl.DateTimeFormat('en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date)
  }
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${date.getFullYear()}`
}

/** Formats a `YYYY-MM-DD` storage key as `DD.MM.YYYY` without timezone shifts. */
export function formatDateKeyDisplay(
  value: string,
  language: LocaleLanguage = 'tr',
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  if (language !== 'tr') {
    return new Intl.DateTimeFormat('en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(dateFromKey(value))
  }
  return `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}`
}

/** Parses a `DD.MM.YYYY` user entry into a valid `YYYY-MM-DD` key. */
export function parseDisplayDate(value: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim())
  if (!match) return null
  const key = `${match[3]}-${match[2]}-${match[1]}`
  const date = dateFromKey(key)
  if (
    date.getFullYear() !== Number(match[3]) ||
    date.getMonth() + 1 !== Number(match[2]) ||
    date.getDate() !== Number(match[1])
  ) return null
  return key
}

/** Formats a timestamp for UI in `DD.MM.YYYY HH:mm` (24h, Europe/Istanbul). */
export function formatDateTimeDisplay(
  value: string | Date,
  language: LocaleLanguage = 'tr',
): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : ''
  return new Intl.DateTimeFormat(numberLocale(language), {
    timeZone: DISPLAY_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)
}

/** Long Turkish date label for headers, e.g. `19.06.2027 Cumartesi`. */
export function formatLongDateDisplay(
  date: Date,
  language: LocaleLanguage = 'tr',
): string {
  const weekday = new Intl.DateTimeFormat(numberLocale(language), {
    weekday: 'long',
  }).format(date)
  return capitalizeFirst(
    `${formatDateDisplay(date, language)} ${weekday}`,
    language,
  )
}

/** Uppercases the first character using the language-aware locale. */
export function capitalizeFirst(
  value: string,
  language: LocaleLanguage,
): string {
  return (
    value.charAt(0).toLocaleUpperCase(numberLocale(language)) + value.slice(1)
  )
}
