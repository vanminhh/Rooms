import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge, TextField } from '../../components'
import { buildingIdQuery } from '../../features/buildings/api'
import { useBuildingSelection, type BuildingSelection } from '../../features/buildings/building-selection'
import { SelectField } from '../../features/buildings/fields'
import { listInvoices } from '../../features/invoices/api'
import { invoiceLabel, invoiceTypeLabels } from '../../features/invoices/status'
import type { InvoiceSummary, InvoiceType } from '../../features/invoices/types'
import { formatDate, formatMoney } from '../../shared/formatters'
import { invoiceStatusLabels, type InvoiceStatus } from '../../shared/status-labels'
import '../../features/invoices/invoices.css'

export function InvoiceRow({ invoice }: { invoice: InvoiceSummary }) {
  const tr = useStaffText()
  const status = invoiceLabel(invoice)
  return <ElevatedCard className="invoices-card invoice-summary-card">
    <div className="invoices-card-head">
      <h3><Link to={`/ql/hoa-don/${invoice.id}`}>{invoice.code} · {tr(invoiceTypeLabels[invoice.type])}</Link></h3>
      <StatusBadge tone={status.tone}>{tr(status.label)}</StatusBadge>
    </div>
    <dl className="invoices-facts">
      <div><dt>{tr("Phòng")}</dt><dd>{invoice.contract.building.code} · {invoice.contract.room.code} · {invoice.contract.building.name}</dd></div>
      <div><dt>{tr("Người thuê")}</dt><dd>{invoice.contract.tenant?.fullName ?? '—'}</dd></div>
      <div><dt>{tr("Kỳ")}</dt><dd>{invoice.periodStart && invoice.periodEnd
        ? <><time dateTime={invoice.periodStart}>{formatDate(invoice.periodStart)}</time>–<wbr /><time dateTime={invoice.periodEnd}>{formatDate(invoice.periodEnd)}</time></>
        : '—'}</dd></div>
      <div><dt>{tr("Hạn thanh toán")}</dt><dd>{invoice.dueDate ? formatDate(invoice.dueDate) : '—'}</dd></div>
      <div><dt>{tr("Tổng tiền")}</dt><dd className="invoice-summary-amount">{formatMoney(invoice.total)}</dd></div>
    </dl>
  </ElevatedCard>
}

// "Quá hạn" is a filter on the BE's derived flag, not a stored status (D-40).
type StatusFilter = InvoiceStatus | 'OVERDUE' | ''

function readStatus(params: URLSearchParams): StatusFilter {
  if (params.get('overdue') === 'true') return 'OVERDUE'
  const value = params.get('status')
  return value && Object.hasOwn(invoiceStatusLabels, value) ? value as InvoiceStatus : ''
}

function InvoiceList({ selection, scope }: { selection: BuildingSelection; scope: string }) {
  const tr = useStaffText()
  const [params, setParams] = useSearchParams()
  const status = readStatus(params)
  const [type, setType] = useState<InvoiceType | ''>('')
  const [periodDraft, setPeriodDraft] = useState('')
  const [period, setPeriod] = useState('')
  const [pagination, setPagination] = useState({ status, page: 1 })
  const page = pagination.status === status ? pagination.page : 1
  function setPage(page: number) { setPagination({ status, page }) }
  function changeStatus(value: StatusFilter) {
    const next = new URLSearchParams(params)
    next.delete('overdue')
    next.delete('status')
    if (value === 'OVERDUE') next.set('overdue', 'true')
    else if (value) next.set('status', value)
    setPagination({ status: value, page: 1 })
    setParams(next)
  }
  const filters = { status, type, period }
  const query = useQuery({
    queryKey: ['invoices', 'list', scope, selection, filters, page],
    queryFn: () => listInvoices({ buildingId: buildingIdQuery(selection), page, limit: 20, type: type || undefined, period: period || undefined,
      ...(status === 'OVERDUE' ? { overdue: true } : { status: status || undefined }) }),
  })
  return <>
    <form className="invoices-toolbar" onSubmit={event => { event.preventDefault(); setPeriod(periodDraft.trim()); setPage(1) }}>
      <SelectField label={tr("Trạng thái")} value={status} onChange={event => changeStatus(event.target.value as StatusFilter)}>
        <option value="">{tr("Tất cả trạng thái")}</option>
        {(Object.keys(invoiceStatusLabels) as InvoiceStatus[]).map(value => <option key={value} value={value}>{tr(invoiceStatusLabels[value])}</option>)}
        <option value="OVERDUE">{tr("Quá hạn")}</option>
      </SelectField>
      <SelectField label={tr("Loại hóa đơn")} value={type} onChange={event => { setType(event.target.value as InvoiceType | ''); setPage(1) }}>
        <option value="">{tr("Tất cả loại")}</option>
        {(Object.keys(invoiceTypeLabels) as InvoiceType[]).map(value => <option key={value} value={value}>{tr(invoiceTypeLabels[value])}</option>)}
      </SelectField>
      <TextField label={tr("Kỳ (YYYY-MM)")} name="period" placeholder="2026-11" value={periodDraft} onChange={event => setPeriodDraft(event.target.value)} />
      <RoomsButton type="submit">{tr("Lọc")}</RoomsButton>
    </form>
    {query.isPending && <Spinner block label={tr("Đang tải hóa đơn")} />}
    {query.isError && <div className="invoices-state"><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></div>}
    {query.isSuccess && query.data.data.length === 0 && <ElevatedCard className="billing-empty"><p>{tr("Không có hóa đơn phù hợp.")}</p></ElevatedCard>}
    {query.isSuccess && query.data.data.length > 0 && <div className="invoices-list">{query.data.data.map(invoice => <InvoiceRow key={invoice.id} invoice={invoice} />)}</div>}
    {query.isSuccess && (page > 1 || query.data.meta.total > query.data.meta.limit) && <nav className="invoices-actions" aria-label={tr("Phân trang hóa đơn")}>
      <RoomsButton type="button" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
      <span>{tr("Trang")} {page}</span>
      <RoomsButton type="button" variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
    </nav>}
  </>
}

// BE-P4-18 · UI-02, API-02, API-08.
export function InvoicesPage() {
  const tr = useStaffText()
  const { selectedBuildingId } = useBuildingSelection()
  const { user } = useAuth()
  const scope = authScopeKey(user)
  return <>
    <SectionHeading>{tr("Hóa đơn")}</SectionHeading>
    <InvoiceList key={`${scope}:${selectedBuildingId}`} selection={selectedBuildingId} scope={scope} />
  </>
}
