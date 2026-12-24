import { useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import { RoomsButton } from './Button'
import { Spinner } from './FormFields'

export type ConfirmDialogProps = {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel?: string
  pendingLabel?: string
  pending?: boolean
  returnFocusRef?: RefObject<HTMLElement | null>
  icon?: ReactNode // centred notice layout with a close button; the confirm button comes first
  closeLabel?: string
  onConfirm(): void
  onCancel?(): void // second button, when it does more than close
  onClose(): void
}

// Modal: Tab stays inside the dialog, Escape closes it, focus returns to the opener.
// Confirm uses aria-disabled (not disabled) so it keeps focus while pending; extra clicks are ignored.
export function ConfirmDialog({ open, title, description, confirmLabel, cancelLabel = 'Hủy', pendingLabel = 'Đang xử lý', pending = false, returnFocusRef, icon, closeLabel = 'Đóng', onConfirm, onClose, onCancel = onClose }: ConfirmDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const opener = returnFocusRef?.current ?? document.activeElement
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => { if (opener instanceof HTMLElement) opener.focus() }
  }, [open, returnFocusRef])

  if (!open) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>('button, a[href]')]
      .filter(element => !element.hasAttribute('disabled'))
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

  const cancel = <RoomsButton variant="outline" onClick={() => onCancel()}>{cancelLabel}</RoomsButton>
  const confirm = <RoomsButton aria-disabled={pending || undefined} onClick={() => { if (!pending) onConfirm() }}>
    {pending && <Spinner label={pendingLabel} />}{confirmLabel}
  </RoomsButton>

  return <div className="rooms-dialog-backdrop">
    <div ref={dialogRef} className={`rooms-dialog${icon ? ' rooms-dialog--notice' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} onKeyDown={onKeyDown}>
      {icon && <>
        <button type="button" className="rooms-dialog-close" aria-label={closeLabel} onClick={() => onClose()}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <span className="rooms-dialog-icon" aria-hidden="true">{icon}</span>
      </>}
      <h2 id={titleId} className="rooms-dialog-title">{title}</h2>
      <div id={descriptionId} className="rooms-dialog-description">{description}</div>
      <div className="rooms-dialog-actions">
        {icon ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}
      </div>
    </div>
  </div>
}
