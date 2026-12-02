import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useI18n } from '../../shared/i18n'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { SelectField } from '../../features/buildings/fields'
import { listMyContracts } from '../../features/contracts/api'
import { allPages } from '../../features/contracts/forms'
import { TenantContractView } from '../../features/contracts/TenantContractView'
import { TenantOperationsOverview } from '../../features/requests/TenantOperationsOverview'
import { TenantMoneyBlock } from '../../features/invoices/TenantMoneyBlock'
import '../../features/contracts/contracts.css'

export function TenantHomePage() {
  const { user } = useAuth()
  return <TenantOverview key={authScopeKey(user)} scope={authScopeKey(user)} name={user?.fullName} enabled={user?.role === 'TENANT'} />
}

function TenantOverview({ scope, name, enabled }: { scope: string; name?: string; enabled: boolean }) {
  const { t } = useI18n()
  const [selected, setSelected] = useState(0)
  const query = useQuery({ queryKey: ['my-contracts', 'overview', scope], queryFn: () => allPages(page => listMyContracts(page, 100)), enabled })
  const current = query.data?.filter(contract => contract.status === 'HOLD' || contract.status === 'ACTIVE') ?? []
  const contract = query.data?.find(item => item.id === selected) ?? current[0] ?? query.data?.[0]
  return <div className="tenant-page tenant-overview">
    <header className="tenant-page-head">
      <div><h1>{t('tenant.overview')}</h1>{name && <p>{t('tenant.greeting', { name })}</p>}</div>
      {query.data && query.data.length > 1 && <SelectField label={t('contracts.chooseRoom')} value={contract?.id} onChange={event => setSelected(Number(event.target.value))}>
        {query.data.map(contract => <option key={contract.id} value={contract.id}>{contract.building.name} · {contract.room.code} · {t(`contract.status.${contract.status}`)}</option>)}
      </SelectField>}
    </header>
    {enabled && <p><Link id="tenant-manager-chat-link" className="rooms-button rooms-button--outline" to="?chat=manager" preventScrollReset>{t('chat.manager.direct')}</Link></p>}
    {query.isPending && enabled && <Spinner block label={t('contracts.loading')} />}
    {query.isError && <div className="tenant-panel"><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></div>}
    {query.isSuccess && !contract && <ElevatedCard className="tenant-panel tenant-empty">
      <p>{t('contracts.none')}</p><Link to="/phong" className="rooms-button rooms-button--outline">{t('nav.findRoom')}</Link>
    </ElevatedCard>}
    {enabled && <div className={contract ? 'tenant-overview-grid has-contract' : 'tenant-overview-grid'}>
      {contract && <section className="tenant-overview-contract">
        <div className="tenant-panel-head"><h2>{t(contract.status === 'ACTIVE' || contract.status === 'HOLD' ? 'contracts.current' : 'contracts.history')}</h2>
          <Link className="tenant-link" to="/thue/hop-dong">{t('contracts.back')}</Link></div>
        <TenantContractView key={contract.id} id={contract.id} scope={scope} overview />
      </section>}
      {contract && <TenantMoneyBlock key={`money-${contract.id}`} contractId={contract.id} scope={scope} />}
      <TenantOperationsOverview scope={scope} contractId={contract?.id} />
    </div>}
  </div>
}
