import { exportSyncData, replaceSyncedData } from '../../db/sync'
import { emitRemoteDataApplied } from '../../db/changeBus'
import { getSettings, saveSetting } from '../../db/database'
import type { SyncedDataSnapshot } from '../../db/sync'
import {
  DRIVE_SYNC_FILE_NAME,
  GOOGLE_BASELINE_KEY,
  isProtectedSettingKey,
} from './constants'
import { getOrCreateDeviceId } from './config'
import { googleFetch, readGoogleError } from './oauth'
import {
  canonicalJson,
  emptyBaseline,
  mergeDriveSync,
  parseBaseline,
  validateDriveSyncDocument,
  type DriveSyncDocument,
} from './syncMerge'

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files'
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files'

interface DriveFileInfo {
  id: string
  name?: string
  modifiedTime?: string
}

async function listDriveSyncFiles(): Promise<DriveFileInfo[]> {
  const query = encodeURIComponent(`name='${DRIVE_SYNC_FILE_NAME}' and trashed=false`)
  const url = `${DRIVE_API}?spaces=appDataFolder&fields=${encodeURIComponent('files(id,name,modifiedTime)')}&orderBy=${encodeURIComponent('modifiedTime desc')}&q=${query}`
  const response = await googleFetch(url)
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Drive dosyası aranamadı'))
  }
  const data = await response.json() as { files?: DriveFileInfo[] }
  return [...(data.files ?? [])].sort((left, right) =>
    (right.modifiedTime ?? '').localeCompare(left.modifiedTime ?? ''),
  )
}

async function downloadDriveSyncFile(fileId: string): Promise<unknown | null> {
  const response = await googleFetch(`${DRIVE_API}/${encodeURIComponent(fileId)}?alt=media`)
  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Drive yedeği indirilemedi'))
  }
  const text = await response.text()
  if (!text.trim()) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error('Google Drive senkronizasyon dosyası bozuk JSON içeriyor.')
  }
}

async function uploadDriveSyncDocument(
  document: DriveSyncDocument,
  existingFileId?: string,
): Promise<string> {
  const payload = JSON.stringify(document)
  if (existingFileId) {
    const response = await googleFetch(
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=media&fields=id`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: payload,
      },
    )
    if (!response.ok) {
      throw new Error(await readGoogleError(response, 'Google Drive senkronizasyon dosyası güncellenemedi'))
    }
    const data = await response.json() as { id?: string }
    if (!data.id) throw new Error('Google Drive dosya kimliği alınamadı.')
    return data.id
  }

  const boundary = `calisma_defteri_${Date.now().toString(36)}`
  const metadata = JSON.stringify({
    name: DRIVE_SYNC_FILE_NAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  })
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    payload,
    `--${boundary}--`,
    '',
  ].join('\r\n')
  const response = await googleFetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  )
  if (!response.ok) {
    throw new Error(await readGoogleError(response, 'Google Drive senkronizasyon dosyası oluşturulamadı'))
  }
  const data = await response.json() as { id?: string }
  if (!data.id) throw new Error('Google Drive dosya kimliği alınamadı.')
  return data.id
}

function filterSyncedSettings(snapshot: SyncedDataSnapshot): SyncedDataSnapshot {
  return {
    ...snapshot,
    settings: snapshot.settings.filter((setting) => !isProtectedSettingKey(setting.key)),
  }
}

export interface DriveSyncResult {
  appliedLocal: boolean
  conflictsAdded: number
  conflictCount: number
}

export async function runDriveSync(): Promise<DriveSyncResult> {
  const deviceId = await getOrCreateDeviceId()
  const remoteFiles = await listDriveSyncFiles()
  let remoteDocument: DriveSyncDocument | null = null
  let remoteFileId: string | undefined
  let firstRemoteError: unknown
  for (const file of remoteFiles) {
    try {
      const rawRemote = await downloadDriveSyncFile(file.id)
      if (rawRemote === null) continue
      remoteDocument = validateDriveSyncDocument(rawRemote)
      remoteFileId = file.id
      break
    } catch (error) {
      if (firstRemoteError === undefined) firstRemoteError = error
    }
  }
  if (!remoteFileId && firstRemoteError !== undefined) throw firstRemoteError

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const [rawSettings, rawLocal] = await Promise.all([getSettings(), exportSyncData()])
    const local = filterSyncedSettings(rawLocal)
    const baselineSetting = rawSettings.find((setting) => setting.key === GOOGLE_BASELINE_KEY)?.value
    let baseline = null
    if (typeof baselineSetting === 'string') {
      try {
        baseline = parseBaseline(JSON.parse(baselineSetting))
      } catch {
        baseline = emptyBaseline()
      }
    }

    const now = new Date().toISOString()
    const result = mergeDriveSync(local, remoteDocument, baseline, now, deviceId)

    // Abort and re-merge if the user edited local data while the remote file
    // was downloading. This prevents overwriting newer local changes.
    const freshLocal = filterSyncedSettings(await exportSyncData())
    if (signaturesDiffer(local, freshLocal)) continue

    const freshSettings = await getSettings()
    const protectedSettings = freshSettings.filter((setting) => isProtectedSettingKey(setting.key))
    const target: SyncedDataSnapshot = {
      ...result.merged,
      settings: [...result.merged.settings, ...protectedSettings],
    }
    const appliedLocal = signaturesDiffer(rawLocal, target)
    if (appliedLocal) await replaceSyncedData(target)

    const remoteUnchanged = remoteDocument !== null &&
      documentContent(result.document) === documentContent(remoteDocument)
    if (!remoteUnchanged) {
      await uploadDriveSyncDocument(result.document, remoteFileId)
    }
    const nextBaseline = JSON.stringify(result.baseline)
    if (baselineSetting !== nextBaseline) {
      await saveSetting(GOOGLE_BASELINE_KEY, nextBaseline)
    }
    if (appliedLocal) emitRemoteDataApplied()

    return {
      appliedLocal,
      conflictsAdded: result.conflictsAdded,
      conflictCount: result.document.conflicts?.length ?? 0,
    }
  }
  throw new Error('Yerel veriler senkronizasyon sırasında değişti. Senkronizasyon tekrar denenecek.')
}

function documentContent(document: DriveSyncDocument): string {
  return canonicalJson({ entities: document.entities, conflicts: document.conflicts ?? [] })
}

function signaturesDiffer(a: SyncedDataSnapshot, b: SyncedDataSnapshot): boolean {
  // Avoid replacing local data when the merge produced the same content.
  return JSON.stringify(sortSnapshot(a)) !== JSON.stringify(sortSnapshot(b))
}

function sortSnapshot(snapshot: SyncedDataSnapshot) {
  const byKey = <T>(items: T[], key: (item: T) => string) =>
    [...items].sort((left, right) => key(left).localeCompare(key(right)))
  return {
    categories: byKey(snapshot.categories, (item) => item.id),
    subjects: byKey(snapshot.subjects, (item) => item.id),
    records: byKey(snapshot.records, (item) => item.id),
    resources: byKey(snapshot.resources, (item) => item.id),
    courseResources: byKey(snapshot.courseResources, (item) => item.id),
    settings: byKey(snapshot.settings, (item) => item.key),
  }
}
