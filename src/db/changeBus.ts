export const LOCAL_DATA_CHANGED_EVENT = 'calisma-local-data-changed'
export const REMOTE_DATA_APPLIED_EVENT = 'calisma-remote-data-applied'

function hasWindow() {
  return typeof window !== 'undefined' && typeof window.dispatchEvent === 'function'
}

/** Notifies listeners (auto-sync) after a local repository mutation. */
export function emitLocalDataChange(): void {
  if (hasWindow()) window.dispatchEvent(new CustomEvent(LOCAL_DATA_CHANGED_EVENT))
}

/** Notifies open views after a sync merge has updated the local database. */
export function emitRemoteDataApplied(keys?: string[]): void {
  if (!hasWindow()) return
  window.dispatchEvent(new CustomEvent(REMOTE_DATA_APPLIED_EVENT, { detail: { keys: keys ?? [] } }))
}
