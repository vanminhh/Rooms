import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, Spinner } from '../../components'
import { chatInitials } from '../public/staff-chat-display'
import { changeMember, getContacts, getMembers, teamKeys, type TeamPerson } from './team-api'
import { TEAM_REFRESH_MS } from './use-team-workspace'

export function TeamMembersDialog({ scope, userId, inGroup, manage, onOpenPerson, onClose }: {
  scope: string; userId: number; inGroup: boolean; manage: boolean; onOpenPerson?: (peerId: number) => void; onClose: () => void
}) {
  const client = useQueryClient()
  const [remove, setRemove] = useState<TeamPerson | null>(null)
  const roster = useQuery({ queryKey: teamKeys.members(scope), queryFn: ({ signal }) => getMembers(signal),
    enabled: inGroup, gcTime: 0, retry: false, refetchInterval: TEAM_REFRESH_MS })
  const showContacts = !manage && !!onOpenPerson
  const directory = useQuery({ queryKey: teamKeys.contacts(scope), queryFn: ({ signal }) => getContacts(signal),
    enabled: showContacts, gcTime: 0, retry: false, refetchInterval: TEAM_REFRESH_MS })
  const groupIds = new Set(inGroup && roster.isSuccess ? roster.data.members.map(person => person.userId) : [])
  const otherStaff = directory.data?.contacts.filter(person => !groupIds.has(person.userId)) ?? []
  const change = useMutation({
    mutationFn: ({ userId, action }: { userId: number; action: 'add' | 'remove' }) => changeMember(userId, action),
    onSuccess: () => setRemove(null),
    onSettled: () => client.invalidateQueries({ queryKey: teamKeys.root(scope) }),
  })
  const row = (person: TeamPerson, candidate = false) => {
    const identity = <>
      <span className="team-initial" aria-hidden="true">{chatInitials(person.fullName)}</span>
      <span className="team-person-name"><strong>{person.fullName}</strong><small>{person.role === 'BOSS' ? 'Boss' : 'Quản lý'}</small></span>
    </>
    return <li key={person.userId} className="team-person">
      {!manage && onOpenPerson && person.userId !== userId
        ? <button type="button" className="team-person-link" aria-label={`Nhắn với ${person.fullName}`}
            onClick={() => onOpenPerson(person.userId)}>{identity}</button>
        : identity}
      {manage && person.role === 'MANAGER' && <RoomsButton variant="outline" disabled={change.isPending}
        aria-label={`${candidate ? 'Thêm' : 'Xóa'} ${person.fullName} ${candidate ? 'vào' : 'khỏi'} nhóm`}
        onClick={() => candidate ? change.mutate({ userId: person.userId, action: 'add' }) : setRemove(person)}>{candidate ? 'Thêm' : 'Xóa'}</RoomsButton>}
    </li>
  }
  return <EditDialog title={manage ? 'Quản lý thành viên' : 'Thành viên'} onClose={() => { if (!change.isPending) onClose() }}>
    {((inGroup && roster.isPending) || (showContacts && directory.isPending)) && <Spinner block label="Đang tải thành viên" />}
    <FormError>{(inGroup && roster.error?.message) || (showContacts && directory.error?.message) || change.error?.message}</FormError>
    {inGroup && roster.isSuccess && (remove ? <div className="team-form">
      <p>Xóa <strong>{remove.fullName}</strong> khỏi Nhóm Rooms?</p>
      <div className="team-actions"><RoomsButton disabled={change.isPending} onClick={() => change.mutate({ userId: remove.userId, action: 'remove' })}>Xóa khỏi nhóm</RoomsButton>
        <RoomsButton variant="outline" disabled={change.isPending} onClick={() => setRemove(null)}>Hủy</RoomsButton></div>
    </div> : <>
      <h3>Trong nhóm ({roster.data.members.length})</h3>
      <ul className="team-roster">{roster.data.members.map(person => row(person))}</ul>
      {manage && roster.data.candidates && <><h3>Quản lý có thể thêm</h3>
        {roster.data.candidates.length ? <ul className="team-roster">{roster.data.candidates.map(person => row(person, true))}</ul> : <p className="team-muted">Tất cả quản lý đang hoạt động đã ở trong nhóm.</p>}</>}
    </>)}
    {showContacts && directory.isSuccess && (!inGroup || !roster.isPending) && (otherStaff.length > 0
      ? <><h3>{groupIds.size ? 'Nhân sự khác' : 'Nhân sự'}</h3><ul className="team-roster">{otherStaff.map(person => row(person))}</ul></>
      : !inGroup && <p className="team-muted">Chưa có nhân sự để nhắn riêng.</p>)}
  </EditDialog>
}
