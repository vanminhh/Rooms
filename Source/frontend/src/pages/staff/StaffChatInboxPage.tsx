import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router'
import { useAuth } from '../../app/auth-context'
import { Checkbox, ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { SelectField } from '../../features/buildings/fields'
import { ManagerThread } from '../../features/public/ManagerChatPanel'
import { accessDenied, MANAGER_HISTORY_REFETCH_MS } from '../../features/public/manager-chat'
import { getStaffChatDirectory, getStaffChatInbox, staffChatId, staffInboxKey } from '../../features/public/staff-chat'
import type { StaffConversation } from '../../features/public/staff-chat'
import { useChatExpired } from '../../features/public/use-manager-chat-expiry'
import type { StaffChatContext } from '../../features/public/use-staff-chat'
import { staffChatVi as copy } from '../../shared/i18n/vi'
import '../../features/public/chat-widget.css'
import './staff-chat.css'

const PAGE_SIZE = 20

export function StaffChatInboxPage() {
  const { scope, connection } = useOutletContext<StaffChatContext>()
  return <Inbox key={scope} scope={scope} connection={connection} />
}

function Inbox({ scope, connection }: StaffChatContext) {
  const { user } = useAuth()
  const client = useQueryClient()
  const [search] = useSearchParams()
  const selectedId = staffChatId(search.toString())
  const [buildingId, setBuildingId] = useState<number>()
  const [unread, setUnread] = useState(false)
  const [page, setPage] = useState(1)
  const filters = { page, limit: PAGE_SIZE, buildingId, unread }
  const inbox = useQuery({
    queryKey: [...staffInboxKey(scope), filters], queryFn: ({ signal }) => getStaffChatInbox(filters, signal),
    retry: false, gcTime: 0, refetchInterval: MANAGER_HISTORY_REFETCH_MS,
  })
  const directory = useQuery({
    queryKey: [...staffInboxKey(scope), 'directory'], queryFn: ({ signal }) => getStaffChatDirectory(signal),
    retry: false, gcTime: 0, refetchInterval: MANAGER_HISTORY_REFETCH_MS,
  })
  const denied = accessDenied(inbox.error) || accessDenied(directory.error)
  const rows = inbox.isSuccess && !denied ? inbox.data.data : []
  const totalPages = Math.max(1, Math.ceil((inbox.data?.meta.total ?? 0) / PAGE_SIZE))
  const selected = denied ? undefined : directory.data?.find(row => row.id === selectedId)
  const buildings = new Map((user?.buildings ?? []).map(building => [building.id, building.name]))
  if (!denied) for (const row of directory.data ?? []) if (row.buildingId !== null) buildings.set(row.buildingId, row.buildingName ?? '')

  return <section className="staff-chat-page" aria-labelledby="staff-chat-title">
    <div className="staff-chat-heading"><h1 id="staff-chat-title">{copy.title}</h1><Link to="/tro-chuyen"><img src="/images/chat-assistant.png" width="28" height="28" alt="" />{copy.assistant}</Link></div>
    <ElevatedCard className="staff-chat-grid">
      <aside className="staff-chat-inbox" aria-labelledby="staff-inbox-title">
        <h2 id="staff-inbox-title">{copy.inbox}</h2>
        <div className="staff-chat-filters">
          <SelectField name="staffChatBuilding" label={copy.building} value={buildingId ?? ''} onChange={event => {
            setBuildingId(event.target.value ? Number(event.target.value) : undefined)
            setPage(1)
          }}>
            <option value="">{copy.allBuildings}</option>
            {[...buildings].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </SelectField>
          <Checkbox name="staffChatUnread" label={copy.unread} checked={unread} onChange={event => {
            setUnread(event.target.checked)
            setPage(1)
          }} />
        </div>
        {inbox.isPending && <Spinner block label={copy.loading} />}
        {inbox.isError && <><FormError>{inbox.error.message}</FormError>
          <RoomsButton variant="outline" onClick={() => void inbox.refetch()}>{copy.retry}</RoomsButton></>}
        {inbox.isSuccess && !rows.length && <p>{copy.empty}</p>}
        <ul className="staff-chat-list">
          {rows.map(row => <InboxRow key={row.id} row={row} active={selectedId === row.id}
            refresh={() => void client.invalidateQueries({ queryKey: staffInboxKey(scope) })} />)}
        </ul>
        {(page > 1 || totalPages > 1) && <div className="staff-chat-pages">
          <RoomsButton variant="outline" disabled={page <= 1 || inbox.isFetching} onClick={() => setPage(page - 1)}>{copy.previous}</RoomsButton>
          <span>{copy.page(page, totalPages)}</span>
          <RoomsButton variant="outline" disabled={page >= totalPages || inbox.isFetching} onClick={() => setPage(page + 1)}>{copy.next}</RoomsButton>
        </div>}
      </aside>
      <div className="staff-chat-thread">
        {selected ? <ManagerThread key={selected.id} id={selected.id} unread={selected.unread} scope={scope} audience="staff"
          contactName={selected.tenantName} caption={selected.buildingId === null ? copy.direct : [selected.buildingName, selected.roomCode].filter(Boolean).join(' · ')}
          canChat={selected.canChat} connection={connection} purgeAt={selected.purgeAt} />
          : selectedId === null ? <p className="staff-chat-placeholder">{search.has('c') ? copy.invalid : copy.select}</p>
          : directory.isPending ? <Spinner block label={copy.loading} />
          : <FormError>{directory.error?.message ?? (denied ? inbox.error?.message : undefined) ?? copy.unavailable}</FormError>}
      </div>
    </ElevatedCard>
  </section>
}

function InboxRow({ row, active, refresh }: { row: StaffConversation; active: boolean; refresh: () => void }) {
  const expired = useChatExpired(row.purgeAt, refresh)
  if (expired) return null
  return <li>
    <Link to={`?${new URLSearchParams({ c: String(row.id) })}`} aria-current={active ? 'page' : undefined}>
      <span className="staff-chat-avatar" aria-hidden="true">{row.tenantName.trim().split(/\s+/).at(-1)?.charAt(0)}</span>
      <span className="staff-chat-row-head"><strong>{row.tenantName}</strong>
        {row.unread > 0 && <StatusBadge tone="reserved"><span aria-label={copy.unreadMessages(row.unread)}>{row.unread}</span></StatusBadge>}
      </span>
      <span className="staff-chat-room">{row.buildingId === null ? copy.direct : [row.buildingName, row.roomCode].filter(Boolean).join(' · ')}</span>
      <span className="staff-chat-preview">{row.lastBody ?? (row.lastHasImage ? copy.image : copy.noMessage)}</span>
    </Link>
  </li>
}
