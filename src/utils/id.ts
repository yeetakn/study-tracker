/**
 * Browser-safe unique id used for records, subjects, resources, topics and
 * settings rows. Prefers `crypto.randomUUID` and falls back to a timestamp +
 * random suffix where it is unavailable.
 */
export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}
