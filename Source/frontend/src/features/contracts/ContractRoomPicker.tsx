import { StatusBadge } from '../../components'
import { formatMoney } from '../../shared/formatters'
import { useStaffText } from '../../shared/i18n/staff'
import { roomStatusLabels } from '../../shared/status-labels'
import type { RoomGridItem } from '../rooms/api'
import { groupRooms } from '../rooms/group-rooms'
import '../rooms/staff-rooms.css'

export function ContractRoomPicker({ rooms, selected, locked, onSelect }: {
  rooms: RoomGridItem[]; selected?: RoomGridItem; locked: boolean; onSelect(id: number): void
}) {
  const tr = useStaffText()
  return <details className="contract-room-picker" key={selected?.id ?? 0} open={!selected || undefined}>
    <summary>
      <span>{selected ? <>{selected.building?.name} · {tr('Phòng')} {selected.code} · {tr(selected.status)}</> : tr('Chọn phòng')}</span>
      {selected && <span>{tr('Đổi phòng')}</span>}
    </summary>
    {rooms.length === 0 && <p className="rooms-empty">{tr('Chưa có phòng nào trong phạm vi của bạn.')}</p>}
    {groupRooms(rooms, 'buildingId').map(([id, items]) => <section className="staff-room-building" key={id}>
      <h3>{items[0].building ? `${items[0].building.code} · ${items[0].building.name}` : `${tr('Tòa #')}${id}`}</h3>
      {groupRooms(items, 'floor').map(([floor, floorRooms]) => <div className="staff-room-floor" key={floor}>
        <h4>{tr('Tầng')} {floor}</h4>
        <div className="staff-room-cards">{floorRooms.map(room => {
          const status = roomStatusLabels[room.status]
          const reason = !room.isActive ? tr('Đã khóa') : room.building?.isActive === false ? tr('Tòa đã khóa')
            : room.status === 'Trống' && room.price !== null && !room.contractEligible ? tr('Chưa đủ điều kiện lập hợp đồng') : ''
          return <button type="button" key={room.id} aria-pressed={selected?.id === room.id}
            disabled={locked || !room.contractEligible} onClick={() => onSelect(room.id)}
            className={`staff-room-card staff-room-card--${status.tone}${selected?.id === room.id ? ' is-selected' : ''}`}>
            <span className="staff-room-card-head"><strong>{room.code}</strong><StatusBadge tone={status.tone}>{tr(status.label)}</StatusBadge></span>
            <span>{room.price === null ? tr('Chưa có giá được duyệt') : formatMoney(room.price)}</span>
            {reason && <span>{reason}</span>}
          </button>
        })}</div>
      </div>)}
    </section>)}
  </details>
}
