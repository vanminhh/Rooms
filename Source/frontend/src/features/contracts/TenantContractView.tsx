import { RequestActions } from '../requests/TenantRequestForm'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { useI18n } from '../../shared/i18n'
import { ApiError } from '../../shared/api'
import { getMyContract, getMyContractScan } from './api'
import { ContractSummaryCard } from './ContractSummaryCard'
import { ContractInformation } from './ContractInformation'
import { DepositCard } from './DepositCard'
import { DocumentAccess } from './ContractDocuments'
import { OccupantForm } from './OccupantForm'

export function TenantContractView({ id, scope, overview = false }: { id: number; scope: string; overview?: boolean }) {
  const { t } = useI18n()
  const query = useQuery({ queryKey: ['my-contracts', 'detail', scope, id], queryFn: () => getMyContract(id) })
  if (query.isPending) return <Spinner block label={t('contracts.loading')} />
  if (query.isError) return <><FormError>{query.error instanceof ApiError && query.error.status === 404 ? t('contracts.notFound') : query.error.message}</FormError>
    <RoomsButton type="button" onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></>
  const contract = query.data
  const open = contract.status === 'HOLD' || contract.status === 'ACTIVE'
  return <div className={overview ? 'contracts-list tenant-contract-overview' : 'contracts-list tenant-contract-detail'}>
    <div className="tenant-record-identity">
      <ContractSummaryCard contract={contract} tenant detailHref={overview ? `/thue/hop-dong/${id}` : undefined} />
      {!open && <p className="tenant-record-note">{t('contracts.readOnlyHistory')}</p>}
    </div>
    <DepositCard invoice={contract.depositInvoice} />
    {!overview && <>
      <div className="contracts-actions tenant-document-actions"><Link className="rooms-button rooms-button--outline" to={`/thue/hop-dong/${id}/in`}>{t('contracts.print')}</Link>
        {contract.signedAt && <DocumentAccess label={t('contracts.scan')} load={async () => [{ label: contract.code, document: await getMyContractScan(id) }]} />}
      </div>
      {contract.status === 'ACTIVE' && <RequestActions contractId={id} />}
      <div className="tenant-record-sections"><ContractInformation contract={contract} tenant /></div>
      {open && <ElevatedCard className="contracts-card tenant-panel tenant-occupant-form"><h2 id="them-nguoi-o">{t('contracts.addOccupant')}</h2><OccupantForm contractId={id} tenant /></ElevatedCard>}
    </>}
  </div>
}
