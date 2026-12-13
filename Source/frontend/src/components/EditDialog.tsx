import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { RoomsButton } from './Button'

// Mount only while editing. A modal dialog keeps keyboard focus and pointer input off the page behind it.
export function EditDialog({ title, eyebrow, headerDetails, placement, className, onClose, animateOpen = false, animateDismiss = false, closeLabel = 'Đóng biểu mẫu', children }: { title: string; eyebrow?: string; headerDetails?: ReactNode; placement?: 'side'; className?: string; onClose(): void; animateOpen?: boolean; animateDismiss?: boolean; closeLabel?: string; children: ReactNode }) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)

  const closeTimer = useRef<number | undefined>(undefined)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => {
      if (closeTimer.current !== undefined) window.clearTimeout(closeTimer.current)
      dialog.close()
    }
  }, [])

  function dismiss(pointer = false) {
    const dialog = ref.current
    if (!dialog || dialog.querySelector('form')?.getAttribute('aria-busy') === 'true') return
    if (pointer && animateDismiss && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (closeTimer.current !== undefined) return
      dialog.dataset.closing = 'true'
      closeTimer.current = window.setTimeout(onClose, 120)
    } else {
      onClose()
    }
  }

  return <dialog ref={ref} className={className ? `rooms-dialog rooms-edit-dialog ${className}` : 'rooms-dialog rooms-edit-dialog'} aria-labelledby={titleId} data-placement={placement} data-animate-open={animateOpen || undefined}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); dismiss() }}>
    <header className="rooms-edit-dialog-head">
      <div>{eyebrow && <p className="rooms-eyebrow">{eyebrow}</p>}
        <h2 id={titleId} className="rooms-dialog-title">{title}</h2>
        {headerDetails}
      </div>
      <RoomsButton variant="outline" aria-label={closeLabel} onClick={event => dismiss(event.detail > 0)}><span aria-hidden="true">×</span></RoomsButton>
    </header>
    <div className="rooms-edit-dialog-body">{children}</div>
  </dialog>
}
