import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMembers, teamKeys } from './team-api'
import { editTeamDraft, foldName, insertMention, mentionQuery, type TeamDraft } from './team-mentions'
import { TEAM_REFRESH_MS } from './use-team-workspace'

interface Choice { userId?: number; label: string; detail: string }

function selectedRange(field: HTMLTextAreaElement) {
  return field.selectionStart < field.selectionEnd ? { start: field.selectionStart, end: field.selectionEnd } : null
}

export function GroupMentionField({ scope, userId, botName, draft, onChange, disabled }: {
  scope: string; userId: number; botName?: string | null; draft: TeamDraft; onChange: (value: TeamDraft) => void; disabled: boolean
}) {
  const listId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const restoreCaret = useRef<number | null>(null)
  const replacedRange = useRef<ReturnType<typeof selectedRange>>(null)
  const activeRow = useRef<HTMLButtonElement>(null)
  const contact = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null)
  const handledTouch = useRef(false)
  const [caret, setCaret] = useState<number | null>(null)
  const [composing, setComposing] = useState(false)
  const [pickedBot, setPickedBot] = useState<{ start: number; tag: string } | null>(null)
  const [activeId, setActiveId] = useState<number | 'bot' | null>(null)
  const botLabel = botName ?? 'bot'
  const query = !disabled && !composing && caret !== null ? mentionQuery(draft, caret, botName) : null
  const roster = useQuery({ queryKey: teamKeys.members(scope), queryFn: ({ signal }) => getMembers(signal),
    enabled: !!query, retry: false, gcTime: 0, refetchInterval: query ? TEAM_REFRESH_MS : false })
  const choices: Choice[] = []
  if (query) {
    const needle = foldName(query.text)
    if (!query.text.toLowerCase().startsWith(botLabel.toLowerCase() + ' ') &&
        (foldName(botLabel).includes(needle) || (!/\s/u.test(query.text) && foldName('bot Rooms trợ lý').includes(needle)))) {
      choices.push({ label: botLabel, detail: 'Bot Rooms' })
    }
    const members = roster.isError ? [] : roster.data?.members.filter(member => member.userId !== userId) ?? []
    const names = new Map<string, number>()
    for (const member of members) {
      const name = foldName(member.fullName)
      names.set(name, (names.get(name) ?? 0) + 1)
    }
    for (const { userId, fullName, role } of members) {
      const name = foldName(fullName)
      if (!name.includes(needle)) continue
      const detail = role === 'BOSS' ? 'Boss' : 'Quản lý'
      choices.push({ userId, label: fullName, detail: names.get(name)! > 1 ? detail + ' · #' + userId : detail })
    }
  }
  const inCommand = query && ['bot', botLabel].some(name => query.text.toLowerCase().startsWith(name.toLowerCase() + ' '))
  const open = !!query && !(inCommand && (pickedBot?.start === query.start || !choices.length))
  const selected = Math.max(0, choices.findIndex(choice => (choice.userId ?? 'bot') === activeId))
  useEffect(() => {
    const input = field.current
    if (!input) return
    const beforeInput = () => { replacedRange.current = selectedRange(input) }
    input.addEventListener('beforeinput', beforeInput)
    return () => input.removeEventListener('beforeinput', beforeInput)
  }, [])
  useLayoutEffect(() => {
    if (restoreCaret.current === null) return
    const at = restoreCaret.current
    restoreCaret.current = null
    field.current?.focus()
    field.current?.setSelectionRange?.(at, at)
  }, [draft])
  useLayoutEffect(() => { activeRow.current?.scrollIntoView?.({ block: 'nearest' }) }, [selected])

  function pick(choice: Choice) {
    if (!query) return
    const inserted = insertMention(draft, query, choice.label, choice.userId)
    restoreCaret.current = inserted.caret
    setPickedBot(choice.userId === undefined ? { start: query.start, tag: '@' + choice.label } : null)
    replacedRange.current = null
    setCaret(null)
    setActiveId(null)
    onChange(inserted.draft)
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Escape') { event.preventDefault(); setCaret(null); return }
    if (!choices.length || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = (selected + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
      setActiveId(choices[next].userId ?? 'bot')
    } else if (event.key === 'Enter') { event.preventDefault(); pick(choices[selected]) }
  }
  function pointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || event.isPrimary === false) return
    handledTouch.current = event.pointerType === 'touch' || event.pointerType === 'pen'
    contact.current = handledTouch.current ? { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false } : null
    event.preventDefault() // Keep the keyboard and suggestion in place until the tap finishes.
  }
  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const tap = contact.current
    if (tap?.id === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) tap.moved = true
  }
  function pointerUp(event: PointerEvent<HTMLButtonElement>, choice: Choice) {
    const tap = contact.current
    if (!tap || tap.id !== event.pointerId) return
    pointerMove(event)
    contact.current = null
    if (!tap.moved) { event.preventDefault(); pick(choice) }
  }
  return <div className="team-mention-field" onBlur={e => {
    if (!contact.current && !e.currentTarget.contains(e.relatedTarget)) setCaret(null)
  }}>
    <textarea className="rooms-field-input" ref={field} name="teamMessage" rows={1} aria-label="Tin nhắn nhóm"
      aria-autocomplete="list" aria-controls={open ? listId : undefined}
      aria-activedescendant={open && choices.length ? listId + '-' + selected : undefined}
      placeholder="Viết tin nhắn, gõ @ để nhắc thành viên hoặc gọi bot…"
      value={draft.text} disabled={disabled} onKeyDown={keyDown}
      onSelect={e => { if (!contact.current) setCaret(e.currentTarget.selectionStart === e.currentTarget.selectionEnd ? e.currentTarget.selectionStart : null) }}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onPaste={e => { replacedRange.current = selectedRange(e.currentTarget) }}
      onInput={e => {
        const { value, selectionStart } = e.currentTarget
        const at = selectionStart ?? value.length
        const selection = replacedRange.current
        replacedRange.current = null
        if (pickedBot && (!value.startsWith(pickedBot.tag, pickedBot.start) ||
          (selection && selection.start < pickedBot.start + pickedBot.tag.length && selection.end > pickedBot.start))) setPickedBot(null)
        setCaret(at); setActiveId(null)
        onChange(editTeamDraft(draft, value, at, selection))
      }} />
    {open && <div className="team-mention-menu">
      <ul id={listId} role="listbox" aria-label="Gợi ý nhắc tên">
        {choices.map((choice, i) => <li key={choice.userId ?? 'bot'} role="presentation">
          <button type="button" role="option" tabIndex={-1} ref={i === selected ? activeRow : undefined}
            id={listId + '-' + i} aria-selected={i === selected} onPointerDown={pointerDown} onPointerMove={pointerMove}
            onPointerCancel={() => { contact.current = null }} onPointerUp={e => pointerUp(e, choice)}
            onClick={e => { if (!handledTouch.current || e.detail === 0) pick(choice) }}>
            <span>@{choice.label}</span><small>{choice.detail}</small>
          </button>
        </li>)}
      </ul>
      {roster.isError ? <p role="status">Chưa tải được danh sách thành viên.</p>
        : roster.isPending ? <p role="status">Đang tải thành viên…</p>
        : !choices.length && <p role="status">Không tìm thấy thành viên.</p>}
    </div>}
  </div>
}
