import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { listMyInvoices } from '../../features/invoices/api'
import { TenantInvoiceRow } from '../../features/invoices/TenantInvoice'
import { unpaidFirst } from '../../features/invoices/tenant-status'
import { useI18n } from '../../shared/i18n'
import '../../features/invoices/invoices.css'
import './tenant-records.css'

// FE-P4-10 · BE-P4-19, UI-03, LOC-01.
export function TenantInvoicesPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const query = useQuery({ queryKey: ['my-invoices', 'list', authScopeKey(user)], queryFn: listMyInvoices })
  return <section className="tenant-page tenant-records">
    <header className="tenant-page-head"><h1>{t('tenantInvoices.title')}</h1></header>
    {query.isPending && <Spinner block label={t('tenantInvoices.loading')} />}
    {query.isError && <div className="invoices-state"><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>}
    {query.isSuccess && query.data.data.length === 0 && <ElevatedCard className="tenant-panel tenant-empty">
      <p>{t('tenantInvoices.empty')}</p>
      <Link className="rooms-button rooms-button--outline" to="/thue/hop-dong">{t('contracts.back')}</Link>
    </ElevatedCard>}
    {query.isSuccess && query.data.data.length > 0 && <div className="tenant-record-grid">{unpaidFirst(query.data.data).map(invoice => <TenantInvoiceRow key={invoice.id} invoice={invoice} />)}</div>}
  </section>
}
