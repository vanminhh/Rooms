import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router'
import { Checkbox, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge } from '../../components'
import { useAuth } from '../../app/auth-context'
import { BuildingWizard } from '../../features/buildings/BuildingWizard'
import { getBuildingDeletionCleanups, listBuildings } from '../../features/buildings/api'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import type { BuildingSelection } from '../../features/buildings/building-selection'
import { managerText, waterModeLabels } from '../../features/buildings/labels'
import '../../features/buildings/buildings.css'

const PAGE_SIZE = 20

// Staff building list (BLD-07). Boss sees locked buildings on request; a manager never does (SCOPE-02).
export function BuildingsPage() {
  const { selectedBuildingId } = useBuildingSelection()
  return <BuildingList key={selectedBuildingId ?? 'none'} selectedBuildingId={selectedBuildingId} />
}

function BuildingList({ selectedBuildingId }: { selectedBuildingId: BuildingSelection }) {
  const tr = useStaffText()
  const { user, refreshMe } = useAuth()
  const isBoss = user?.role === 'BOSS'
  const location = useLocation()
  const deletionCode = (location.state as { deletedBuildingCode?: string } | null)?.deletedBuildingCode
  const cleanups = useQuery({ queryKey: ['buildings', 'deletion-cleanups'], queryFn: getBuildingDeletionCleanups,
    enabled: isBoss, refetchInterval: 60_000 })
  const [page, setPage] = useState(1)
  const [showLocked, setShowLocked] = useState(false)
  const [scopeError, setScopeError] = useState('')
  const [creating, setCreating] = useState(false)
  const includeInactive = isBoss && showLocked ? true : undefined
  // A null selection (manager with no pick yet) loads every building in scope; no buildingId is sent (Q-FE8A-4).
  const query = useQuery({
    queryKey: ['buildings', 'list', selectedBuildingId, includeInactive, page],
    queryFn: () => listBuildings({ buildingId: selectedBuildingId, includeInactive, page, limit: PAGE_SIZE }),
  })

  return <>
    <header className="property-section-head">
      <SectionHeading>{tr('Tòa nhà')}</SectionHeading>
      {isBoss && <div className="property-actions">
        <Checkbox label={tr('Hiện tòa đã lưu trữ')} checked={showLocked} onChange={event => { setShowLocked(event.target.checked); setPage(1) }} />
        <RoomsButton className="property-add" aria-haspopup="dialog" onClick={() => setCreating(true)}>{tr('Thêm tòa')}</RoomsButton>
      </div>}
    </header>
    {isBoss && creating && <BuildingWizard onClose={created => {
      setCreating(false)
      if (created) { setScopeError(''); void refreshMe().catch((error: Error) => setScopeError(error.message)) }
    }} />}

    {scopeError && <FormError>{scopeError}</FormError>}
    {deletionCode && <p role="status">{tr('Đã xóa tòa')} {deletionCode}.</p>}
    {isBoss && cleanups.isError && <div role="alert">
      <FormError>{tr('Không thể kiểm tra tình trạng dọn ảnh.')}</FormError>
      <RoomsButton variant="outline" onClick={() => void cleanups.refetch()}>{tr('Thử lại')}</RoomsButton>
    </div>}
    {isBoss && cleanups.data && cleanups.data.length > 0 && <div role="status">
      <p>{tr('Ảnh của các tòa đã xóa đang được dọn và kiểm tra lại:')} {cleanups.data.map(item => item.code).join(', ')}.</p>
      {cleanups.data.some(item => item.meterPhotoCount > 0) && <p>{tr('Một số ảnh chỉ số có thể cần kiểm tra thủ công nếu hệ thống không xác định được ảnh an toàn.')}</p>}
    </div>}
    {query.isPending && <Spinner block label={tr("Đang tải danh sách tòa")} />}
    {query.isError && <div className="buildings-state">
      <FormError>{query.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton>
    </div>}
    {query.isSuccess && query.data.meta.total === 0 && <p className="rooms-empty">
      {isBoss ? tr('Chưa có tòa nhà nào. Bấm “Thêm tòa” để tạo tòa đầu tiên.') : tr('Chưa có tòa nào trong phạm vi của bạn. Liên hệ Boss để được giao tòa.')}
    </p>}
    {query.isSuccess && query.data.data.length > 0 && <>
      <ul className="buildings-list">
        {query.data.data.map(building => <li key={building.id} className="buildings-item">
          <div>
            <div className="building-card-heading">
              <p className="buildings-item-title">{building.name} · {building.code}</p>
              <StatusBadge tone={building.isActive ? 'available' : 'maintenance'}>{tr(building.isActive ? 'Đang hoạt động' : 'Đã lưu trữ')}</StatusBadge>
            </div>
            <p className="buildings-item-meta">{[building.address, building.ward, building.district].filter(Boolean).join(', ')}</p>
            <p className="buildings-item-meta">{tr('Quản lý')} · {managerText(building.manager)} · {tr('Nước')} · {tr(waterModeLabels[building.waterMode])}
              {building.roomCount != null && <> · {building.roomCount} {tr('phòng')}</>}</p>
          </div>
          <Link className="buildings-link" to={`/ql/toa-nha/${building.id}`} aria-label={`${tr("Xem chi tiết ")}${building.name}`}>{tr("Xem chi tiết")}</Link>
        </li>)}
      </ul>
    </>}
    {query.isSuccess && (page > 1 || query.data.meta.total > query.data.meta.limit) && <nav className="buildings-pager" aria-label={tr("Phân trang tòa nhà")}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
        <span>{tr("Trang")} {page}/{Math.max(1, Math.ceil(query.data.meta.total / query.data.meta.limit))}</span>
        <RoomsButton variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
    </nav>}
  </>
}
