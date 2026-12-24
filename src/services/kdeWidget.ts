import { invoke, isTauri } from '@tauri-apps/api/core'

/**
 * KDE Plasma desktop-widget integration.
 *
 * Thin wrapper over the Rust `kde_widget_*` commands. All system detection,
 * installation and placement happen in the backend module
 * (`src-tauri/src/kde_widget.rs`); this file only shapes the calls.
 */

export interface KdeWidgetStatus {
  /** KDE Plasma is the current desktop environment. */
  available: boolean
  /** The plasmoid is present in the user's KPackage store. */
  installed: boolean
  /** The Plasma shell answers on D-Bus. */
  plasmashell: boolean
  /** `kpackagetool6` is available. */
  kpackagetool: boolean
  /** Reason when something required is missing. */
  reason: string | null
}

/**
 * The integration is a desktop-only, KDE-only feature. On the web build there
 * is no Tauri backend, so the UI must stay hidden.
 */
export function isKdeWidgetSupported(): boolean {
  return isTauri() && (typeof navigator === 'undefined' || !/Android/i.test(navigator.userAgent))
}

export function getKdeWidgetStatus(): Promise<KdeWidgetStatus> {
  return invoke<KdeWidgetStatus>('kde_widget_status')
}

/** Installs the bundled plasmoid if needed and returns the fresh status. */
export function installKdeWidget(): Promise<KdeWidgetStatus> {
  return invoke<KdeWidgetStatus>('kde_widget_install')
}

/** Adds a new widget instance to the desktop. */
export function addKdeWidgetToDesktop(): Promise<void> {
  return invoke<void>('kde_widget_add')
}

/** Opens the native KDE configuration for the first placed instance. */
export function openKdeWidgetSettings(): Promise<void> {
  return invoke<void>('kde_widget_open_settings')
}

/** Tauri rejects with the raw command error (a string), not an `Error`. */
export function kdeWidgetErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string' && error.trim() !== '') return error
  if (error instanceof Error && error.message.trim() !== '') return error.message
  return fallback
}
