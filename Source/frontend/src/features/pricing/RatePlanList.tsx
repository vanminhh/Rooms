import { staffText, useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge } from '../../components'
import { formatDate, formatMoney } from '../../shared/formatters'
import { approvalStatusLabels, derivedApprovalLabels } from '../../shared/status-labels'
import { listServices } from '../buildings/api'
import { useAuth } from '../../app/auth-context'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { serviceBillingUnits, serviceUnitLabels } from '../buildings/labels'
import { SelectField } from '../buildings/fields'
import { allPages } from '../../shared/api'
import type { ServiceView } from '../buildings/api'
import { listRatePlans } from './api'
import type { RateKind, RatePlanView, RateTierView } from './api'
import { groupRatePlans, rateKindLabels, tierRangeLabel, todayHanoi, waterUnitLabel } from './labels'
import { RatePlanForm } from './RatePlanForm'
import { useBuildingWaterMode } from './water-mode'
import './pricing.css'

export function RatePlanList({ buildingId }: { buildingId: number }) {
  const tr = useStaffText()
  const { user } = useAuth()
  const changeTitle = tr(user?.role === 'BOSS' ? 'Thay đổi đơn giá' : 'Đề xuất thay đổi đơn giá')
  const building = user?.buildings?.find(item => item.id === buildingId)
  const [editing, setEditing] = useState<string | null>(null)
  const [target, setTarget] = useState('ELECTRIC')
  const servicesQuery = useQuery({
    queryKey: ['services', 'property-rates', buildingId],
    queryFn: () => allPages(page => listServices({ buildingId, page, limit: 100 })),
  })
  const services = servicesQuery.data ?? []
  const categories: { key: string; kind: RateKind; title: string; service?: ServiceView }[] = [
    { key: 'ELECTRIC', kind: 'ELECTRIC', title: tr(rateKindLabels.ELECTRIC) },
    { key: 'WATER', kind: 'WATER', title: tr(rateKindLabels.WATER) },
    ...services.map(service => ({ key: String(service.id), kind: 'SERVICE' as const, title: service.name, service })),
  ]
  return <>
    <header className="property-section-head">
      <div><div className="building-card-heading"><SectionHeading>{tr('Đơn giá dịch vụ')}</SectionHeading>
        {building && <small className="property-chip">{building.code} · {building.name}</small>}</div>
        <p className="pricing-hint">{tr('Đơn giá điện, nước và dịch vụ của tòa nhà.')}</p></div>
      <RoomsButton className="property-add" onClick={() => { setTarget('ELECTRIC'); setEditing('choose') }}>{changeTitle}</RoomsButton>
    </header>
    {editing === 'choose' && <EditDialog title={changeTitle} closeLabel={tr('Đóng biểu mẫu')} onClose={() => setEditing(null)}>
      <div className="property-rate-picker"><SelectField label={tr('Hạng mục')} value={target} onChange={event => setTarget(event.target.value)}>
        {categories.filter(item => item.service?.isActive !== false).map(item => <option key={item.key} value={item.key}>{item.title}</option>)}
      </SelectField><RoomsButton onClick={() => setEditing(target)}>{tr('Tiếp tục')}</RoomsButton></div>
    </EditDialog>}
    <div className="property-rate-board">
      <header><strong>{tr('Bảng đơn giá hiện hành')}</strong>{servicesQuery.isSuccess && <small>{categories.length} {tr('hạng mục')}</small>}</header>
      {categories.map(item => <RatePlanSection key={item.key} buildingId={buildingId} kind={item.kind}
        title={item.title} service={item.service} services={services} editing={editing === item.key}
        open={() => setEditing(item.key)} close={() => setEditing(null)} />)}
      {servicesQuery.isPending && <Spinner block label={tr('Đang xử lý')} />}
      {servicesQuery.isError && <div className="pricing-state"><FormError>{servicesQuery.error.message}</FormError>
        <RoomsButton variant="sand" onClick={() => void servicesQuery.refetch()}>{tr('Thử lại')}</RoomsButton></div>}
    </div>
  </>
}

