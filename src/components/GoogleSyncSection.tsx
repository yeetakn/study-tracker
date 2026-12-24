import { useState } from 'react'
import type { SubmitEvent } from 'react'
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Loader2,
  RefreshCw,
  Unlink,
  WifiOff,
} from 'lucide-react'
import { useConfirm } from './ConfirmDialog'
import { useI18n } from '../localization/i18n'
import { useGoogleSync } from '../app/GoogleSyncProvider'
import { isSqliteRuntime } from '../db/sqliteAdapter'
import { isDesktopOAuthRuntime } from '../services/google/oauth'
import type { GoogleSyncStatus } from '../types/google'

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'
const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50'

import { formatDateTimeDisplay } from '../utils/datetime'

function formatDateTime(value?: string): string {
  if (!value) return ''
  return formatDateTimeDisplay(value, 'tr')
}

function statusLabel(status: GoogleSyncStatus, t: ReturnType<typeof useI18n>['t']): string {
  switch (status.state) {
    case 'syncing': return t('google.statusSyncing')
    case 'error': return t('google.statusError')
    case 'offline': return t('google.statusOffline')
    case 'disconnected': return t('google.statusDisconnected')
    default: return t('google.statusIdle')
  }
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  disabled: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-[#fafbf9] px-4 py-3">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 accent-[var(--accent-color)]"
      />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-slate-800">{label}</span>
        <span className="mt-0.5 block text-[11px] leading-5 text-slate-500">{description}</span>
      </span>
    </label>
  )
}

