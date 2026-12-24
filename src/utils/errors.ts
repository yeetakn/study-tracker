/**
 * Extracts a user-facing message from an unknown thrown value, falling back to
 * the provided localized string when it is not an `Error`.
 */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}
