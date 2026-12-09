import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ConfirmDialog, FilterChip, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { formatDate } from '../../shared/formatters'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { SelectField } from '../../features/buildings/fields'
import { changeTask, getMembers, teamKeys, type Task, type TaskAction, type TaskGroup, type TeamPerson } from '../../features/team/team-api'
import { tasksQuery } from '../../features/team/use-team-workspace'
import { TaskEditor } from '../../features/team/TaskEditor'
import '../../features/team/team.css'

const groups: Record<TaskGroup, string> = { today: 'Hôm nay', overdue: 'Quá hạn', upcoming: 'Sắp tới' }
const order: TaskGroup[] = ['today', 'overdue', 'upcoming']

export function TasksPage() {
  const { user } = useAuth()
  if (!user || (user.role !== 'BOSS' && user.role !== 'MANAGER')) return null
  const scope = authScopeKey(user)
  return <TaskWorkspace key={scope} scope={scope} self={{ userId: user.id, fullName: user.fullName, role: user.role }} />
}

function TaskWorkspace({ scope, self }: { scope: string; self: TeamPerson }) {
  const boss = self.role === 'BOSS'
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const personId = Number(params.get('assigneeId'))
  const assigneeId = boss ? Number.isSafeInteger(personId) && personId > 0 ? personId : undefined : self.userId
  const view = order.find(group => group === params.get('view'))
  const list = useQuery(tasksQuery(scope, { assigneeId, view }))
  const all = useQuery({ ...tasksQuery(scope, {}), enabled: boss })
  const roster = useQuery({ queryKey: teamKeys.members(scope), queryFn: ({ signal }) => getMembers(signal), enabled: boss, gcTime: 0, retry: false })
  const people = roster.isSuccess ? [...roster.data.members, ...(roster.data.candidates ?? [])] : [self]
  const filters = new Map(people.map(p => [p.userId, p.fullName]))
  if (boss && all.isSuccess) for (const t of all.data.tasks) filters.set(t.assigneeId, t.assigneeName)
  const [editor, setEditor] = useState<Task | 'new' | null>(null)
  const [stop, setStop] = useState<Task | null>(null)
  const update = useMutation({
    mutationFn: ({ id, action }: { id: number; action: TaskAction }) => changeTask(id, action),
    onSettled: () => { setStop(null); return client.invalidateQueries({ queryKey: teamKeys.root(scope) }) },
  })
  function filter(name: string, value?: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (value) next.set(name, value)
      else next.delete(name)
      return next
    })
  }
  return <section className="team-page">
    <header className="team-heading"><h1>Việc</h1><RoomsButton aria-haspopup="dialog" onClick={() => setEditor('new')}><StaffIcon name="add" />Giao việc</RoomsButton></header>
    <div className="team-surface team-tasks">
      <div className="team-filters">
        <div className="team-switch" role="group" aria-label="Lọc theo hạn">
          <FilterChip selected={!view} onClick={() => filter('view')}>Tất cả</FilterChip>
          {order.map(g => <FilterChip key={g} selected={view === g} onClick={() => filter('view', g)}>{groups[g]}</FilterChip>)}
        </div>
        {boss && <SelectField label="Người nhận việc" name="assigneeFilter" value={assigneeId ?? ''} onChange={e => filter('assigneeId', e.target.value)}>
          <option value="">Mọi người</option>{Array.from(filters, ([id, name]) => <option key={id} value={id}>{name}</option>)}
        </SelectField>}
      </div>
      <FormError>{list.error?.message ?? roster.error?.message ?? update.error?.message}</FormError>
      {list.isPending && <Spinner block label="Đang tải công việc" />}
      {list.isError && <RoomsButton variant="outline" onClick={() => void list.refetch()}>Tải lại công việc</RoomsButton>}
      {list.isSuccess && (view ? [view] : order).map(group => {
        const rows = list.data.tasks.filter(task => task.group === group)
        return <section key={group} className="team-task-section" aria-label={groups[group]}>
          <h2>{groups[group]} <span>{rows.length}</span></h2>
          {rows.length === 0 ? <p className="team-muted">Chưa có việc.</p> : <ul className="team-task-list">{rows.map(task =>
            <li className="team-task" key={task.id} data-done={task.doneToday || undefined}>
              <div className="team-task-info"><h3>{task.title}</h3>
                <p>{[task.assigneeName, task.buildingCode, task.repeat === 'DAILY' ? 'Hằng ngày' : 'Một lần',
                  task.dueDate ? `Hạn ${formatDate(task.dueDate)}` : 'Không có hạn'].filter(Boolean).join(' · ')}</p></div>
              {task.doneToday && <StatusBadge>Đã xong</StatusBadge>}
              <div className="team-actions">
                {task.publicInquiryId && <Link to={`/ql/yeu-cau?tab=public&inquiryId=${task.publicInquiryId}`}>Mở yêu cầu #{task.publicInquiryId}</Link>}
                {task.canDone && <RoomsButton variant={task.doneToday ? 'outline' : 'sand'} disabled={update.isPending}
                  onClick={() => update.mutate({ id: task.id, action: task.doneToday ? 'undone' : 'done' })}>{task.doneToday ? 'Hoàn tác' : 'Xong'}</RoomsButton>}
                {task.canEdit && <><RoomsButton variant="outline" disabled={update.isPending} onClick={() => setEditor(task)}>Sửa</RoomsButton>
                  <RoomsButton variant="outline" disabled={update.isPending} onClick={() => setStop(task)}>Dừng</RoomsButton></>}
              </div>
            </li>)}</ul>}
        </section>
      })}
    </div>
    {editor && <TaskEditor key={editor === 'new' ? 'new' : editor.id} task={editor === 'new' ? undefined : editor}
      {...{ people, self, scope }} onClose={() => setEditor(null)} />}
    {stop && <ConfirmDialog open title="Dừng việc?" description={stop.title} confirmLabel="Dừng việc" pending={update.isPending}
      onClose={() => { if (!update.isPending) setStop(null) }} onConfirm={() => update.mutate({ id: stop.id, action: 'stop' })} />}
  </section>
}
