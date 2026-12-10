import { RequestActions } from '../../features/requests/TenantRequestForm'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { formatDate, formatMoney } from '../../shared/formatters'
import type { InvoiceDetail } from '../../features/invoices/types'
import { useInvoiceStatus } from '../../features/invoices/tenant-status'
import { getMyInvoice, listMyInvoiceHistory } from '../../features/invoices/api'
import { TenantInvoiceDetail } from '../../features/invoices/TenantInvoice'
import { useI18n } from '../../shared/i18n'
import '../../features/invoices/invoices.css'
import './tenant-records.css'

function PreviousInvoices({ invoice, scope }: { invoice: InvoiceDetail; scope: string }) {
  const { t } = useI18n()
  const statusOf = useInvoiceStatus()
  const query = useQuery({ queryKey: ['my-invoices', 'history', scope], queryFn: ({ signal }) => listMyInvoiceHistory(signal) })
  const cutoff = invoice.periodStart ?? invoice.issueDate
  const periods = new Set<string>()
  const previous = (query.data ?? [])
    .filter(row => row.contract.id === invoice.contract.id && row.type === 'MONTHLY' && row.id !== invoice.id
      && row.periodStart && row.periodEnd && cutoff && row.periodEnd < cutoff)
    .sort((a, b) => b.periodStart!.localeCompare(a.periodStart!) || b.id - a.id)
    .filter(row => {
      if (periods.has(row.periodStart!)) return false
      periods.add(row.periodStart!)
      return true
    }).slice(0, 3)
  return <ElevatedCard className="invoices-card tenant-panel tenant-invoice-history">
    <div className="invoices-card-head"><h2>{t('tenantInvoices.history')}</h2>
      {previous.length > 0 && <small>{t('tenantInvoices.recentPeriods', { count: previous.length })}</small>}</div>
    {query.isPending && <Spinner label={t('tenantInvoices.loading')} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></>}
    {query.isSuccess && !previous.length && <p>{t('tenantInvoices.noHistory')}</p>}
    {previous.map(row => {
      const status = statusOf(row)
      return <div className="tenant-history-row" key={row.id}>
        <strong>{row.code}</strong><span>{t('tenantInvoices.period')} {formatDate(row.periodStart!)}–{formatDate(row.periodEnd!)}</span>
        <strong>{formatMoney(row.total)}</strong><StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        <Link className="tenant-link" aria-label={t('tenantInvoices.openHistory') + ' ' + row.code} to={`/thue/hoa-don/${row.id}`}>{t('tenantInvoices.openHistory')} →</Link>
      </div>
    })}
  </ElevatedCard>
}

function Detail({ id, scope }: { id: number; scope: string }) {
  const { t } = useI18n()
  // 30-frontend: the status refreshes when the tenant comes back to the tab (after paying in a bank app).
  const query = useQuery({ queryKey: ['my-invoices', 'detail', scope, id], queryFn: () => getMyInvoice(id), refetchOnWindowFocus: 'always' })
  if (query.isPending) return <Spinner block label={t('tenantInvoices.loading')} />
  if (query.isError) return <div className="invoices-state"><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>
  return <><TenantInvoiceDetail invoice={query.data}><PreviousInvoices invoice={query.data} scope={scope} /></TenantInvoiceDetail>
    {query.data.status === 'UNPAID' && (query.data.contract.status === 'ACTIVE' || query.data.contract.status === 'HOLD' && query.data.type === 'DEPOSIT') && <RequestActions contractId={query.data.contract.id} invoiceId={id} />}</>
}

// FE-P4-11 · BIL-10, D-38, UI-07. "Báo lỗi thanh toán" comes with requests in Phase 5 (FE-P4-13).
export function TenantInvoiceDetailPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { id } = useParams()
  const scope = authScopeKey(user)
  return <section className="tenant-page tenant-records">
    <header className="tenant-page-head">
      <h1>{t('tenantInvoices.detailTitle')}</h1>
      <Link className="tenant-link" to="/thue/hoa-don"><span aria-hidden="true">←</span> {t('tenantInvoices.back')}</Link>
    </header>
    {Number.isInteger(Number(id)) && Number(id) >= 1 ? <Detail key={`${scope}:${id}`} id={Number(id)} scope={scope} /> : <FormError>{t('tenantInvoices.notFound')}</FormError>}
  </section>
}
