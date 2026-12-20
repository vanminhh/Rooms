import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router'
import { useAuth } from '../../app/auth-context'
import { FilterChip, ElevatedCard, FormError, RoomsButton, Spinner, TextField } from '../../components'
import { SelectField } from '../../features/buildings/fields'
import { ManagerThread } from '../../features/public/ManagerChatPanel'
import { accessDenied, MANAGER_HISTORY_REFETCH_MS } from '../../features/public/manager-chat'
import { getStaffChatDirectory, getStaffChatInbox, STAFF_CHAT_ROUTE, staffChatId, staffInboxKey } from '../../features/public/staff-chat'
import { chatInitials, staffChatStamp, useStaffChatDay } from '../../features/public/staff-chat-display'
import { StaffChatContact } from '../../features/public/StaffChatContact'
import type { StaffConversation } from '../../features/public/staff-chat'
import { useChatExpired } from '../../features/public/use-manager-chat-expiry'
import type { StaffChatContext } from '../../features/public/use-staff-chat'
import { staffChatVi as copy } from '../../shared/i18n/vi'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import '../../features/public/chat-widget.css'
import './staff-chat.css'

const PAGE_SIZE = 20
const foldName = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').trim().replace(/\s+/g, ' ')
const views = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'read', label: 'Đã đọc' },
  { key: 'guest', label: 'Khách chưa thuê' },
] as const

export function StaffChatInboxPage() {
  const { scope, connection } = useOutletContext<StaffChatContext>()
  return <Inbox key={scope} scope={scope} connection={connection} />
}

