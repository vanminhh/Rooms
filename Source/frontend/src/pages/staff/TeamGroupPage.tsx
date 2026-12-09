import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useOutletContext } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { FilterChip, FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { accessDenied } from '../../features/public/manager-chat'
import { TeamThread } from '../../features/team/TeamThread'
import { TeamMembersDialog } from '../../features/team/TeamMembersDialog'
import { threadsQuery, type TeamConnection } from '../../features/team/use-team-workspace'
import type { ThreadKind } from '../../features/team/team-api'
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
  const [selected, setSelected] = useState<ThreadKind>('GROUP')
  const [dialog, setDialog] = useState<'list' | 'manage' | null>(null)
  const threads = accessDenied(list.error) ? [] : list.data?.threads ?? []
  const active = threads.find(t => t.kind === selected) ?? threads[0]
  return <div className="team-page">
    <header className="team-heading"><h1>Nội bộ</h1>
      {active?.kind === 'GROUP' && <div className="team-actions">
        <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setDialog('list')}><StaffIcon name="people" />Thành viên</RoomsButton>
        {boss && <RoomsButton variant="outline" aria-label="Quản lý thành viên" title="Quản lý thành viên" aria-haspopup="dialog"
          onClick={() => setDialog('manage')}><StaffIcon name="personAdd" /></RoomsButton>}
      </div>}
    </header>
    {list.isPending && <Spinner block label="Đang tải hội thoại" />}
    {list.isError && <><FormError>{list.error.message}</FormError><RoomsButton variant="outline" onClick={() => void list.refetch()}>Thử lại</RoomsButton></>}
    {active && <div className="team-surface">
      <div className="team-switch" role="group" aria-label="Chọn hội thoại">{threads.map(t =>
        <FilterChip key={t.id} selected={t.id === active.id} count={t.unread || undefined} onClick={() => { setSelected(t.kind); setDialog(null) }}>{t.title}</FilterChip>)}</div>
      <TeamThread key={active.id} thread={active} threadsUpdatedAt={list.dataUpdatedAt} {...{ scope, userId, boss, connection }} />
    </div>}
    {active?.kind === 'GROUP' && dialog && <TeamMembersDialog scope={scope} manage={boss && dialog === 'manage'} onClose={() => setDialog(null)} />}
  </div>
}
