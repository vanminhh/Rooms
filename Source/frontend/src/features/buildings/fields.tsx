import { useId, useState } from 'react'
import type { ComponentProps } from 'react'
import { TextField } from '../../components'
import type { TextFieldProps } from '../../components/FormFields'
import { formatMoney } from '../../shared/formatters'

export function CurrencyField({ value, onValueChange, onFocus, onBlur, ...props }: Omit<TextFieldProps, 'value' | 'onChange' | 'type'> & {
  value: string; onValueChange(value: string): void
}) {
  const [editing, setEditing] = useState(false)
  const amount = Number(value)
  const formatted = /^\d+$/.test(value) && Number.isSafeInteger(amount) ? formatMoney(amount).replace(/ đ$/, '') : value
  return <TextField {...props} inputMode="numeric" value={editing ? value : formatted}
    onFocus={event => { setEditing(true); onFocus?.(event) }}
    onBlur={event => { onBlur?.(event); setEditing(false) }}
    onChange={event => {
      const next = event.target.value
      onValueChange(/^\d+(\.\d{3})+$/.test(next) ? next.replaceAll('.', '') : next)
    }} />
}

// Select and textarea in the kit's field look (rooms-field classes); the kit has no piece for them.
// Same aria wiring as TextField: the error text is linked to the control.
export function SelectField({ label, error, children, ...rest }: ComponentProps<'select'> & { label: string; error?: string }) {
  const id = useId()
  const errorId = `${id}-error`
  return <div className="rooms-field">
    <label className="rooms-field-label" htmlFor={id}>{label}</label>
    <select {...rest} id={id} className="rooms-field-input" aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}>{children}</select>
    {error && <p className="rooms-field-error" id={errorId}>{error}</p>}
  </div>
}

export function TextAreaField({ label, error, ...rest }: ComponentProps<'textarea'> & { label: string; error?: string }) {
  const id = useId()
  const errorId = `${id}-error`
  return <div className="rooms-field">
    <label className="rooms-field-label" htmlFor={id}>{label}</label>
    <textarea {...rest} id={id} className="rooms-field-input buildings-textarea" aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} />
    {error && <p className="rooms-field-error" id={errorId}>{error}</p>}
  </div>
}
