import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { accessDenied } from '../../features/public/manager-chat'
import { chatInitials, staffChatStamp, useStaffChatDay } from '../../features/public/staff-chat-display'
import { TeamThread } from '../../features/team/TeamThread'
import { TeamMembersDialog } from '../../features/team/TeamMembersDialog'
import { TeamBotNameDialog } from '../../features/team/TeamBotNameDialog'
import { useNarrow } from '../../features/team/use-narrow'
import { threadsQuery, type TeamConnection } from '../../features/team/use-team-workspace'
import { openDirectThread, teamKeys, type Thread, type ThreadList } from '../../features/team/team-api'
import '../../features/team/team.css'

// Below this width the list and the conversation take turns (container query in team.css uses the same value).
const NARROW_PX = 680

export function TeamGroupPage() {
  const { user } = useAuth()
  const context = useOutletContext<{ teamConnection?: TeamConnection } | null>()
  if (!user) return null
  const scope = authScopeKey(user)
  return <GroupWorkspace key={scope} scope={scope} userId={user.id} boss={user.role === 'BOSS'} connection={context?.teamConnection ?? 'offline'} />
}

function RailItem({ thread, active, day, onSelect }: { thread: Thread; active: boolean; day: number; onSelect: () => void }) {
  const stamp = thread.lastMessageAt ? staffChatStamp(thread.lastMessageAt, day) : undefined
  const direct = thread.kind === 'STAFF_DM'
  const subtitle = thread.kind === 'STAFF_DM' ? thread.peer.buildingNames?.join(' · ') || 'Tin nhắn riêng'
    : thread.kind === 'GROUP' ? 'Boss và quản lý' : 'Bot nhắc việc'
  return <li>
    <button type="button" className="team-rail-item" aria-pressed={active}
      aria-label={direct && thread.unread > 0 ? `${thread.title}, ${thread.unread} tin chưa đọc` : undefined} onClick={onSelect}>
      <span className="team-rail-avatar" data-kind={thread.kind} aria-hidden="true">
        {thread.kind === 'GROUP' ? <StaffIcon name="people" />
          : thread.kind === 'BOT_DM' ? <img src="/images/chat-assistant.png" alt="" />
          : chatInitials(thread.title)}
      </span>
      <strong className="team-rail-title">{thread.title}</strong>
      {stamp && <time className="team-rail-time" dateTime={thread.lastMessageAt ?? undefined} title={stamp.full}>{stamp.preview}</time>}
      <span className="team-rail-sub">{subtitle}</span>
      {direct ? thread.unread > 0 && <span className="team-unread-dot" aria-hidden="true" />
        : thread.unread > 0 && <span className="team-rail-unread">{thread.unread}</span>}
    </button>
  </li>
}

