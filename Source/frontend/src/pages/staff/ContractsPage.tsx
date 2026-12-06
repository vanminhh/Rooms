import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { ElevatedCard, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge, TextField } from '../../components'
import { useBuildingSelection, type BuildingSelection } from '../../features/buildings/building-selection'
import { SelectField } from '../../features/buildings/fields'
import { listContracts } from '../../features/contracts/api'
import { formatDate, formatMoney } from '../../shared/formatters'
import { contractStatusLabels, contractStatusTones, type ContractStatus } from '../../shared/status-labels'
import '../../features/contracts/contracts.css'

function ContractList({ selection, scope }: { selection: BuildingSelection; scope: string }) {
  const tr = useStaffText()
  const [status, setStatus] = useState<ContractStatus | ''>('')
  const [draft, setDraft] = useState('')
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['contracts', 'list', scope, selection, status, keyword, page],
    queryFn: () => listContracts({ buildingId: selection, status: status || undefined, q: keyword || undefined, page, limit: 20 }),
  })
  return <>
    <form className="contracts-toolbar tenant-filters" onSubmit={event => { event.preventDefault(); setKeyword(draft.trim()); setPage(1) }}>
      <TextField label={tr("Tìm kiếm")} placeholder={tr("Tên người thuê, số điện thoại hoặc mã phòng")} type="search" name="q" value={draft} onChange={event => setDraft(event.target.value)} />
      <SelectField label={tr("Trạng thái hợp đồng")} value={status} onChange={event => { setStatus(event.target.value as ContractStatus | ''); setPage(1) }}>
        <option value="">{tr("Tất cả trạng thái")}</option>
        {(Object.keys(contractStatusLabels) as ContractStatus[]).map(value => <option key={value} value={value}>{tr(contractStatusLabels[value])}</option>)}
      </SelectField>
      <RoomsButton type="submit"><StaffIcon name="search" />{tr("Tìm kiếm")}</RoomsButton>
    </form>
    {query.isPending && <Spinner block label={tr("Đang tải hợp đồng")} />}
    {query.isError && <div className="contracts-state"><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></div>}
    {query.isSuccess && query.data.data.length === 0 && <ElevatedCard><p>{tr("Chưa có hợp đồng phù hợp.")}</p><Link to="/ql/hop-dong/moi">{tr("Tạo hợp đồng")}</Link></ElevatedCard>}
    {query.isSuccess && query.data.data.length > 0 && <div className="contract-table-scroll" role="region" tabIndex={0} aria-label={tr('Danh sách hợp đồng')}>
      <table className="contract-table">
        <thead><tr>{['Mã hợp đồng', 'Tòa và phòng', 'Người thuê', 'Thời hạn', 'Tiền phòng', 'Tiền cọc', 'Trạng thái'].map(label => <th scope="col" key={label}>{tr(label)}</th>)}</tr></thead>
        <tbody>{query.data.data.map(contract => <tr key={contract.id}>
          <th scope="row"><Link to={`/ql/hop-dong/${contract.id}`}>{contract.code}</Link></th>
          <td data-label={tr('Tòa và phòng')}><span>{contract.building.name}</span><small>{tr('Phòng')} {contract.room.code}</small></td>
          <td data-label={tr('Người thuê')}><span>{contract.tenant.fullName}</span><small>{contract.tenant.phone}</small></td>
          <td data-label={tr('Thời hạn')}><span className="contract-period"><time dateTime={contract.startDate}>{formatDate(contract.startDate)}</time> – <time dateTime={contract.endDate}>{formatDate(contract.endDate)}</time></span></td>
          <td className="contract-rent" data-label={tr('Tiền phòng')}>{formatMoney(contract.rent)}</td>
          <td data-label={tr('Tiền cọc')}>{formatMoney(contract.deposit)}</td>
          <td data-label={tr('Trạng thái')}><StatusBadge tone={contractStatusTones[contract.status]}>{tr(contractStatusLabels[contract.status])}</StatusBadge></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {query.isSuccess && (page > 1 || query.data.meta.total > query.data.meta.limit) && <nav className="contracts-actions" aria-label={tr("Phân trang hợp đồng")}>
      <RoomsButton type="button" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
      <span>{tr("Trang")} {page}</span>
      <RoomsButton type="button" variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
    </nav>}
  </>
}

export function ContractsPage() {
  const tr = useStaffText()
  const { selectedBuildingId } = useBuildingSelection()
  const { user } = useAuth()
  const scope = authScopeKey(user)
  return <>
    <header className="tenant-section-head">
      <SectionHeading description={tr("Quản lý hợp đồng thuê phòng, tiền cọc và thời hạn lưu trú.")}>{tr("Hợp đồng")}</SectionHeading>
      <Link className="rooms-button rooms-button--primary" to="/ql/hop-dong/moi"><StaffIcon name="add" />{tr("Tạo hợp đồng")}</Link>
    </header>
    <ContractList key={`${scope}:${selectedBuildingId}`} selection={selectedBuildingId} scope={scope} />
  </>
}
