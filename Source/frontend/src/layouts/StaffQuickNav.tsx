import { useStaffText } from '../shared/i18n/staff'
import { useEffect, useId, useRef, useState } from 'react'
import type { RoomsNavItem } from '../components'

const paths = {
  personAdd: 'M15 20v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M13 7a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0 M19 7v6m-3-3h6',
  add: 'M12 5v14 M5 12h14',
  edit: 'M4 16l-1 5 5-1 12-12-4-4z M14 6l4 4',
  back: 'M20 12H4m7-7-7 7 7 7',
  photo: 'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h.01',
  download: 'M12 3v11m-4-4 4 4 4-4 M4 15v5h16v-5',
  check: 'M4 12l5 5L20 6',
  clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0 M12 7v5l3 2',
  send: 'M3 11l18-8-7 18-3-8-8-2z M11 13l10-10',
  electric: 'M13 2L4 14h7l-1 8 10-13h-8z',
  water: 'M12 3s-7 8-7 12a7 7 0 0 0 14 0c0-4-7-12-7-12z M8 15a4 4 0 0 0 3 4',
  calendar: 'M4 6h16v15H4z M4 10h16 M8 3v5m8-5v5 M8 14h2m4 0h2m-8 3h2',
  clipboard: 'M9 5H5v16h14V5h-4 M9 3h6v4H9z M8 11h8m-8 4h8',
  tag: 'M3 4h8l10 10-7 7L3 10z M7 8h.01',
  phone: 'M6 3h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a3 3 0 0 1-3 3A17 17 0 0 1 3 6a3 3 0 0 1 3-3z',
  chat: 'M4 5h16v11H10l-4 4v-4H4z M8 9h8m-8 3h5',
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  building: 'M4 21V7l8-4v18 M12 9h7v12 M2 21h20 M7 9v1m0 3v1m0 3v1m9-5h1m-1 3h1',
  people: 'M15 20v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M13 7a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0 M16 4a3.5 3.5 0 0 1 0 6.7 M17 14a4 4 0 0 1 3 4v2',
  wallet: 'M3 7a2 2 0 0 1 2-2l12-2v4 M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M21 11h-5v5h5',
  settings: 'M3 7h5m4 0h9M3 17h11m4 0h3 M12 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0 M18 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  search: 'M16 10a6 6 0 1 1-12 0a6 6 0 1 1 12 0 M15 15l6 6',
}

export function StaffIcon({ name }: { name: keyof typeof paths }) {
  return <svg className="workspace-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').trim()

export function StaffQuickNav({ links }: { links: RoomsNavItem[] }) {
  const tr = useStaffText()
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  function openSearch() {
    if (!dialog.current || dialog.current.open) return
    setQuery('')
    dialog.current.showModal()
    setOpen(true)
  }
  useEffect(() => { if (open) input.current?.focus() }, [open])
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey && !event.shiftKey) {
        if (document.querySelector('dialog[open], [aria-modal="true"]')) return
        event.preventDefault()
        openSearch()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  const searchTerm = fold(query)
  const results = links.flatMap(item => 'links' in item
    ? item.links.map(link => ({ ...link, group: item.label }))
    : [{ ...item, group: '' }]).filter(link => fold(link.label + ' ' + link.group).includes(searchTerm))
  return <>
    <button className="workspace-search" type="button" aria-label={tr("Tìm chức năng")} aria-haspopup="dialog" onClick={openSearch}>
      <StaffIcon name="search" /><span>{tr("Tìm chức năng trong Rooms…")}</span><kbd>Ctrl K</kbd>
    </button>
    <dialog className="workspace-search-dialog" ref={dialog} aria-labelledby={titleId} onClose={() => setOpen(false)}>
      {open && <>
        <div className="workspace-search-head"><h2 id={titleId}>{tr("Tìm chức năng")}</h2>
          <button type="button" aria-label={tr("Đóng tìm kiếm")} onClick={() => dialog.current?.close()}>×</button>
        </div>
        <input ref={input} className="rooms-field-input" type="search" aria-label={tr("Tên chức năng")}
          placeholder={tr("Tên trang hoặc nhóm chức năng")} value={query} onChange={event => setQuery(event.target.value)} />
        <div className="workspace-results">
          {results.map(link => <a key={link.href} href={link.href} onClick={() => dialog.current?.close()}>
            <strong>{link.label}</strong><small>{link.group}</small>
          </a>)}
          {!results.length && <p role="status">{tr("Không tìm thấy chức năng phù hợp.")}</p>}
        </div>
      </>}
    </dialog>
  </>
}