function GroupWorkspace({ scope, userId, boss, connection }: { scope: string; userId: number; boss: boolean; connection: TeamConnection }) {
  const list = useQuery(threadsQuery(scope))
  const client = useQueryClient()
  const day = useStaffChatDay()
  const [selected, setSelected] = useState<number | null>(null)
  const [narrow, workspace] = useNarrow<HTMLDivElement>(NARROW_PX)
  const [threadOpen, setThreadOpen] = useState(false)
  const requestedPeer = useRef<number | null>(null)
  const [dialog, setDialog] = useState<'list' | 'manage' | 'rename' | null>(null)
  const threads = accessDenied(list.error) ? [] : list.data?.threads ?? []
  const dm = threads.find(t => t.kind === 'BOT_DM')
  const group = threads.find(t => t.kind === 'GROUP')
  const active = threads.find(t => t.id === selected) ?? group ?? dm ?? threads[0]
  const open = useMutation({
    mutationFn: openDirectThread,
    onSuccess: async ({ thread }, peerId) => {
      const key = teamKeys.threads(scope)
      await client.cancelQueries({ queryKey: key, exact: true })
      client.setQueryData<ThreadList>(key, old => {
        if (!old?.directMessaging || old.threads.some(t => t.id === thread.id)) return old
        return { ...old, threads: [...old.threads, thread] }
      })
      if (requestedPeer.current === peerId) { setSelected(thread.id); setThreadOpen(true) }
      void client.invalidateQueries({ queryKey: key })
    },
  })
  function selectTab(id: number) {
    requestedPeer.current = null
    setDialog(null)
    setSelected(id)
    setThreadOpen(true)
    open.reset()
  }
  function openPerson(peerId: number) {
    const existing = threads.find(t => t.kind === 'STAFF_DM' && t.peer.userId === peerId)
    if (existing) return selectTab(existing.id)
    setDialog(null)
    if (requestedPeer.current === peerId && open.isPending) return
    requestedPeer.current = peerId
    open.mutate(peerId)
  }
  const directMessaging = list.data?.directMessaging === true
  const onOpenPerson = directMessaging ? openPerson : undefined
  const canListPeople = !!active && (active.kind === 'GROUP' || directMessaging)
  const canManageGroup = active?.kind === 'GROUP' && boss
  // Narrow screens show the list until a conversation is chosen, and mount no hidden thread that could mark messages read.
  const showThread = !!active && (!narrow || threadOpen)
  return <div className="team-page team-chat-page" ref={workspace} data-thread-open={threadOpen || undefined}>
    <div className="team-chat-grid">
    <aside className="team-rail" aria-label="Hội thoại nội bộ">
      <header className="team-rail-head"><h1>Nội bộ</h1>
        {canListPeople && <div className="team-actions">
          <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setDialog('list')}><StaffIcon name="people" />Thành viên</RoomsButton>
          {canManageGroup && <RoomsButton variant="outline" aria-label="Quản lý thành viên" title="Quản lý thành viên" aria-haspopup="dialog"
            onClick={() => setDialog('manage')}><StaffIcon name="personAdd" /></RoomsButton>}
        </div>}
      </header>
      {list.isPending && <Spinner block label="Đang tải hội thoại" />}
      {list.isError && <><FormError>{list.error.message}</FormError><RoomsButton variant="outline" onClick={() => void list.refetch()}>Thử lại</RoomsButton></>}
      <ul className="team-rail-list" role="group" aria-label="Chọn hội thoại">
        {threads.map(t => <RailItem key={t.id} thread={t} day={day} active={!!active && t.id === active.id && showThread} onSelect={() => selectTab(t.id)} />)}
      </ul>
    </aside>
    {showThread && <div className="team-surface">
      <header className="team-private-heading">
        <RoomsButton variant="outline" className="team-back" aria-label="Quay lại danh sách hội thoại" title="Quay lại danh sách"
          onClick={() => setThreadOpen(false)}><StaffIcon name="back" /></RoomsButton>
        <strong>{active.title}</strong>
        {active.kind === 'BOT_DM' ? <span className="team-peer-badge">Bot</span>
          : active.kind === 'STAFF_DM' && active.peer.buildingNames?.map((name, index) => <span key={index} className="team-peer-badge">{name}</span>)}
        {boss && active.kind === 'BOT_DM' && <RoomsButton variant="outline" className="team-rename-bot" aria-label="Đổi tên bot"
          title="Đổi tên bot" aria-haspopup="dialog" onClick={() => setDialog('rename')}><StaffIcon name="edit" /></RoomsButton>}
      </header>
      <FormError>{open.error?.message}</FormError>
      <TeamThread key={active.id} thread={active} botName={dm?.botName} threadsUpdatedAt={list.dataUpdatedAt}
        onOpenPerson={onOpenPerson} onOpenBot={active.kind === 'GROUP' && dm ? () => selectTab(dm.id) : undefined}
        {...{ scope, userId, boss, connection }} />
    </div>}
    </div>
    {boss && dialog === 'rename' && dm && <TeamBotNameDialog scope={scope} thread={dm} onClose={() => setDialog(null)} />}
    {((dialog === 'list' && canListPeople) || (dialog === 'manage' && canManageGroup)) && <TeamMembersDialog scope={scope} userId={userId}
      inGroup={!!group} manage={dialog === 'manage'} onOpenPerson={onOpenPerson} onClose={() => setDialog(null)} />}
  </div>
}
