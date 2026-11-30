import { useState } from 'react'
import { Link } from 'react-router'
import { RequestActions } from '../../features/requests/TenantRequestForm'
import { useQuery } from '@tanstack/react-query'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { useI18n } from '../../shared/i18n'
import { listMyContracts } from '../../features/contracts/api'
import { ContractSummaryCard } from '../../features/contracts/ContractSummaryCard'
import '../../features/contracts/contracts.css'
import './tenant-records.css'

export function TenantContractsPage() {
  const { user } = useAuth()
  return <MyContracts key={authScopeKey(user)} scope={authScopeKey(user)} />
}

function MyContracts({ scope }: { scope: string }) {
  const { t } = useI18n()
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['my-contracts', 'list', scope, page], queryFn: () => listMyContracts(page) })
  const current = query.data?.data.filter(contract => contract.status === 'HOLD' || contract.status === 'ACTIVE') ?? []
  const past = query.data?.data.filter(contract => contract.status === 'ENDED' || contract.status === 'CANCELLED') ?? []
  return <section className="tenant-page tenant-records">
    <header className="tenant-page-head"><h1>{t('contracts.title')}</h1></header>
    {query.isPending && <Spinner block label={t('contracts.loading')} />}
    {query.isError && <div className="contracts-state"><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>}
    {query.isSuccess && query.data.data.length === 0 && <ElevatedCard className="tenant-panel tenant-empty">
      <p>{t('contracts.none')}</p>
      <Link className="rooms-button rooms-button--outline" to="/phong">{t('nav.findRoom')}</Link>
    </ElevatedCard>}
    {current.length > 0 && <section className="tenant-record-group">
      <h2>{t('contracts.current')}</h2>
      <div className="tenant-record-grid">{current.map(contract => <article key={contract.id} className="tenant-contract-item">
        <ContractSummaryCard contract={contract} tenant detailHref={`/thue/hop-dong/${contract.id}`} />
        {contract.status === 'ACTIVE' && <RequestActions contractId={contract.id} />}
      </article>)}</div>
    </section>}
    {past.length > 0 && <section className="tenant-record-group">
      <h2>{t('contracts.history')}</h2>
      <div className="tenant-record-grid">{past.map(contract => <ContractSummaryCard tenant key={contract.id} contract={contract} detailHref={`/thue/hop-dong/${contract.id}`} />)}</div>
    </section>}
    {query.isSuccess && (page > 1 || query.data.meta.total > query.data.meta.limit) && <nav className="contracts-actions" aria-label={t('contracts.back')}>
      <RoomsButton disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('viewing.previousPage')}</RoomsButton><span>{t('viewing.page', { page })}</span>
      <RoomsButton disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{t('viewing.nextPage')}</RoomsButton>
    </nav>}
  </section>
}
