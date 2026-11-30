import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { formatDate } from '../../shared/formatters'
import { useI18n } from '../../shared/i18n'
import { getMyContract } from '../contracts/api'
import { listMyInvoices } from './api'
import { TenantInvoiceRow } from './TenantInvoice'
import './invoices.css'

// FE-P4-08 (30-frontend /thue, Phase 4 row): invoices to pay and the next billing date of the shown contract.
// The date comes from the BE (UI-06); the contract query shares its cache with TenantContractView.
export function TenantMoneyBlock({ contractId, scope }: { contractId: number; scope: string }) {
  const { t } = useI18n()
  const invoices = useQuery({ queryKey: ['my-invoices', 'list', scope], queryFn: listMyInvoices })
  const contract = useQuery({ queryKey: ['my-contracts', 'detail', scope, contractId], queryFn: () => getMyContract(contractId) })
  const toPay = invoices.data?.data.filter(invoice => invoice.status === 'UNPAID') ?? []
  return <ElevatedCard className="tenant-panel tenant-overview-money">
    <div className="tenant-panel-head"><h2>{t('tenantInvoices.toPay')}</h2>
      <Link className="tenant-link" to="/thue/hoa-don">{t('tenantInvoices.viewAll')}</Link></div>
    {contract.data?.nextBillingDate && <p>{t('tenantInvoices.nextBilling', { date: formatDate(contract.data.nextBillingDate) })}</p>}
    {invoices.isPending && <Spinner label={t('tenantInvoices.loading')} />}
    {invoices.isError && <><FormError>{invoices.error.message}</FormError><RoomsButton variant="outline" onClick={() => void invoices.refetch()}>{t('contracts.retry')}</RoomsButton></>}
    {invoices.isSuccess && (toPay.length === 0 ? <p className="tenant-payment-clear"><span aria-hidden="true">✓</span>{t('tenantInvoices.nothingToPay')}</p>
      : <div className="invoices-list">{toPay.map(invoice => <TenantInvoiceRow key={invoice.id} invoice={invoice} />)}</div>)}
  </ElevatedCard>
}
