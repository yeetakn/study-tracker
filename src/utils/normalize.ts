/**
 * NFKC-composed, trimmed, Turkish-lowercased text for name comparisons that do
 * not need internal whitespace collapsing.
 */
export function normalizeText(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase('tr-TR')
}

/**
 * Like `normalizeText`, but also collapses runs of internal whitespace into a
 * single space. Used when merging/deduplicating stored names.
 */
export function normalizeName(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr-TR')
}
