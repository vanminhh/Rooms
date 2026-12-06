import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge, TextField } from '../../components'
import { SelectField } from '../../features/buildings/fields'
import { lookupVehicles } from '../../features/contracts/api'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { formatDate } from '../../shared/formatters'
import { useI18n } from '../../shared/i18n'
import '../../features/contracts/contracts.css'

export function VehiclesPage() {
  const { user } = useAuth()
  return <VehicleLookup key={authScopeKey(user)} scope={authScopeKey(user)} />
}

function VehicleLookup({ scope }: { scope: string }) {
  const tr = useStaffText()
  const { t } = useI18n()
  const [draft, setDraft] = useState('')
  const [plate, setPlate] = useState('')
  const [active, setActive] = useState('true')
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['vehicles', 'lookup', scope, plate, active, page],
    queryFn: () => lookupVehicles({ plate: plate || undefined, isActive: active === 'true', page, limit: 20 }) })
  return <>
    <SectionHeading description={tr("Tra cứu thông tin phương tiện đã đăng ký theo biển số hoặc trạng thái gửi xe.")}>{tr("Tra cứu xe")}</SectionHeading>
    <form className="contracts-toolbar tenant-filters vehicle-filters" onSubmit={event => { event.preventDefault(); setPlate(draft.trim()); setPage(1) }}>
      <TextField name="plate" type="search" label={tr("Biển số hoặc một phần biển số")} placeholder={tr("Ví dụ: 29B1, 12345")} value={draft} onChange={event => setDraft(event.target.value)} />
      <SelectField label={tr("Trạng thái gửi xe")} value={active} onChange={event => { setActive(event.target.value); setPage(1) }}>
        <option value="true">{tr("Đang gửi")}</option><option value="false">{tr("Đã ngừng gửi")}</option>
      </SelectField><RoomsButton type="submit"><StaffIcon name="search" />{tr("Tra cứu")}</RoomsButton>
    </form>
    {query.isPending && <Spinner block label={tr("Đang tra cứu xe")} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></>}
    {query.isSuccess && query.data.data.length === 0 && <ElevatedCard><p>{tr("Không tìm thấy xe phù hợp.")}</p></ElevatedCard>}
    <div className="contracts-list">{query.data?.data.map(vehicle => <ElevatedCard key={vehicle.id} className="contracts-card vehicle-card">
      <header><h3>{vehicle.plate} · {t(`contracts.vehicle.${vehicle.type}`)}</h3>
        <StatusBadge tone={vehicle.isActive ? 'available' : 'maintenance'}>{t(vehicle.isActive ? 'contracts.vehicleActive' : 'contracts.vehicleStopped')}</StatusBadge></header>
      <dl className="vehicle-facts">
        <div><dt>{tr("Ngày đăng ký / ngừng gửi")}</dt><dd>{t('contracts.vehicleDates', { from: formatDate(vehicle.registeredAt), to: vehicle.removedAt ? formatDate(vehicle.removedAt) : '—' })}</dd></div>
        <div><dt>{tr("Tòa và phòng")}</dt><dd>{vehicle.contract.building.name} · {tr("Phòng")} {vehicle.contract.room.code}</dd></div>
        <div><dt>{tr("Chủ xe / Người thuê")}</dt><dd>{vehicle.contract.tenant.fullName} · {vehicle.contract.tenant.phone}</dd></div>
        <div><dt>{tr("Mã hợp đồng")}</dt><dd><Link to={`/ql/hop-dong/${vehicle.contract.id}`}>{vehicle.contract.code}</Link></dd></div>
      </dl>
    </ElevatedCard>)}</div>
    {query.isSuccess && (page > 1 || query.data.meta.total > query.data.meta.limit) && <nav className="contracts-actions" aria-label={tr("Phân trang xe")}>
      <RoomsButton disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton><span>{tr("Trang")} {page}</span>
      <RoomsButton disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
    </nav>}
  </>
}