function Inbox({ scope, connection }: StaffChatContext) {
  const { user } = useAuth()
  const client = useQueryClient()
  const [search] = useSearchParams()
  const selectedId = staffChatId(search.toString())
  const threadOpen = search.has('c')
  const inboxRef = useRef<HTMLElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLAnchorElement>(null)
  const previousId = useRef<number | null>(null)
  const [buildingId, setBuildingId] = useState<number>()
  const [name, setName] = useState('')
  const [view, setView] = useState<(typeof views)[number]['key']>('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [page, setPage] = useState(1)
  const today = useStaffChatDay()
  const filters = { page, limit: PAGE_SIZE, buildingId, unread: view === 'unread' }
  const inbox = useQuery({
    queryKey: [...staffInboxKey(scope), filters], queryFn: ({ signal }) => getStaffChatInbox(filters, signal),
    retry: false, gcTime: 0, refetchInterval: MANAGER_HISTORY_REFETCH_MS,
  })
  const directory = useQuery({
    queryKey: [...staffInboxKey(scope), 'directory'], queryFn: ({ signal }) => getStaffChatDirectory(signal),
    retry: false, gcTime: 0, refetchInterval: MANAGER_HISTORY_REFETCH_MS,
  })
  const denied = accessDenied(inbox.error) || accessDenied(directory.error)
  const term = foldName(name)
  const local = Boolean(term) || view === 'read' || view === 'guest'
  const filtered = local ? (directory.data ?? []).filter(row =>
    (buildingId === undefined || row.buildingId === buildingId) &&
    (!term || foldName(row.tenantName).includes(term)) &&
    (view !== 'read' || row.unread === 0) &&
    (view !== 'unread' || row.unread > 0) &&
    (view !== 'guest' || row.buildingId === null)) : []
  const list = local ? directory : inbox
  const total = local ? filtered.length : inbox.data?.meta.total ?? 0
  const rows = list.isSuccess && !denied
    ? local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : inbox.data?.data ?? []
    : []
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  // Reading the last unread conversation on a page can remove that entire page.
  if (list.isSuccess && page > totalPages) setPage(totalPages)
  const entry = denied ? undefined : directory.data?.find(row => row.id === selectedId)
  const listed = inbox.data?.data.find(row => row.id === selectedId)
  // Both queries can refetch independently after a reassignment. Drop the lease
  // as soon as either response revokes it, even while its chat history stays visible.
  const sameLease = !listed || (listed.contract?.id === entry?.contract?.id && listed.contract?.roomId === entry?.contract?.roomId)
  const selected = entry && {
    ...entry, canChat: entry.canChat && (listed?.canChat ?? true),
    contract: directory.isSuccess && sameLease ? entry.contract : null,
  }
  const buildings = new Map((user?.buildings ?? []).map(building => [building.id, building.name]))
  if (!denied) for (const row of directory.data ?? []) if (row.buildingId !== null) buildings.set(row.buildingId, row.buildingName ?? '')

  useEffect(() => {
    if (threadOpen && backRef.current?.offsetWidth) backRef.current.focus({ preventScroll: true })
    else if (!threadOpen && previousId.current !== null && !threadRef.current?.offsetWidth) {
      const target = inboxRef.current?.querySelector<HTMLElement>(`a[data-conversation="${previousId.current}"]`) ?? inboxRef.current?.querySelector('h1')
      target?.focus({ preventScroll: true })
    }
    previousId.current = selectedId
  }, [selectedId, threadOpen])

  return <section className="staff-chat-page" aria-labelledby="staff-chat-title">
    <ElevatedCard className="staff-chat-grid" data-thread-open={threadOpen || undefined}>
      <aside ref={inboxRef} className="staff-chat-inbox" aria-labelledby="staff-chat-title">
        <header className="staff-chat-list-heading"><h1 id="staff-chat-title" tabIndex={-1} title={copy.intro}>{copy.title}</h1>
          {list.isSuccess && !denied && <span className="staff-chat-count">{copy.count(total)}</span>}
          <Link className="staff-chat-assistant" to="/tro-chuyen" state={{ fromWidget: true, chatSource: STAFF_CHAT_ROUTE }} title={copy.assistant}>
            <img src="/images/chat-assistant.png" width="28" height="28" alt="" /><span className="rooms-visually-hidden">{copy.assistant}</span>
          </Link>
        </header>
        <div className="staff-chat-filters">
          <div className="staff-chat-searchrow">
            <div className="staff-chat-search">
              <StaffIcon name="search" />
              <TextField type="search" name="staffChatName" label="Tìm hội thoại theo tên" placeholder="Tìm theo tên…"
                value={name} onChange={event => { setName(event.target.value); setPage(1) }} />
            </div>
            <RoomsButton variant="outline" magnetic={false} className="staff-chat-filter-toggle" aria-expanded={filtersOpen} aria-controls="staff-chat-building"
              aria-label={copy.building} title={copy.building} data-active={buildingId !== undefined || undefined}
              onClick={() => setFiltersOpen(open => !open)}><StaffIcon name="building" /></RoomsButton>
          </div>
          <div id="staff-chat-building" hidden={!filtersOpen && buildingId === undefined}>
            <SelectField name="staffChatBuilding" label={copy.building} value={buildingId ?? ''} onChange={event => {
              setBuildingId(event.target.value ? Number(event.target.value) : undefined)
              setPage(1)
            }}>
              <option value="">{copy.allBuildings}</option>
              {[...buildings].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </SelectField>
          </div>
          <div className="staff-chat-chips" role="group" aria-label="Lọc hội thoại">
            {views.map(({ key, label }) =>
              <FilterChip key={key} name={'staffChat-' + key} selected={view === key}
                onClick={() => { setView(key); setPage(1) }}>
                {label}
                {key === 'unread' && directory.isSuccess && !denied && ' (' + directory.data.filter(row => row.unread > 0 && (buildingId === undefined || row.buildingId === buildingId)).length + ')'}
              </FilterChip>)}
          </div>
        </div>
        {list.isPending && <Spinner block label={copy.loading} />}
        {(list.isError || denied) && <><FormError>{(list.error ?? inbox.error ?? directory.error)?.message}</FormError>
          <RoomsButton variant="outline" onClick={() => void client.invalidateQueries({ queryKey: staffInboxKey(scope) })}>{copy.retry}</RoomsButton></>}
        {list.isSuccess && !denied && !rows.length && <p className="staff-chat-empty">{term ? 'Không tìm thấy hội thoại phù hợp.' : copy.empty}</p>}
        <ul className="staff-chat-list">
          {rows.map(row => <InboxRow key={row.id} row={row} active={selectedId === row.id} today={today}
            refresh={() => void client.invalidateQueries({ queryKey: staffInboxKey(scope) })} />)}
        </ul>
        {(page > 1 || totalPages > 1) && <div className="staff-chat-pages">
          <RoomsButton variant="outline" disabled={page <= 1 || list.isFetching} onClick={() => setPage(page - 1)}>{copy.previous}</RoomsButton>
          <span>{copy.page(page, totalPages)}</span>
          <RoomsButton variant="outline" disabled={page >= totalPages || list.isFetching} onClick={() => setPage(page + 1)}>{copy.next}</RoomsButton>
        </div>}
      </aside>
      <div className="staff-chat-thread" ref={threadRef}>
        {selected ? <ManagerThread key={selected.id} id={selected.id} unread={selected.unread} scope={scope} audience="staff"
          contactName={selected.tenantName} header={<StaffChatContact key={selected.contract?.roomId ?? 'no-room'} thread={selected} scope={scope}
            back={threadOpen && <Link className="staff-chat-back" ref={backRef} replace to={STAFF_CHAT_ROUTE} title={copy.back}><StaffIcon name="back" /><span className="rooms-visually-hidden">{copy.back}</span></Link>} />}
          canChat={selected.canChat} connection={connection} purgeAt={selected.purgeAt} staffDay={today} />
          : selectedId === null ? <div className="staff-chat-placeholder">
            {threadOpen && <Link className="staff-chat-back" ref={backRef} replace to={STAFF_CHAT_ROUTE}><StaffIcon name="back" />{copy.back}</Link>}
            <StaffIcon name="chat" /><p>{threadOpen ? copy.invalid : copy.select}</p></div>
          : directory.isPending ? <Spinner block label={copy.loading} />
          : <><FormError>{directory.error?.message ?? (denied ? inbox.error?.message : undefined) ?? copy.unavailable}</FormError>
            {directory.isError && <RoomsButton variant="outline" onClick={() => void directory.refetch()}>{copy.retry}</RoomsButton>}</>}
      </div>
    </ElevatedCard>
  </section>
}

function InboxRow({ row, active, today, refresh }: { row: StaffConversation; active: boolean; today: number; refresh: () => void }) {
  const expired = useChatExpired(row.purgeAt, refresh)
  if (expired) return null
  const stamp = staffChatStamp(row.lastExchangeAt, today)
  return <li>
    <Link to={`?c=${row.id}`} data-conversation={row.id} aria-current={active ? 'page' : undefined}>
      <span className="staff-chat-avatar" aria-hidden="true">{chatInitials(row.tenantName)}</span>
      <strong className="staff-chat-name">{row.tenantName}</strong>
      {stamp && <time dateTime={row.lastExchangeAt} title={stamp.full}>{stamp.preview}</time>}
      <span className="staff-chat-room">{row.buildingId === null ? copy.direct : [row.roomCode && copy.roomShort(row.roomCode), row.buildingName].filter(Boolean).join(' · ')}</span>
      <span className="staff-chat-preview">{row.lastBody ?? (row.lastHasImage ? copy.image : copy.noMessage)}</span>
      {row.unread > 0 && <span className="staff-chat-unread" aria-label={copy.unreadMessages(row.unread)}>{row.unread}</span>}
    </Link>
  </li>
}
