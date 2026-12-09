import { useStaffText } from '../../shared/i18n/staff'
import { formatMoney } from '../../shared/formatters'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { getContract, getContractScan } from '../../features/contracts/api'
import { ContractSummaryCard } from '../../features/contracts/ContractSummaryCard'
import { TenantEmailVerification } from '../../features/accounts/TenantEmailVerification'
import { ContractInformation } from '../../features/contracts/ContractInformation'
import { DocumentAccess } from '../../features/contracts/ContractDocuments'
import { DepositCard } from '../../features/contracts/DepositCard'
import { CancelContractForm, DepositPaymentForm, MoveInForm, ResetPasswordAction, SignContractForm, TemporaryPassword } from '../../features/contracts/StaffContractActions'
import { StaffOccupants, StaffServices, StaffVehicles } from '../../features/contracts/StaffContractRegistrations'
import { SettlementCard } from '../../features/contracts/SettlementCard'
import '../../features/contracts/contracts.css'

export function ContractDetailPage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const { id } = useParams()
  const scope = authScopeKey(user)
  if (!Number.isInteger(Number(id)) || Number(id) < 1) return <FormError>{tr("Không tìm thấy hợp đồng.")}</FormError>
  return <ContractDetail key={`${scope}:${id}`} id={Number(id)} scope={scope} />
}

function ContractDetail({ id, scope }: { id: number; scope: string }) {
  const tr = useStaffText()
  const { user } = useAuth()
  const [verifyEmail, setVerifyEmail] = useState(false)
  const query = useQuery({ queryKey: ['contracts', 'detail', scope, id], queryFn: () => getContract(id) })
  const [password, setPassword] = useState<string | null>(null)
  const contract = query.data
  return <>
    <SectionHeading>{tr("Chi tiết hợp đồng")}</SectionHeading>
    <Link to="/ql/hop-dong">{tr("Danh sách hợp đồng")}</Link>
    {query.isPending && <Spinner block label={tr("Đang tải hợp đồng")} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></>}
    {contract && query.isSuccess && <div className="contracts-list">
      <ContractSummaryCard contract={contract} />
      {!!contract.rentHistory?.length && <section className="contracts-card">
        <h2>{tr("Lịch sử chỉnh giá thuê")}</h2>
        {contract.rentHistory.map(change => <p key={change.changedAt}>
          {formatMoney(change.listedRent)} → {formatMoney(change.agreedRent)} · {change.changedBy ?? tr("Tài khoản đã xóa")} · {new Date(change.changedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        </p>)}
      </section>}
      <div className="contracts-actions contracts-detail-toolbar">
        {user?.role === 'MANAGER' && contract.status === 'ACTIVE' && <>
          <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setVerifyEmail(true)}>{tr('Xác minh email')}</RoomsButton>
          {verifyEmail && <TenantEmailVerification id={contract.tenant.id} name={contract.tenant.fullName} scope={scope} onClose={() => setVerifyEmail(false)} />}
        </>}
        <Link className="rooms-button rooms-button--outline" to={`/ql/hop-dong/${id}/in`}>{tr("In / Lưu PDF")}</Link>
        {contract.status === 'ACTIVE' && !contract.nextContractId
          ? <Link className="rooms-button rooms-button--outline" to={`/ql/hop-dong/${id}/gia-han`}>{tr("Gia hạn")}</Link>
          : <RoomsButton type="button" variant="outline" disabled>{tr("Gia hạn")}</RoomsButton>}
        {contract.signedAt && <ResetPasswordAction contractId={id} onPassword={setPassword} />}
      </div>
      {(contract.status !== 'ACTIVE' || contract.nextContractId) && <div>{contract.nextContractId
          ? <Link to={`/ql/hop-dong/${contract.nextContractId}`}>{tr("Đã có hợp đồng gia hạn")}</Link>
          : tr('Chỉ có thể gia hạn hợp đồng đang thuê.')}</div>}
      {password && <TemporaryPassword password={password} />}
      {contract.signedAt && <DocumentAccess label={tr("Xem bản hợp đồng đã ký")} load={async () => [{ label: contract.code, document: await getContractScan(id) }]} />}
      <ContractInformation contract={contract} />
      {contract.status === 'HOLD' && !contract.signedAt && <SignContractForm contract={contract} onPassword={setPassword} />}
      {contract.previousContractId
        ? <p>{tr("Tiền cọc chuyển tiếp từ")} <Link to={`/ql/hop-dong/${contract.previousContractId}`}>{tr("hợp đồng trước")}</Link>{tr(". Không thu cọc mới.")}</p>
        : <DepositCard invoice={contract.depositInvoice} />}
      {contract.status === 'HOLD' && !contract.previousContractId && contract.signedAt && contract.depositInvoice?.status === 'UNPAID' && <DepositPaymentForm contract={contract} />}
      {contract.status === 'HOLD' && !contract.previousContractId && contract.signedAt && <MoveInForm contract={contract} />}
      {contract.status === 'HOLD' && <CancelContractForm contract={contract} />}
      <StaffOccupants contract={contract} scope={scope} />
      <StaffVehicles contract={contract} scope={scope} />
      <StaffServices contract={contract} scope={scope} />
      <SettlementCard contract={contract} />
    </div>}
  </>
}
