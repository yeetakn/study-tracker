import { invoke, isTauri } from '@tauri-apps/api/core'

export type StudyTrackerFolder = 'Yedekler' | 'Raporlar'

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

/**
 * Saves files into the OS-resolved Documents directory on desktop:
 * <localized Documents>/Study Tracker/<folder>. In a browser, the normal
 * browser download flow is used because browsers cannot write arbitrary paths.
 */
export async function saveStudyTrackerFile(
  blob: Blob,
  fileName: string,
  folder: StudyTrackerFolder,
): Promise<string | null> {
  if (!isTauri()) {
    triggerBrowserDownload(blob, fileName)
    return null
  }

  const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()))
  return invoke<string>('save_user_file', { folder, fileName, bytes })
}
