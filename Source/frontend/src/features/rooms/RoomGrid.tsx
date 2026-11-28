import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { formatMoney } from '../../shared/formatters'
import { derivedApprovalLabels, roomStatusLabels } from '../../shared/status-labels'
import type { MeBuilding } from '../auth/api'
import type { BuildingSelection } from '../buildings/building-selection'
import { listRooms } from './api'
import type { RoomGridItem } from './api'
import { RoomInspector } from './RoomInspector'

const PAGE_SIZE = 20

// Preserve the API's descending floor order within each building on the current page.
function groupRooms(rooms: RoomGridItem[], by: 'floor' | 'buildingId') {
  const groups = new Map<number, RoomGridItem[]>()
  for (const room of rooms) {
    const group = groups.get(room[by])
    if (group) group.push(room)
    else groups.set(room[by], [room])
  }
  return [...groups]
}

function RoomFloors({ rooms, heading: Heading, selectedId, onSelect }: {
  rooms: RoomGridItem[]; heading: 'h3' | 'h4'; selectedId: number | null; onSelect(id: number): void
}) {
  const tr = useStaffText()
  return groupRooms(rooms, 'floor').map(([floor, floorRooms]) => <section key={floor} className="staff-room-floor" aria-label={`${tr("Tầng ")}${floor}`}>
    <Heading>{tr("Tầng")} {floor}</Heading>
    <div className="staff-room-cards">
      {floorRooms.map(room => {
        const status = roomStatusLabels[room.status]
        return <button key={room.id} type="button"
          className={`staff-room-card staff-room-card--${status.tone}${room.id === selectedId ? ' is-selected' : ''}${room.isActive ? '' : ' is-locked'}`}
          aria-pressed={room.id === selectedId}
          onClick={() => onSelect(room.id)}>
          <span className="staff-room-card-head">
            <span className="staff-room-code">{room.code}</span>
            <StatusBadge tone={status.tone}>{tr(status.label)}</StatusBadge>
          </span>
          {room.occupancy && <span className="staff-room-renter">
            <span className="staff-room-renter-name">{room.occupancy.signerName ?? tr('Chưa có người đứng hợp đồng')}</span>
            {room.occupancy.signerPhone && <span>{room.occupancy.signerPhone}</span>}
            <span>{room.occupancy.occupantCount}/{room.maxOccupants} {tr("người")}</span>
          </span>}
          <strong className="staff-room-price">{room.price === null ? tr('Chưa có giá') : formatMoney(room.price)}</strong>
          {!room.isActive && <span className="staff-room-extra">{tr("Đã khóa")}</span>}
          {room.pendingProposal?.expired && <span className="staff-room-extra">{tr("Đề xuất giá:")} {tr(derivedApprovalLabels.expired)}</span>}
        </button>
      })}
    </div>
  </section>)
}

// Floor grid of rooms with derived status (ROOM-05, UI-03). A null selection (manager with no pick) sends no buildingId (Q-FE8A-4).
export function RoomGrid({ selection, buildings = [], includeInactive }: {
  selection: BuildingSelection; buildings?: MeBuilding[]; includeInactive?: boolean
}) {
  const tr = useStaffText()
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const query = useQuery({
    queryKey: ['rooms', 'list', selection, includeInactive, page],
    queryFn: () => listRooms({ buildingId: selection, includeInactive, page, limit: PAGE_SIZE, sort: '-floor' }),
  })
  const selected = query.data?.data.find(room => room.id === selectedId)
  const meta = query.data?.meta
  const multipleBuildings = typeof selection !== 'number'
  function buildingLabel(id: number) {
    const building = buildings.find(item => item.id === id)
    return building ? `${building.code} · ${building.name}` : `${tr("Tòa #")}${id}`
  }

  return <>
    {query.isPending && <Spinner block label={tr("Đang tải danh sách phòng")} />}
    {query.isError && <div className="staff-room-state">
      <FormError>{query.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton>
    </div>}
    {query.isSuccess && query.data.data.length === 0 && <p className="rooms-empty">
      {typeof selection === 'number' ? tr('Chưa có phòng nào ở tòa này. Bấm “Thêm phòng” để tạo phòng đầu tiên.') : tr('Chưa có phòng nào trong phạm vi của bạn.')}
    </p>}
    {query.isSuccess && query.data.data.length > 0 && <>
      <div className="staff-room-layout">
        <div className="staff-room-floors">
          {multipleBuildings ? groupRooms(query.data.data, 'buildingId').map(([id, rooms]) => {
            const label = buildingLabel(id)
            return <section key={id} className="staff-room-building" aria-label={label}>
              <h3>{label}</h3>
              <RoomFloors rooms={rooms} heading="h4" selectedId={selectedId} onSelect={setSelectedId} />
            </section>
          }) : <RoomFloors rooms={query.data.data} heading="h3" selectedId={selectedId} onSelect={setSelectedId} />}
        </div>
        <div className="staff-room-side">
          {selected
            ? <RoomInspector key={selected.id} room={selected} buildingLabel={multipleBuildings ? buildingLabel(selected.buildingId) : undefined} />
            : <p className="rooms-empty">{tr("Chọn một phòng trong lưới để xem và sửa.")}</p>}
        </div>
      </div>
      {meta && (page > 1 || meta.total > meta.limit) && <nav className="staff-room-pager" aria-label={tr("Phân trang phòng")}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
        <span>{tr("Trang")} {page}/{Math.max(1, Math.ceil(meta.total / meta.limit))}</span>
        <RoomsButton variant="outline" disabled={page * meta.limit >= meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
      </nav>}
    </>}
  </>
}
