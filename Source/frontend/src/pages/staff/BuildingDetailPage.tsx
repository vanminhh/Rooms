import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { EditDialog, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge } from '../../components'
import { useAuth } from '../../app/auth-context'
import { BuildingForm, BuildingNotesForm } from '../../features/buildings/BuildingForm'
import { BuildingLockControl } from '../../features/buildings/BuildingLockControl'
import { BuildingDeleteControl } from '../../features/buildings/BuildingDeleteControl'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { listBuildings, type BuildingView } from '../../features/buildings/api'
import { getPublicFilters, publicQueryKeys } from '../../features/public/api'
import { labelOf } from '../../features/public/attributes'
import { managerText, waterModeLabels } from '../../features/buildings/labels'
import { ServicesPanel } from '../../features/buildings/ServicesPanel'
import { BuildingSettingsPanel } from '../../features/buildings/BuildingSettingsPanel'
import '../../features/buildings/buildings.css'

function BuildingEditor({ building, isBoss }: { building: BuildingView; isBoss: boolean }) {
  const tr = useStaffText()
  const { refreshMe } = useAuth()
  const [scopeError, setScopeError] = useState('')
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return <>
    <RoomsButton aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {tr('Sửa thông tin tòa')}
    </RoomsButton>
    {scopeError && <FormError>{scopeError}</FormError>}
    {open && <EditDialog closeLabel={tr("Đóng biểu mẫu")} title={`${tr("Sửa tòa ")}${building.code} · ${building.name}`} onClose={close}>
      {isBoss
        ? <BuildingForm key={building.id} building={building} onSaved={() => { close(); setScopeError(''); void refreshMe().catch((error: Error) => setScopeError(error.message)) }} onCancel={close} />
        : <BuildingNotesForm building={building} onSaved={close} onCancel={close} />}
    </EditDialog>}
  </>
}

// Staff building detail (BLD-02, BLD-03, BLD-06). There is no GET /buildings/:id in the API, so the page
// reads the building through the list filtered by id and takes the first row (Q5 CP-4).
export function BuildingDetailPage() {
  const tr = useStaffText()
  const { id } = useParams()
  const { user, refreshMe } = useAuth()
  const { selectedBuildingId, setSelectedBuildingId } = useBuildingSelection()
  const buildingId = Number(id)
  const validId = Number.isInteger(buildingId) && buildingId > 0
  const isBoss = user?.role === 'BOSS'
  // includeInactive is sent only for Boss: a manager asking for it gets 403 FORBIDDEN (API contract).
  const query = useQuery({
    queryKey: ['buildings', 'detail', buildingId, isBoss],
    queryFn: () => listBuildings({ buildingId, limit: 1, includeInactive: isBoss ? true : undefined }),
    enabled: validId,
  })
  const building = query.data?.data[0]
  const catalog = useQuery({ queryKey: publicQueryKeys.filters, queryFn: getPublicFilters })

  if (!validId || (query.isSuccess && !building)) {
    return <>
      <SectionHeading>{tr("Chi tiết tòa nhà")}</SectionHeading>
      <p className="rooms-empty">{tr("Không tìm thấy tòa nhà")}</p>
      <p><Link className="buildings-link" to="/ql/toa-nha">{tr("Quay lại danh sách tòa")}</Link></p>
    </>
  }
  if (!building) {
    return <>
      <SectionHeading>{tr("Chi tiết tòa nhà")}</SectionHeading>
      {query.isPending && <Spinner block label={tr("Đang tải tòa nhà")} />}
      {query.isError && <div className="buildings-state">
        <FormError>{query.error.message}</FormError>
        <RoomsButton variant="sand" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton>
      </div>}
    </>
  }

  return <>
    <header className="building-detail-header">
      <SectionHeading eyebrow={`${tr("Tòa ")}${building.code}`}>{building.name}</SectionHeading>
      <div className="building-detail-actions">
        <Link className="buildings-link building-detail-back" to="/ql/toa-nha"><span aria-hidden="true">← </span>{tr("Quay lại danh sách tòa")}</Link>
        <BuildingEditor key={building.id} building={building} isBoss={isBoss} />
        {isBoss && <>
          <BuildingLockControl building={building} onChanged={wasActive => {
            if (wasActive && selectedBuildingId === building.id) setSelectedBuildingId('all')
            void refreshMe().catch(() => undefined)
          }} />
          <div className="building-detail-delete"><BuildingDeleteControl building={building} /></div>
        </>}
      </div>
    </header>

    <div className="building-detail-grid">
      <div className="building-detail-main">
        <section className="building-detail-info">
          <header className="building-detail-card-head">
            <SectionHeading>{tr('Thông tin tòa nhà')}</SectionHeading>
            <StatusBadge tone={building.isActive ? 'available' : 'maintenance'}>{tr(building.isActive ? 'Đang hoạt động' : 'Đã lưu trữ')}</StatusBadge>
          </header>
          <dl className="buildings-facts building-detail-facts">
            <div className="building-detail-wide"><dt>{tr("Địa chỉ")}</dt><dd>{[building.address, building.ward, building.district].filter(Boolean).join(', ')}</dd></div>
            <div><dt>{tr("Cách tính nước")}</dt><dd>{tr(waterModeLabels[building.waterMode])}</dd></div>
            <div><dt>{tr("Số ngày thu")}</dt><dd>{building.dueDays} {tr("ngày")}</dd></div>
            <div><dt>{tr("Quản lý")}</dt><dd>{managerText(building.manager)}</dd></div>
            <div><dt>{tr("Lịch hẹn chưa xử lý")}</dt><dd>{building.pendingViewingCount}</dd></div>
            <div className="building-detail-wide"><dt>{tr("Tiện ích")}</dt><dd className="building-detail-amenities">{building.amenities.length > 0
              ? building.amenities.map(code => <span className="property-chip" key={code}>{labelOf(code, catalog.data?.amenities)}</span>)
              : tr('Chưa có')}</dd></div>
            {building.legacyAmenities.length > 0 && <div className="building-detail-wide"><dt>{tr("Tiện ích cũ (chưa chọn lại)")}</dt><dd>{building.legacyAmenities.join(', ')}</dd></div>}
            <div><dt>{tr('Số tầng')}</dt><dd>{building.floorCount ?? tr('Chưa nhập')}</dd></div>
            <div><dt>{tr('Số phòng dự kiến')}</dt><dd>{building.plannedRoomCount ?? tr('Chưa nhập')}</dd></div>
            <div><dt>{tr('Ghi chú nội bộ')}</dt><dd className="property-note">{building.internalNote || tr('Chưa nhập')}</dd></div>
            <div><dt>{tr("Mô tả")}</dt><dd>{building.description ?? tr('Chưa có mô tả')}</dd></div>
          </dl>
        </section>
        <ServicesPanel buildingId={building.id} canManage={isBoss} detail />
      </div>
      {isBoss && <aside className="building-detail-settings"><BuildingSettingsPanel buildingId={building.id} detail /></aside>}
    </div>
  </>
}
