import { numberLocale, type LocaleLanguage } from './datetime'

/** Formats a YKS-style net score with two decimals in the language locale. */
export function formatNet(value: number, language: LocaleLanguage): string {
  return new Intl.NumberFormat(numberLocale(language), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}