function RatePlanSection({ buildingId, kind, title, service, services, editing, open, close }: {
  buildingId: number; kind: RateKind; title: string; service?: ServiceView; services: ServiceView[]
  editing: boolean; open(): void; close(): void
}) {
  const tr = useStaffText()
  const { user } = useAuth()
  const plans = useQuery({
    queryKey: ['rate-plans', 'property-rates', buildingId, kind],
    queryFn: () => allPages(page => listRatePlans({ buildingId, kind, page, limit: 100, sort: '-createdAt' })),
  })
  const waterMode = useBuildingWaterMode(buildingId)
  const unit = waterUnitLabel(waterMode)
  const rows = (plans.data ?? []).filter(row => row.serviceId === (service?.id ?? null))
  const groups = groupRatePlans(rows, todayHanoi())
  const tiers = groups.current?.tiers ?? []
  const suffix = service ? tr(serviceBillingUnits[service.unit])
    : kind === 'ELECTRIC' ? '/ kWh' : waterMode === 'PER_M3' ? '/ m³' : waterMode === 'PER_PERSON' ? tr('/ người / kỳ') : ''
  const sectionName = service ? tr('Dịch vụ · ') + title : title
  return <section className="property-rate-row" aria-label={sectionName}>
    <div className="property-rate-line">
      <span className="property-rate-icon"><StaffIcon name={kind === 'ELECTRIC' ? 'electric' : kind === 'WATER' ? 'water' : 'tag'} /></span>
      <div className="property-rate-name"><strong>{service ? title : tr(kind === 'ELECTRIC' ? 'Tiền điện' : 'Tiền nước')}</strong>
        <small>{service ? tr(serviceUnitLabels[service.unit]) : kind === 'ELECTRIC' ? tr('Theo công tơ') : unit}</small></div>
      <strong className="property-rate-value">{tiers.length > 1 ? tiers.length + tr(' bậc') : tiers[0] ? formatMoney(tiers[0].unitPrice) + ' ' + suffix : '—'}</strong>
      {plans.isSuccess && <StatusBadge tone={!service || service.isActive ? groups.current ? 'available' : 'reserved' : 'maintenance'}>
        {tr(service?.isActive === false ? 'Đã khóa' : groups.current ? 'Đang áp dụng' : 'Chưa có giá')}</StatusBadge>}
      {service?.isActive !== false && <RoomsButton variant="outline" onClick={open}>{tr('Sửa')}</RoomsButton>}
    </div>
    {plans.isPending && <Spinner block label={tr('Đang xử lý')} />}
    {plans.isError && <div className="pricing-state"><FormError>{plans.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void plans.refetch()}>{tr('Thử lại')}</RoomsButton></div>}
    {plans.isSuccess && !rows.length && <small className="property-rate-empty">{tr('Chưa có biểu giá nào cho tòa này')}</small>}
    {rows.length > 0 && <details className="property-rate-history"><summary>{tr('Chi tiết biểu giá')}</summary>
      {groups.current && <PlanGroup title={tr('Đang áp dụng')} plans={[groups.current]} kind={kind} unit={unit} />}
      {groups.upcoming.length > 0 && <PlanGroup title={tr('Sắp áp dụng')} plans={groups.upcoming} kind={kind} unit={unit} />}
      {groups.history.length > 0 && <PlanGroup title={tr('Lịch sử đơn giá')} plans={groups.history} kind={kind} unit={unit} />}
    </details>}
    {editing && <EditDialog title={tr(user?.role === 'BOSS' ? 'Sửa đơn giá' : 'Đề xuất đơn giá') + ' · ' + title} closeLabel={tr('Đóng biểu mẫu')} onClose={close}>
      {plans.isSuccess && <RatePlanForm buildingId={buildingId} kind={kind} serviceId={service?.id} services={services}
        prefillTiers={groups.current?.tiers} onSaved={close} onCancel={close} />}
      {plans.isPending && <Spinner block label={tr('Đang xử lý')} />}
      {plans.isError && <><FormError>{plans.error.message}</FormError><RoomsButton variant="outline" onClick={() => void plans.refetch()}>{tr('Thử lại')}</RoomsButton></>}
    </EditDialog>}
  </section>
}

function PlanGroup({ title, plans, kind, unit }: { title: string; plans: RatePlanView[]; kind: RateKind; unit: string }) {
  const tr = useStaffText()
  return <div className="pricing-group">
    <h3>{title}</h3>
    <ul className="pricing-list">
      {plans.map(plan => <li key={plan.id} className="pricing-plan">
        <p className="pricing-plan-title">{tr("Áp dụng từ")} {formatDate(plan.effectiveFrom)}</p>
        <p className="pricing-plan-meta">{tr(plan.expired ? derivedApprovalLabels.expired : approvalStatusLabels[plan.status])}</p>
        <ul className="pricing-tiers">
          {plan.tiers.map((tier, index) => <li key={tier.tierNo}>{tierLabel(kind, plan.tiers, index, unit)}: {formatMoney(tier.unitPrice)}</li>)}
        </ul>
      </li>)}
    </ul>
  </div>
}

function tierLabel(kind: RateKind, tiers: RateTierView[], index: number, unit: string): string {
  if (kind === 'ELECTRIC') return tierRangeLabel(tiers, index)
  return kind === 'WATER' ? `${staffText("Đơn giá nước (")}${unit})` : staffText('Đơn giá')
}
