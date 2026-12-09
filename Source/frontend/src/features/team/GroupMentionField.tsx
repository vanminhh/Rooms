import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMembers, teamKeys } from './team-api'
import { editTeamDraft, foldName, insertMention, mentionQuery, type TeamDraft } from './team-mentions'
import { TEAM_REFRESH_MS } from './use-team-workspace'

interface Choice { userId?: number; label: string; detail: string }

function selectedRange(field: HTMLTextAreaElement) {
  return field.selectionStart < field.selectionEnd ? { start: field.selectionStart, end: field.selectionEnd } : null
}

export function GroupMentionField({ scope, draft, onChange, disabled }: {
  scope: string; draft: TeamDraft; onChange: (value: TeamDraft) => void; disabled: boolean
}) {
  const listId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const restoreCaret = useRef<number | null>(null)
  const replacedRange = useRef<ReturnType<typeof selectedRange>>(null)
  const activeRow = useRef<HTMLLIElement>(null)
  const [caret, setCaret] = useState<number | null>(null)
  const [composing, setComposing] = useState(false)
  const [pickedBot, setPickedBot] = useState(false)
  const [activeId, setActiveId] = useState<number | 'bot' | null>(null)
  const query = !disabled && !composing && caret !== null ? mentionQuery(draft, caret) : null
  const roster = useQuery({ queryKey: teamKeys.members(scope), queryFn: ({ signal }) => getMembers(signal),
    enabled: !!query, retry: false, gcTime: 0, refetchInterval: query ? TEAM_REFRESH_MS : false })
  const choices: Choice[] = []
  if (query) {
    const needle = foldName(query.text)
    if (query.allowsBot && !/\s/u.test(query.text) && foldName('bot Rooms trợ lý').includes(needle)) choices.push({ label: 'bot', detail: 'Bot Rooms' })
    const members = roster.isError ? [] : roster.data?.members ?? []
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
  const open = !!query && !(query.allowsBot && /^bot\s/iu.test(query.text) && (pickedBot || !choices.length))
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
    if (query.allowsBot) setPickedBot(choice.userId === undefined)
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
  return <div className="team-mention-field">
    <textarea className="rooms-field-input" ref={field} name="teamMessage" rows={1} aria-label="Tin nhắn nhóm"
      aria-autocomplete="list" aria-controls={open ? listId : undefined}
      aria-activedescendant={open && choices.length ? listId + '-' + selected : undefined}
      placeholder="Viết tin nhắn, gõ @ để nhắc thành viên hoặc gọi bot…"
      value={draft.text} disabled={disabled} onKeyDown={keyDown} onBlur={() => setCaret(null)}
      onSelect={e => setCaret(e.currentTarget.selectionStart === e.currentTarget.selectionEnd ? e.currentTarget.selectionStart : null)}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onPaste={e => { replacedRange.current = selectedRange(e.currentTarget) }}
      onInput={e => {
        const { value, selectionStart } = e.currentTarget
        const at = selectionStart ?? value.length
        const selection = replacedRange.current
        replacedRange.current = null
        if (pickedBot && (!value.trimStart().startsWith('@bot ') || (selection && selection.start < draft.text.indexOf('@') + 4))) setPickedBot(false)
        setCaret(at); setActiveId(null)
        onChange(editTeamDraft(draft, value, at, selection))
      }} />
    {open && <div className="team-mention-menu">
      <ul id={listId} role="listbox" aria-label="Gợi ý nhắc tên">
        {choices.map((choice, i) => <li key={choice.userId ?? 'bot'} id={listId + '-' + i} role="option"
          ref={i === selected ? activeRow : undefined} aria-selected={i === selected}
          onPointerDown={e => e.preventDefault()} onClick={() => pick(choice)}>
          <span>@{choice.label}</span><small>{choice.detail}</small>
        </li>)}
      </ul>
      {roster.isError ? <p role="status">Chưa tải được danh sách thành viên.</p>
        : roster.isPending ? <p role="status">Đang tải thành viên…</p>
        : !choices.length && <p role="status">Không tìm thấy thành viên.</p>}
    </div>}
  </div>
}
