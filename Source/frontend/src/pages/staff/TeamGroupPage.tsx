import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useOutletContext } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { FilterChip, FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { accessDenied } from '../../features/public/manager-chat'
import { TeamThread } from '../../features/team/TeamThread'
import { TeamMembersDialog } from '../../features/team/TeamMembersDialog'
import { TeamBotNameDialog } from '../../features/team/TeamBotNameDialog'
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
  const [dialog, setDialog] = useState<'list' | 'manage' | 'rename' | null>(null)
  const threads = accessDenied(list.error) ? [] : list.data?.threads ?? []
  const dm = threads.find(t => t.kind === 'BOT_DM')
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
      <div className="team-switch" role="group" aria-label="Chọn hội thoại">{threads.map(t => <Fragment key={t.id}>
        <FilterChip selected={t.id === active.id} count={t.unread || undefined} onClick={() => { setSelected(t.kind); setDialog(null) }}>{t.title}</FilterChip>
        {boss && t.kind === 'BOT_DM' && <RoomsButton variant="outline" className="team-rename-bot" aria-label="Đổi tên bot" title="Đổi tên bot"
          aria-haspopup="dialog" onClick={() => setDialog('rename')}><StaffIcon name="edit" /></RoomsButton>}
      </Fragment>)}</div>
      <TeamThread key={active.id} thread={active} botName={dm?.botName} threadsUpdatedAt={list.dataUpdatedAt} {...{ scope, userId, boss, connection }} />
    </div>}
    {boss && dialog === 'rename' && dm && <TeamBotNameDialog scope={scope} thread={dm} onClose={() => setDialog(null)} />}
    {active?.kind === 'GROUP' && (dialog === 'list' || dialog === 'manage') && <TeamMembersDialog scope={scope} manage={boss && dialog === 'manage'} onClose={() => setDialog(null)} />}
  </div>
}
