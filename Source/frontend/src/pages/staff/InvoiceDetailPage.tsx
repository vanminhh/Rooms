import { useStaffText } from '../../shared/i18n/staff'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge } from '../../components'
import { CopyButton } from '../../features/contracts/ContractDocuments'
import { getInvoice } from '../../features/invoices/api'
import { IssueAction, PaymentAction, ReissueAction, RemindAction } from '../../features/invoices/InvoiceActions'
import { invoiceLabel, invoiceTypeLabels, paymentMethodLabels } from '../../features/invoices/status'
import type { InvoiceDetail } from '../../features/invoices/types'
import { formatDate, formatMoney } from '../../shared/formatters'
import '../../features/invoices/invoices.css'

// BIL-07, BIL-09: the lines and the total exactly as the BE sends them (UI-06).
export function InvoiceLines({ invoice }: { invoice: Pick<InvoiceDetail, 'lines' | 'total'> }) {
  const tr = useStaffText()
  return <div className="invoices-table-wrap"><table className="invoices-lines">
    <thead><tr><th>{tr("Khoản")}</th><th className="invoices-num">{tr("Số lượng")}</th><th className="invoices-num">{tr("Đơn giá")}</th><th className="invoices-num">{tr("Thành tiền")}</th></tr></thead>
    <tbody>{invoice.lines.map((line, index) => <tr key={index}><td>{line.label}</td><td className="invoices-num">{line.quantity}</td>
      <td className="invoices-num">{formatMoney(line.unitPrice)}</td><td className="invoices-num">{formatMoney(line.amount)}</td></tr>)}</tbody>
    <tfoot><tr><th colSpan={3}>{tr("Tổng cộng")}</th><th className="invoices-num">{formatMoney(invoice.total)}</th></tr></tfoot>
  </table></div>
}

function Detail({ invoice }: { invoice: InvoiceDetail }) {
  const tr = useStaffText()
  const status = invoiceLabel(invoice)
  return <div className="invoices-detail">
    <ElevatedCard className="invoices-card">
      <div className="invoices-card-head"><h2>{invoice.code} · {tr(invoiceTypeLabels[invoice.type])}</h2><StatusBadge tone={status.tone}>{tr(status.label)}</StatusBadge></div>
      <dl className="invoices-facts">
        <div><dt>{tr("Hợp đồng")}</dt><dd><Link to={`/ql/hop-dong/${invoice.contract.id}`}>{invoice.contract.code}</Link></dd></div>
        <div><dt>{tr("Phòng")}</dt><dd>{invoice.contract.building.code} · {invoice.contract.room.code} · {invoice.contract.building.name}</dd></div>
        {invoice.contract.tenant && <div><dt>{tr("Người thuê")}</dt><dd>{invoice.contract.tenant.fullName} · {invoice.contract.tenant.phone}</dd></div>}
        {invoice.periodStart && invoice.periodEnd && <div><dt>{tr("Kỳ")}</dt><dd>{formatDate(invoice.periodStart)}–{formatDate(invoice.periodEnd)}</dd></div>}
        <div><dt>{tr("Ngày phát hành")}</dt><dd>{invoice.issueDate ? formatDate(invoice.issueDate) : '—'}</dd></div>
        <div><dt>{tr("Hạn thanh toán")}</dt><dd>{invoice.dueDate ? formatDate(invoice.dueDate) : '—'}</dd></div>
      </dl>
      {invoice.status === 'CANCELLED' && <p>{tr("Đã hủy:")} {invoice.cancelReason}{invoice.replacedById && <> · <Link to={`/ql/hoa-don/${invoice.replacedById}`}>{tr("Đã được lập lại thành TT")}{invoice.replacedById}</Link></>}</p>}
      {invoice.replacesId && <p><Link to={`/ql/hoa-don/${invoice.replacesId}`}>{tr("Lập lại từ TT")}{invoice.replacesId}</Link></p>}
      {invoice.payment && <p>{tr("Đã thu")} {formatMoney(invoice.payment.amount)} {tr("bằng")} {tr(paymentMethodLabels[invoice.payment.method])} {tr("lúc")} {new Date(invoice.payment.paidAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.</p>}
    </ElevatedCard>
    <ElevatedCard className="invoices-card"><h2>{tr("Các khoản")}</h2>{invoice.lines.length ? <InvoiceLines invoice={invoice} /> : <p>{tr("Hóa đơn nháp, chờ chỉ số.")}</p>}</ElevatedCard>
    {invoice.meterReadings.length > 0 && <ElevatedCard className="invoices-card"><h2>{tr("Chỉ số chốt")}</h2>
      <dl className="invoices-facts">{invoice.meterReadings.map(reading => <div key={reading.id}>
        <dt>{reading.kind === 'ELECTRIC' ? tr('Điện') : tr('Nước')} · {formatDate(reading.readOn)}</dt>
        <dd>{reading.value}{reading.isMeterReplaced && `${tr(" (thay đồng hồ, số cuối đồng hồ cũ ")}${reading.oldMeterFinal})`}</dd>
        {reading.photoUrl && <img className="invoices-photo" src={reading.photoUrl} alt={`${tr("Ảnh đồng hồ ")}${reading.kind === 'ELECTRIC' ? tr('điện') : tr('nước')}${tr(" ngày ")}${formatDate(reading.readOn)}`} />}
      </div>)}</dl></ElevatedCard>}
    {invoice.status === 'UNPAID' && invoice.vietqr && <ElevatedCard className="invoices-card"><h2>VietQR</h2>
      {invoice.qrImageUrl && <img className="invoices-qr" src={invoice.qrImageUrl} alt={`${tr("Mã VietQR thanh toán ")}${invoice.code}`} />}
      <p>{tr("Tài khoản:")} {invoice.vietqr.accountNo} · {invoice.vietqr.accountName}</p>
      <p>{tr("Nội dung chuyển khoản:")} <strong>{invoice.vietqr.content}</strong></p><CopyButton value={invoice.vietqr.content} />
    </ElevatedCard>}
    {invoice.status === 'DRAFT' && <IssueAction invoice={invoice} />}
    {invoice.status === 'UNPAID' && <><PaymentAction invoice={invoice} /><RemindAction invoice={invoice} /></>}
    {invoice.type === 'MONTHLY' && (invoice.status === 'DRAFT' || invoice.status === 'UNPAID') && <ReissueAction invoice={invoice} />}
  </div>
}

function InvoiceView({ id, scope }: { id: number; scope: string }) {
  const tr = useStaffText()
  const query = useQuery({ queryKey: ['invoices', 'detail', scope, id], queryFn: () => getInvoice(id) })
  if (query.isPending) return <Spinner block label={tr("Đang tải hóa đơn")} />
  if (query.isError) return <div className="invoices-state"><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></div>
  return <Detail invoice={query.data} />
}

// BE-P4-18..22 · BIL-08, BIL-10..12, UI-04, UI-06.
export function InvoiceDetailPage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const { id } = useParams()
  const scope = authScopeKey(user)
  return <>
    <SectionHeading>{tr("Chi tiết hóa đơn")}</SectionHeading>
    <Link to="/ql/hoa-don">{tr("Danh sách hóa đơn")}</Link>
    {Number.isInteger(Number(id)) && Number(id) >= 1 ? <InvoiceView key={`${scope}:${id}`} id={Number(id)} scope={scope} /> : <FormError>{tr("Không tìm thấy hóa đơn.")}</FormError>}
  </>
}
