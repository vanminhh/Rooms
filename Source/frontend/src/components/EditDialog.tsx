import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { RoomsButton } from './Button'

// Mount only while editing. A modal dialog keeps keyboard focus and pointer input off the page behind it.
export function EditDialog({ title, onClose, closeLabel = 'Đóng biểu mẫu', children }: { title: string; onClose(): void; closeLabel?: string; children: ReactNode }) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function dismiss() {
    if (ref.current?.querySelector('form')?.getAttribute('aria-busy') !== 'true') onClose()
  }

  return <dialog ref={ref} className="rooms-dialog rooms-edit-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); dismiss() }}>
    <header className="rooms-edit-dialog-head">
      <h2 id={titleId} className="rooms-dialog-title">{title}</h2>
      <RoomsButton variant="outline" aria-label={closeLabel} onClick={dismiss}><span aria-hidden="true">×</span></RoomsButton>
    </header>
    <div className="rooms-edit-dialog-body">{children}</div>
  </dialog>
}
