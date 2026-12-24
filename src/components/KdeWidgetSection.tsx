import { useCallback, useEffect, useRef, useState } from 'react'
import { MonitorDown, Settings2 } from 'lucide-react'
import { useI18n } from '../localization/i18n'
import {
  addKdeWidgetToDesktop,
  getKdeWidgetStatus,
  installKdeWidget,
  isKdeWidgetSupported,
  kdeWidgetErrorMessage,
  openKdeWidgetSettings,
  type KdeWidgetStatus,
} from '../services/kdeWidget'

type Phase = 'idle' | 'installing' | 'adding'

/**
 * "Widget Ekle" / "Widget Ayarları" for the native KDE Plasma plasmoid.
 *
 * Rendered only on the desktop build running KDE Plasma; on the web build and
 * on other desktop environments it renders nothing at all. The backend reports
 * the real system state, so the UI never shows a control it cannot honour.
 */
export default function KdeWidgetSection() {
  const { t } = useI18n()
  const [status, setStatus] = useState<KdeWidgetStatus | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    if (!isKdeWidgetSupported()) return
    let cancelled = false
    void (async () => {
      try {
        const next = await getKdeWidgetStatus()
        if (!cancelled) setStatus(next)
      } catch {
        // Leave `status` null: without a positive KDE answer we stay hidden.
      }
    })()
    return () => { cancelled = true }
  }, [])

  const handleAdd = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setMessage(null)
    try {
      // Always read the real system state; a widget may have been installed or
      // removed outside the app since the last check.
      let current = await getKdeWidgetStatus()
      setStatus(current)
      if (!current.available) {
        setMessage({ kind: 'error', text: current.reason ?? t('yks.widget.addFailed') })
        return
      }
      if (!current.installed) {
        setPhase('installing')
        current = await installKdeWidget()
        setStatus(current)
      }
      setPhase('adding')
      await addKdeWidgetToDesktop()
      setMessage({ kind: 'success', text: t('yks.widget.added') })
    } catch (error) {
      setMessage({ kind: 'error', text: kdeWidgetErrorMessage(error, t('yks.widget.addFailed')) })
    } finally {
      setPhase('idle')
      busy.current = false
    }
  }, [t])

  const handleSettings = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setMessage(null)
    try {
      const current = await getKdeWidgetStatus()
      setStatus(current)
      if (!current.installed) {
        setMessage({ kind: 'error', text: t('yks.widget.settingsNeedsInstall') })
        return
      }
      await openKdeWidgetSettings()
    } catch (error) {
      setMessage({ kind: 'error', text: kdeWidgetErrorMessage(error, t('yks.widget.settingsFailed')) })
    } finally {
      busy.current = false
    }
  }, [t])

  if (!isKdeWidgetSupported() || !status?.available) return null

  const addLabel = phase === 'installing'
    ? t('yks.widget.installing')
    : phase === 'adding'
      ? t('yks.widget.adding')
      : t('yks.widget.add')

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
            <MonitorDown size={17} />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400">{t('yks.widget.eyebrow')}</p>
            <h3 className="mt-1 text-sm font-semibold text-slate-900">{t('yks.widget.title')}</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">{t('yks.widget.description')}</p>
          </div>
        </div>
        <div className="flex w-full flex-col items-stretch gap-1.5 sm:w-auto sm:items-end">
          <button
            type="button"
            onClick={() => void handleAdd()}
            disabled={phase !== 'idle'}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#244b38] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <MonitorDown size={15} />{addLabel}
          </button>
          <button
            type="button"
            onClick={() => void handleSettings()}
            disabled={phase !== 'idle'}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[#426b52] transition hover:bg-[#edf4ee] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Settings2 size={13} />{t('yks.widget.settings')}
          </button>
        </div>
      </div>
      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mt-3 rounded-xl px-3 py-2 text-xs ${message.kind === 'error' ? 'bg-red-50 text-red-700' : 'bg-[#eef5ef] text-[#315b3d]'}`}
        >
          {message.text}
        </p>
      )}
    </section>
  )
}