export default function GoogleSyncSection() {
  const { t } = useI18n()
  const confirm = useConfirm()
  const {
    token,
    config,
    status,
    clientId,
    clientSecret,
    initialized,
    syncing,
    connect,
    disconnect,
    updateConfig,
    syncNow,
  } = useGoogleSync()
  const [clientIdDraft, setClientIdDraft] = useState<string | null>(null)
  const [clientSecretDraft, setClientSecretDraft] = useState<string | null>(null)
  const clientIdInput = clientIdDraft ?? clientId
  const clientSecretInput = clientSecretDraft ?? clientSecret
  const needsClientSecret = isDesktopOAuthRuntime()
  const [busy, setBusy] = useState<'connect' | 'disconnect' | 'config' | 'sync' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function handleConnect(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const missingSecret = needsClientSecret && !clientSecretInput.trim()
    if (!clientIdInput.trim() || missingSecret || busy) return
    setBusy('connect')
    setError('')
    setNotice('')
    try {
      await connect(clientIdInput, needsClientSecret ? clientSecretInput : '')
      setNotice(t('google.connectedNotice'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('google.serverError'))
    } finally {
      setBusy(null)
    }
  }

  async function handleDisconnect() {
    const confirmed = await confirm({
      title: t('google.disconnectConfirmTitle'),
      description: t('google.disconnectConfirmDescription'),
      confirmLabel: t('google.disconnect'),
      cancelLabel: t('confirm.cancel'),
      danger: true,
    })
    if (!confirmed) return
    setBusy('disconnect')
    setError('')
    setNotice('')
    try {
      await disconnect()
      setNotice(t('google.disconnectedNotice'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('google.serverError'))
    } finally {
      setBusy(null)
    }
  }

  async function handleToggle(patch: { driveEnabled?: boolean; calendarEnabled?: boolean; autoEnabled?: boolean }) {
    setBusy('config')
    setError('')
    setNotice('')
    try {
      await updateConfig(patch)
      setNotice(t('google.configSaved'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('google.serverError'))
    } finally {
      setBusy(null)
    }
  }

  async function handleSyncNow() {
    setBusy('sync')
    setError('')
    setNotice('')
    try {
      const result = await syncNow()
      if (result.state === 'offline') setNotice(t('google.syncOffline'))
      else if (result.state === 'error') setError(result.error || t('google.syncError'))
      else if (result.state === 'disconnected') setError(t('google.notConnected'))
      else setNotice(t('google.syncSuccess'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('google.syncError'))
    } finally {
      setBusy(null)
    }
  }

  const webRedirectUri = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname}`
    : ''
  const syncDisabled = syncing || !config.driveEnabled && !config.calendarEnabled
  const isConnected = Boolean(token)

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
          <Cloud size={19} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t('google.title')}</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">{t('google.description')}</p>
        </div>
      </div>

      {(error || notice) && (
        <div className="mt-4 space-y-2">
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>}
          {notice && <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-xs text-[#315b3d]">{notice}</div>}
        </div>
      )}

      {!initialized ? (
        <p className="mt-4 text-xs text-slate-500">{t('google.connecting')}</p>
      ) : !isConnected ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-dashed border-slate-200 bg-[#fafbf9] px-4 py-3 text-xs text-slate-600">
            {t('google.notConnected')}
            {status.error && (
              <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                <AlertCircle size={13} className="mt-0.5 shrink-0" />
                <span className="break-words">{status.error}</span>
              </p>
            )}
          </div>
          <form onSubmit={handleConnect} className="space-y-3">
            <div>
              <label htmlFor="google-client-id" className="text-xs font-medium text-slate-700">{t('google.clientId')}</label>
              <input
                id="google-client-id"
                value={clientIdInput}
                onChange={(event) => setClientIdDraft(event.target.value)}
                placeholder={t('google.clientIdPlaceholder')}
                className={`${inputClass} mt-1.5`}
                autoComplete="off"
                spellCheck={false}
              />
              <p className="mt-1.5 text-[11px] leading-5 text-slate-500">{t('google.clientIdHint')}</p>
            </div>
            {needsClientSecret && (
              <div>
                <label htmlFor="google-client-secret" className="text-xs font-medium text-slate-700">{t('google.clientSecret')}</label>
                <input
                  id="google-client-secret"
                  type="password"
                  value={clientSecretInput}
                  onChange={(event) => setClientSecretDraft(event.target.value)}
                  placeholder={t('google.clientSecretPlaceholder')}
                  className={`${inputClass} mt-1.5`}
                  autoComplete="off"
                  spellCheck={false}
                />
                <p className="mt-1.5 text-[11px] leading-5 text-slate-500">{t('google.clientSecretHint')}</p>
              </div>
            )}
            <div className="rounded-xl bg-[#fafbf9] px-4 py-3 text-[11px] leading-5 text-slate-600">
              <p className="font-semibold text-slate-700">{isSqliteRuntime() ? t('google.desktopRedirectHint') : t('google.webRedirectHint')}</p>
              <code className="mt-1 block break-all rounded-lg bg-white px-2 py-1 text-[10px] text-slate-700 ring-1 ring-slate-200">
                {isSqliteRuntime() ? t('google.desktopRedirectValue') : webRedirectUri}
              </code>
              {isSqliteRuntime() && !needsClientSecret && (
                <p className="mt-2">{t('google.mobileClientHint')}</p>
              )}
              <p className="mt-2 font-semibold text-slate-700">{t('google.scopesTitle')}</p>
              <p>{t('google.scopesValue')}</p>
            </div>
            <button
              type="submit"
              disabled={busy !== null || !clientIdInput.trim() || (needsClientSecret && !clientSecretInput.trim())}
              className={`${buttonClass} bg-[#244b38] px-4 py-2.5 text-white hover:bg-[#193b2a]`}
            >
              {busy === 'connect' ? <Loader2 size={15} className="animate-spin" /> : <Cloud size={15} />}
              {busy === 'connect' ? t('google.connecting') : t('google.connect')}
            </button>
            {busy === 'connect' && <p className="text-[11px] text-slate-500">{t('google.closePopupHint')}</p>}
          </form>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <CheckCircle2 size={18} className="shrink-0 text-[#315b3d]" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#426b52]">{t('google.connectedAs')}</p>
                <p className="truncate text-sm font-semibold text-[#264b3a]">{token?.accountEmail}</p>
                {token?.accountName && <p className="truncate text-[11px] text-[#426b52]">{token.accountName}</p>}
              </div>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleDisconnect()}
              className={`${buttonClass} border border-[#c9dccd] bg-white px-3 py-2 text-[#315b3d] hover:bg-[#f6faf7]`}
            >
              <Unlink size={14} />{busy === 'disconnect' ? t('google.syncing') : t('google.disconnect')}
            </button>
          </div>

          <div className="grid gap-3">
            <ToggleRow
              label={t('google.driveEnabled')}
              description={t('google.driveEnabledHint')}
              checked={config.driveEnabled}
              disabled={busy !== null}
              onChange={(checked) => void handleToggle({ driveEnabled: checked })}
            />
            <ToggleRow
              label={t('google.calendarEnabled')}
              description={t('google.calendarEnabledHint')}
              checked={config.calendarEnabled}
              disabled={busy !== null}
              onChange={(checked) => void handleToggle({ calendarEnabled: checked })}
            />
            <ToggleRow
              label={t('google.autoEnabled')}
              description={t('google.autoEnabledHint')}
              checked={config.autoEnabled}
              disabled={busy !== null}
              onChange={(checked) => void handleToggle({ autoEnabled: checked })}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#fafbf9] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
                status.state === 'error'
                  ? 'bg-red-50 text-red-700'
                  : status.state === 'offline'
                    ? 'bg-amber-50 text-amber-700'
                    : status.state === 'syncing'
                      ? 'bg-[#edf4ee] text-[#315b3d]'
                      : 'bg-[#edf4ee] text-[#315b3d]'
              }`}>
                {status.state === 'error'
                  ? <AlertCircle size={12} />
                  : status.state === 'offline'
                    ? <WifiOff size={12} />
                    : status.state === 'syncing'
                      ? <Loader2 size={12} className="animate-spin" />
                      : <CheckCircle2 size={12} />}
                {statusLabel(status, t)}
              </span>
              {status.pending && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">{t('google.pending')}</span>}
            </div>
            <dl className="mt-3 grid gap-2 text-[11px] text-slate-600 sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-slate-700">{t('google.lastSync')}</dt>
                <dd>{status.lastSyncAt ? formatDateTime(status.lastSyncAt) : t('google.neverSynced')}</dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-700">{t('google.firstSyncLabel')}</dt>
                <dd>{status.firstSyncDone ? t('google.firstSyncDone') : t('google.firstSyncPending')}</dd>
              </div>
              {status.lastDriveSyncAt && (
                <div>
                  <dt className="font-semibold text-slate-700">{t('google.lastDriveSync')}</dt>
                  <dd>{formatDateTime(status.lastDriveSyncAt)}</dd>
                </div>
              )}
              {status.lastCalendarSyncAt && (
                <div>
                  <dt className="font-semibold text-slate-700">{t('google.lastCalendarSync')}</dt>
                  <dd>{formatDateTime(status.lastCalendarSyncAt)}</dd>
                </div>
              )}
              {status.conflictCount !== undefined && status.conflictCount > 0 && (
                <div>
                  <dt className="font-semibold text-slate-700">{t('google.conflicts')}</dt>
                  <dd>{status.conflictCount}</dd>
                </div>
              )}
            </dl>
            {status.error && (
              <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span className="break-words">{status.error}</span>
              </div>
            )}
            {status.state === 'syncing' && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                <CalendarDays size={12} />{t('google.syncing')}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={syncDisabled || busy !== null}
            onClick={() => void handleSyncNow()}
            className={`${buttonClass} bg-[#244b38] px-4 py-2.5 text-white hover:bg-[#193b2a]`}
          >
            {syncing || busy === 'sync' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            {syncing || busy === 'sync' ? t('google.syncing') : t('google.syncNow')}
          </button>
        </div>
      )}
    </section>
  )
}
