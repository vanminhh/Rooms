import { useStaffText } from '../../shared/i18n/staff'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { formatMoney } from '../../shared/formatters'
import { derivedApprovalLabels, roomStatusLabels } from '../../shared/status-labels'
import type { MeBuilding } from '../auth/api'
import type { BuildingSelection } from '../buildings/building-selection'
import { listRooms } from './api'
import type { RoomGridItem } from './api'
import { RoomInspector } from './RoomInspector'
import { groupRooms } from './group-rooms'
import { getOccupancy } from '../reports/api'

const PAGE_SIZE = 20

function BuildingSummary({ id, label, compact = false }: { id: number; label: string; compact?: boolean }) {
  const tr = useStaffText()
  const totals = useQuery({ queryKey: ['reports', 'occupancy', id], queryFn: () => getOccupancy(id) })
  const data = totals.data
  if (compact) return data?.vacant != null ? <small>{data.rooms} {tr('phòng hoạt động')} · {data.vacant} {tr('phòng trống')}</small> : null
  return <section className="room-building-summary" aria-label={tr('Tóm tắt tòa')}>
    <strong>{tr('Tóm tắt tòa')} · {label}</strong>
    {totals.isPending && <Spinner block label={tr('Đang xử lý')} />}
    {totals.isError && <><FormError>{totals.error.message}</FormError><RoomsButton variant="outline" onClick={() => void totals.refetch()}>{tr('Thử lại')}</RoomsButton></>}
    {data && <dl><div><dt>{tr('Phòng trống')}</dt><dd>{data.vacant ?? '—'}</dd></div>
      <div><dt>{tr('Đang thuê')}</dt><dd>{data.occupied ?? '—'}</dd></div></dl>}
  </section>
}

function RoomFloors({ rooms, partial, heading: Heading, selectedId, onSelect }: {
  rooms: RoomGridItem[]; partial: boolean; heading: 'h3' | 'h4'; selectedId: number | null; onSelect(id: number): void
}) {
  const tr = useStaffText()
  return groupRooms(rooms, 'floor').map(([floor, floorRooms]) => <section key={floor} className="staff-room-floor" aria-label={`${tr("Tầng ")}${floor}`}>
    <div className="room-floor-heading"><Heading>{tr("Tầng")} {floor}</Heading>
      <small>{floorRooms.length} {tr(partial ? 'phòng trên trang này' : 'phòng')}</small></div>
    <div className="staff-room-cards">
      {floorRooms.map(room => {
        const status = roomStatusLabels[room.status]
        return <button key={room.id} type="button"
          className={`staff-room-card staff-room-card--${status.tone}${room.id === selectedId ? ' is-selected' : ''}${room.isActive ? '' : ' is-locked'}`}
          aria-pressed={room.id === selectedId}
          onClick={() => onSelect(room.id)}>
          {room.preview?.imageUrl && <img className="staff-room-list-photo" src={room.preview.imageUrl} alt="" loading="lazy" />}
          <span className="staff-room-card-head">
            <span className="staff-room-code">{room.code}</span>
            <StatusBadge tone={status.tone}>{tr(status.label)}</StatusBadge>
          </span>
          <span className="staff-room-area">{room.areaM2} m²</span>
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
  const side = useRef<HTMLDivElement>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const query = useQuery({
    queryKey: ['rooms', 'list', selection, includeInactive, page],
    queryFn: () => listRooms({ buildingId: selection, includeInactive, page, limit: PAGE_SIZE, sort: '-floor' }),
  })
  const selected = query.data?.data.find(room => room.id === selectedId) ?? query.data?.data[0]
  const meta = query.data?.meta
  const multipleBuildings = typeof selection !== 'number'
  function buildingLabel(id: number) {
    const building = buildings.find(item => item.id === id)
    return building ? `${building.code} · ${building.name}` : `${tr("Tòa #")}${id}`
  }

  function selectRoom(id: number) {
    setSelectedId(id)
    const panel = side.current
    if (!panel) return
    if (window.getComputedStyle(panel).position === 'sticky') {
      panel.scrollTop = 0
      return
    }
    panel.focus({ preventScroll: true })
    panel.scrollIntoView?.({ block: 'start' })
  }

  return <>
    {query.isPending && <Spinner block label={tr("Đang tải danh sách phòng")} />}
    {query.isError && <div className="staff-room-state">
      <FormError>{query.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton>
    </div>}
    {query.isSuccess && query.data.meta.total === 0 && <p className="rooms-empty">
      {typeof selection === 'number' ? tr('Chưa có phòng nào ở tòa này. Bấm “Thêm phòng” để tạo phòng đầu tiên.') : tr('Chưa có phòng nào trong phạm vi của bạn.')}
    </p>}
    {query.isSuccess && query.data.data.length > 0 && <>
      <div className="staff-room-layout">
        <div className="staff-room-floors">
          {groupRooms(query.data.data, 'buildingId').map(([id, rooms]) => {
            const label = buildingLabel(id)
            return <section key={id} className="staff-room-building" aria-label={label}>
              <header className="room-building-heading">
                {multipleBuildings ? <h3>{label}</h3> : <h2>{label}</h2>}
                <BuildingSummary id={id} label={label} compact />
              </header>
              <RoomFloors rooms={rooms} partial={!!meta && meta.total > meta.limit} heading={multipleBuildings ? 'h4' : 'h3'} selectedId={selected?.id ?? null} onSelect={selectRoom} />
            </section>
          })}
        </div>
        <div className="staff-room-side" tabIndex={-1} ref={side}>
          {selected && <>
            <RoomInspector key={selected.id} room={selected} buildingLabel={buildingLabel(selected.buildingId)} />
            <BuildingSummary id={selected.buildingId} label={buildingLabel(selected.buildingId)} />
          </>}
        </div>
      </div>
    </>}
    {meta && (page > 1 || meta.total > meta.limit) && <nav className="staff-room-pager" aria-label={tr("Phân trang phòng")}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
        <span>{tr("Trang")} {page}/{Math.max(1, Math.ceil(meta.total / meta.limit))}</span>
        <RoomsButton variant="outline" disabled={page * meta.limit >= meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
    </nav>}
  </>
}
