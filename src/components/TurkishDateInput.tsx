import { useState } from 'react'
import { formatDateKeyDisplay, parseDisplayDate } from '../utils/datetime'

interface TurkishDateInputProps {
  id?: string
  value: string
  onChange: (value: string) => void
  className?: string
  required?: boolean
  disabled?: boolean
  'aria-label'?: string
}

function maskDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}.${digits.slice(2)}`
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`
}

/** Date entry in Turkish `DD.MM.YYYY` display format; value stays `YYYY-MM-DD`. */
export default function TurkishDateInput({
  id,
  value,
  onChange,
  className,
  required,
  disabled,
  'aria-label': ariaLabel,
}: TurkishDateInputProps) {
  const [state, setState] = useState(() => ({
    value,
    draft: formatDateKeyDisplay(value),
  }))
  if (state.value !== value) {
    setState({ value, draft: formatDateKeyDisplay(value) })
  }

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      lang="tr-TR"
      aria-label={ariaLabel}
      placeholder="GG.AA.YYYY"
      value={state.draft}
      required={required}
      disabled={disabled}
      className={className}
      onChange={(event) => {
        const draft = maskDate(event.target.value)
        setState({ value: state.value, draft })
        const parsed = parseDisplayDate(draft)
        if (parsed) {
          setState({ value: parsed, draft })
          onChange(parsed)
        }
      }}
      onBlur={() => {
        setState((current) => ({
          ...current,
          draft: formatDateKeyDisplay(value),
        }))
      }}
    />
  )
}
