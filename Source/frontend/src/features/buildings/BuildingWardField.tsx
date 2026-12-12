import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { TextField } from '../../components'
import { useStaffText } from '../../shared/i18n/staff'
import { HANOI_WARDS } from './hanoi-wards'

function fold(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()
}

export function BuildingWardField({ value, onChange, onBlur, inputRef, error, legacyWard }: {
  value: string; onChange(value: string): void; onBlur(): void; inputRef(element: HTMLInputElement | null): void
  error?: string; legacyWard?: string | null
}) {
  const tr = useStaffText()
  const listId = useId()
  const activeOption = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState(value)
  const [open, setOpen] = useState(false)
  const [filtering, setFiltering] = useState(false)
  const [active, setActive] = useState(-1)
  const options = legacyWard ? [legacyWard, ...HANOI_WARDS.map(item => item.name)] : HANOI_WARDS.map(item => item.name)
  const needle = fold(query).replace(/^(phuong|xa)\s+/u, '')
  const matches = filtering ? options.filter(option => fold(option).includes(needle)).sort((a, b) =>
    Number(!fold(a).replace(/^(phuong|xa)\s+/u, '').startsWith(needle)) - Number(!fold(b).replace(/^(phuong|xa)\s+/u, '').startsWith(needle))) : options
  const visible = open && matches.length > 0
  useLayoutEffect(() => { activeOption.current?.scrollIntoView?.({ block: 'nearest' }) }, [active])

  function choose(option: string) {
    setQuery(option); onChange(option); setOpen(false); setFiltering(false); setActive(-1)
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); return }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setOpen(true)
      if (matches.length) setActive(index => event.key === 'ArrowDown' ? Math.min(index + 1, matches.length - 1) : Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && visible && active >= 0 && matches[active]) {
      event.preventDefault(); choose(matches[active])
    }
  }

  return <div className="building-ward-field">
    <TextField label={tr('Phường/xã')} name="ward" ref={inputRef} error={error} value={open || !value ? query : value} autoComplete="off"
      placeholder={tr('Gõ để tìm phường/xã')} role="combobox" aria-autocomplete="list" aria-expanded={open}
      aria-controls={open ? listId : undefined} aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
      onFocus={event => { setOpen(true); setFiltering(false); setActive(-1); if (value) { setQuery(value); event.currentTarget.select() } }}
      onClick={event => { if (!open) { setQuery(value || query); setOpen(true); setFiltering(false); setActive(-1); if (value) event.currentTarget.select() } }}
      onBlur={() => { onBlur(); setOpen(false); setActive(-1) }} onKeyDown={keyDown}
      onChange={event => {
        const next = event.currentTarget.value
        setQuery(next); setOpen(true); setFiltering(true); setActive(-1)
        onChange(options.find(option => fold(option) === fold(next)) ?? '')
      }} />
    {open && <div className="building-ward-menu">
      <ul id={listId} role="listbox" aria-label={tr('Danh sách phường/xã')}>
        {matches.map((option, index) => <li key={option} role="presentation">
          <button type="button" role="option" id={`${listId}-${index}`} tabIndex={-1} aria-selected={value === option}
            ref={active === index ? activeOption : undefined}
            data-active={active === index || undefined} onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
            {option}{option === legacyWard ? ` ${tr('(địa chỉ cũ)')}` : ''}
          </button>
        </li>)}
      </ul>
      {!matches.length && <p role="status">{tr('Không tìm thấy phường/xã.')}</p>}
    </div>}
  </div>
}
