import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { FilterChip, FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { accessDenied } from '../../features/public/manager-chat'
import { TeamThread } from '../../features/team/TeamThread'
import { TeamMembersDialog } from '../../features/team/TeamMembersDialog'
import { TeamBotNameDialog } from '../../features/team/TeamBotNameDialog'
import { threadsQuery, type TeamConnection } from '../../features/team/use-team-workspace'
import { openDirectThread, teamKeys, type ThreadList } from '../../features/team/team-api'
import '../../features/team/team.css'

export function TeamGroupPage() {
  const { user } = useAuth()
  const context = useOutletContext<{ teamConnection?: TeamConnection } | null>()
  if (!user) return null
  const scope = authScopeKey(user)
  return <GroupWorkspace key={scope} scope={scope} userId={user.id} boss={user.role === 'BOSS'} connection={context?.teamConnection ?? 'offline'} />
}

function GroupWorkspace({ scope, userId, boss, connection }: { scope: string; userId: number; boss: boolean; connection: TeamConnection }) {
  const list = useQuery(threadsQuery(scope))
  const client = useQueryClient()
  const [selected, setSelected] = useState<number | null>(null)
  const tabStrip = useRef<HTMLDivElement>(null)
  const requestedPeer = useRef<number | null>(null)
  const [dialog, setDialog] = useState<'list' | 'manage' | 'rename' | null>(null)
  const threads = accessDenied(list.error) ? [] : list.data?.threads ?? []
  const dm = threads.find(t => t.kind === 'BOT_DM')
  const group = threads.find(t => t.kind === 'GROUP')
  const active = threads.find(t => t.id === selected) ?? group ?? dm ?? threads[0]
  useEffect(() => {
    if (selected === null) return
    const strip = tabStrip.current
    const tab = strip?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
    if (!strip || !tab) return
    const bounds = strip.getBoundingClientRect()
    const chip = tab.getBoundingClientRect()
    if (chip.left < bounds.left) strip.scrollLeft += chip.left - bounds.left
    else if (chip.right > bounds.right) strip.scrollLeft += chip.right - bounds.right
  }, [selected])
  const open = useMutation({
    mutationFn: openDirectThread,
    onSuccess: async ({ thread }, peerId) => {
      const key = teamKeys.threads(scope)
      await client.cancelQueries({ queryKey: key, exact: true })
      client.setQueryData<ThreadList>(key, old => {
        if (!old?.directMessaging || old.threads.some(t => t.id === thread.id)) return old
        return { ...old, threads: [...old.threads, thread] }
      })
      if (requestedPeer.current === peerId) { setSelected(thread.id) }
      void client.invalidateQueries({ queryKey: key })
    },
  })
  function selectTab(id: number) {
    requestedPeer.current = null
    setDialog(null)
    setSelected(id)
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
  return <div className="team-page team-chat-page">
    <header className="team-heading"><h1>Nội bộ</h1>
      {canListPeople && <div className="team-actions">
        <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setDialog('list')}><StaffIcon name="people" />Thành viên</RoomsButton>
        {canManageGroup && <RoomsButton variant="outline" aria-label="Quản lý thành viên" title="Quản lý thành viên" aria-haspopup="dialog"
          onClick={() => setDialog('manage')}><StaffIcon name="personAdd" /></RoomsButton>}
      </div>}
    </header>
    {list.isPending && <Spinner block label="Đang tải hội thoại" />}
    {list.isError && <><FormError>{list.error.message}</FormError><RoomsButton variant="outline" onClick={() => void list.refetch()}>Thử lại</RoomsButton></>}
    {active && <>
      <div className="team-switch" ref={tabStrip} role="group" aria-label="Chọn hội thoại">{threads.map(t => <FilterChip key={t.id} selected={t.id === active.id} count={t.kind === 'STAFF_DM' ? undefined : t.unread || undefined}
          aria-label={t.kind === 'STAFF_DM' && t.unread > 0 ? `${t.title}, ${t.unread} tin chưa đọc` : undefined}
          onClick={() => selectTab(t.id)}>{t.title}
          {t.kind === 'STAFF_DM' && t.unread > 0 && <span className="team-unread-dot" aria-hidden="true" />}
        </FilterChip>)}</div>
      <div className="team-surface">
        <header className="team-private-heading" data-kind={active.kind}>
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
      </div>
    </>}
    {boss && dialog === 'rename' && dm && <TeamBotNameDialog scope={scope} thread={dm} onClose={() => setDialog(null)} />}
    {((dialog === 'list' && canListPeople) || (dialog === 'manage' && canManageGroup)) && <TeamMembersDialog scope={scope} userId={userId}
      inGroup={!!group} manage={dialog === 'manage'} onOpenPerson={onOpenPerson} onClose={() => setDialog(null)} />}
  </div>
}
