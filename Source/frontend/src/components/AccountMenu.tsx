import { useEffect, useId, useRef, useState } from 'react'
import './AccountMenu.css'

export type AccountMenuItem = { label: string; href?: string; onSelect?: () => void; disabled?: boolean }

type AccountMenuProps = {
  /** Accessible name of the button, e.g. "Tài khoản". */
  label: string
  showLabel?: boolean
  items: AccountMenuItem[]
  /** Optional visible name beside the icon (hidden by the layout on narrow screens). */
  name?: string
  detail?: string
}

/** Account button with a small menu (KIT-17): opens on click, never hover; Escape or a click outside closes it. */
export function AccountMenu({ label, showLabel = false, items, name, detail }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  return <div ref={root} className="rooms-account-menu" onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation() // the header's own Escape must not also close its compact menu
    setOpen(false)
    button.current?.focus()
  }}>
    {/* stopPropagation: headers close their compact menu on any click in their tools (LESSONS FE-P4-08a). */}
    <button ref={button} type="button" className="rooms-account-menu-toggle" aria-expanded={open} aria-controls={menuId} aria-label={showLabel ? label : undefined}
      onClick={event => { event.stopPropagation(); setOpen(value => !value) }}>
      <svg className="rooms-account-menu-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="8.5" r="3.75" />
        <path d="M4.75 19.5c.9-3.6 3.8-5.6 7.25-5.6s6.35 2 7.25 5.6" />
      </svg>
      <span className={showLabel ? 'rooms-account-menu-label' : 'rooms-visually-hidden'}>{label}</span>
      {name && <span className="rooms-account-menu-person">{name}{detail && <small>{detail}</small>}</span>}
    </button>
    <ul id={menuId} className="rooms-account-menu-list" hidden={!open}>
      {items.map(item => <li key={item.label}>
        {item.href
          ? <a href={item.href} onClick={() => { item.onSelect?.(); setOpen(false) }}>{item.label}</a>
          : <button type="button" disabled={item.disabled} onClick={() => { item.onSelect?.(); setOpen(false) }}>{item.label}</button>}
      </li>)}
    </ul>
  </div>
}
