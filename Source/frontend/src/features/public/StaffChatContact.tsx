import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { EditDialog, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { chatInitials } from './staff-chat-display'
import type { StaffConversationDetails } from './staff-chat'
import { getRoom } from '../rooms/api'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { formatDate, formatMoney } from '../../shared/formatters'
import { useStaffText } from '../../shared/i18n/staff'
import { staffChatVi as copy } from '../../shared/i18n/vi'
import { contractStatusLabels, contractStatusTones, roomStatusLabels } from '../../shared/status-labels'

function ChatRoomDialog({ roomId, title, scope, onClose }: { roomId: number; title: string; scope: string; onClose(): void }) {
  const tr = useStaffText()
  const room = useQuery({ queryKey: ['rooms', 'chat-detail', scope, roomId], queryFn: () => getRoom(roomId), gcTime: 0, retry: false })
  const data = room.isSuccess ? room.data : undefined
  const status = data && roomStatusLabels[data.status]
  return <EditDialog title={title} closeLabel={copy.close} onClose={onClose}>
    {room.isPending && <Spinner block label={tr('Đang tải thông tin phòng')} />}
    {room.isError && <><FormError>{room.error.message}</FormError><RoomsButton variant="outline" onClick={() => void room.refetch()}>{copy.retry}</RoomsButton></>}
    {data && <div className="staff-chat-room-detail">
      {data.images?.[0] && <img src={data.images[0].url} alt={copy.room(data.code)} />}
      {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
      <dl>
        <div><dt>{tr('Tầng')}</dt><dd>{data.floor}</dd></div>
        <div><dt>{tr('Diện tích')}</dt><dd>{data.areaM2.toLocaleString('vi-VN')} m²</dd></div>
        <div><dt>{tr('Số người tối đa')}</dt><dd>{data.maxOccupants}</dd></div>
        <div><dt>{tr('Giá thuê niêm yết')}</dt><dd>{data.price == null ? tr('Chưa có giá') : formatMoney(data.price)}</dd></div>
      </dl>
      {data.description && <p>{data.description}</p>}
    </div>}
  </EditDialog>
}

export function StaffChatContact({ thread, scope, back }: { thread: StaffConversationDetails; scope: string; back?: ReactNode }) {
  const [openRoomId, setOpenRoomId] = useState<number | null>(null)
  const { buildingId, buildingName, roomCode, tenantName, contract } = thread
  const location = buildingId === null ? '' : [roomCode && copy.room(roomCode), buildingName].filter(Boolean).join(' · ')
  const detail = [contract && copy.leaseTerm(contract.termMonths, formatDate(contract.endDate)), buildingId === null && copy.direct].filter(Boolean).join(' · ')
  return <header className="staff-chat-contact">
    {back}
    <span className="staff-chat-avatar" aria-hidden="true">{chatInitials(tenantName)}</span>
    <div className="staff-chat-contact-text">
      <div className="staff-chat-contact-title"><h2>{[tenantName, location].filter(Boolean).join(' · ')}</h2>
        {contract ? <StatusBadge tone={contractStatusTones[contract.status]}>{contract.status === 'ACTIVE' ? roomStatusLabels['Đang thuê'].label : contractStatusLabels.HOLD}</StatusBadge>
          : !thread.canChat && <StatusBadge tone="maintenance">{copy.readOnly}</StatusBadge>}
      </div>
      {detail && <p>{detail}</p>}
    </div>
    {contract && <div className="staff-chat-contact-actions">
      <Link className="rooms-button rooms-button--outline" to={`/ql/hop-dong/${contract.id}`} target="_blank" rel="noopener" aria-label={copy.openContractTab} title={copy.openContract}><StaffIcon name="clipboard" /><span>{copy.openContract}</span></Link>
      <RoomsButton variant="outline" magnetic={false} aria-haspopup="dialog" title={copy.roomDetails} onClick={() => setOpenRoomId(contract.roomId)}><StaffIcon name="building" /><span>{copy.roomDetails}</span></RoomsButton>
    </div>}
    {contract && openRoomId === contract.roomId && <ChatRoomDialog roomId={contract.roomId} scope={scope} title={location || copy.roomDetails} onClose={() => setOpenRoomId(null)} />}
  </header>
}
