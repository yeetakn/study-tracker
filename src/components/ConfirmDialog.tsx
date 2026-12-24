import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'

export interface ConfirmOptions {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  /** When set, the confirm button stays disabled until the user types this
   * exact text (used for destructive, irreversible actions). */
  verifyText?: string
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<ConfirmFn | null>(null)

interface PendingConfirm {
  options: ConfirmOptions
  resolve: (value: boolean) => void
}

/**
 * App-wide accessible confirmation dialog. Replaces `window.confirm`/`prompt`
 * with a focus-managed modal that also supports typed verification for
 * irreversible actions (e.g. resetting all data).
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [inputValue, setInputValue] = useState('')

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      setInputValue('')
      setPending({ options, resolve })
    })
  }, [])

  function settle(value: boolean) {
    setPending((current) => {
      current?.resolve(value)
      return null
    })
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <ConfirmDialogView
          options={pending.options}
          inputValue={inputValue}
          onInputChange={setInputValue}
          onConfirm={() => settle(true)}
          onCancel={() => settle(false)}
        />
      )}
    </ConfirmContext.Provider>
  )
}

function ConfirmDialogView({
  options,
  inputValue,
  onInputChange,
  onConfirm,
  onCancel,
}: {
  options: ConfirmOptions
  inputValue: string
  onInputChange: (value: string) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const verifyOk = !options.verifyText || inputValue === options.verifyText

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    if (options.verifyText) inputRef.current?.focus()
    else confirmRef.current?.focus()
    return () => previous?.focus?.()
  }, [options.verifyText])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (event.key !== 'Tab') return
      const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, input, [href], [tabindex]:not([tabindex="-1"])',
      )
      if (!nodes) return
      const focusable = Array.from(nodes).filter((el) => !el.hasAttribute('disabled'))
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={options.description ? 'confirm-dialog-description' : undefined}
        className="my-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
      >
        <h3 id="confirm-dialog-title" className="text-base font-semibold text-slate-900">
          {options.title}
        </h3>
        {options.description && (
          <p
            id="confirm-dialog-description"
            className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600"
          >
            {options.description}
          </p>
        )}
        {options.verifyText && (
          <input
            ref={inputRef}
            value={inputValue}
            onChange={(event) => onInputChange(event.target.value)}
            placeholder={options.verifyText}
            aria-label={options.verifyText}
            className="mt-4 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15"
          />
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            {options.cancelLabel ?? 'İptal'}
          </button>
          <button
            ref={confirmRef}
            type="button"
            disabled={!verifyOk}
            onClick={onConfirm}
            className={
              options.danger
                ? 'rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50'
                : 'rounded-xl bg-[#244b38] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-50'
            }
          >
            {options.confirmLabel ?? 'Onayla'}
          </button>
        </div>
      </div>
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfirm(): ConfirmFn {
  const value = useContext(ConfirmContext)
  if (!value) {
    throw new Error('useConfirm, ConfirmProvider içinde kullanılmalıdır.')
  }
  return value
}
