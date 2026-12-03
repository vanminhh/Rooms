import { RequestActions } from '../requests/TenantRequestForm'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { EditDialog, FormError, RoomsButton, Spinner } from '../../components'
import { useI18n } from '../../shared/i18n'
import { ApiError } from '../../shared/api'
import { getMyContract, getMyContractScan } from './api'
import { ContractSummaryCard } from './ContractSummaryCard'
import { ContractInformation } from './ContractInformation'
import { DepositCard } from './DepositCard'
import { DocumentAccess } from './ContractDocuments'
import { OccupantForm } from './OccupantForm'
import { TenantVehicleForm } from './TenantVehicleForm'
import type { ContractDetail } from './types'

function TenantRoomDetails({ contract }: { contract: ContractDetail }) {
  const { t, lang } = useI18n()
  const [registration, setRegistration] = useState<'occupant' | 'vehicle' | null>(null)
  const [saved, setSaved] = useState<'occupant' | 'vehicle' | null>(null)
  const { room, building } = contract
  const canRegister = contract.status === 'HOLD' || contract.status === 'ACTIVE'
  const canAddOccupant = canRegister && contract.occupants.some(occupant => occupant.isSigner)

  function open(form: 'occupant' | 'vehicle') {
    setSaved(null)
    setRegistration(form)
  }
  function close() { setRegistration(null) }
  function save(form: 'occupant' | 'vehicle') {
    close()
    setSaved(form)
  }

  return <section className="tenant-room-details" aria-label={t('tenant.roomDetails')}>
    <dl className="contracts-facts tenant-room-facts">
      <div><dt>{t('tenant.roomCode')}</dt><dd>{room.code}</dd></div>
      {typeof room.floor === 'number' && <div><dt>{t('room.floor')}</dt><dd>{room.floor}</dd></div>}
      {typeof room.areaM2 === 'number' && <div><dt>{t('room.area')}</dt><dd>{room.areaM2.toLocaleString(lang)} m²</dd></div>}
      {typeof room.maxOccupants === 'number' && <div><dt>{t('tenant.roomCapacity')}</dt><dd>{room.maxOccupants}</dd></div>}
      {building.address && <div className="tenant-room-address"><dt>{t('tenant.roomAddress')}</dt><dd>{building.address}</dd></div>}
    </dl>
    {canRegister && <div className="contracts-actions tenant-room-actions">
      {canAddOccupant && <RoomsButton id="them-nguoi-o" type="button" variant="outline" aria-haspopup="dialog" onClick={() => open('occupant')}>{t('contracts.addOccupant')}</RoomsButton>}
      <RoomsButton id="dang-ky-gui-xe" type="button" variant="outline" aria-haspopup="dialog" onClick={() => open('vehicle')}>{t('tenant.parkingRegister')}</RoomsButton>
    </div>}
    {contract.status === 'HOLD' && !canAddOccupant && <p>{t('contracts.occupantsNotReady')}</p>}
    {saved && <p className="tenant-room-saved" role="status">{t(saved === 'occupant' ? 'tenant.occupantSaved' : 'tenant.parkingSaved')}</p>}
    {registration && canRegister && <EditDialog
      title={t(registration === 'occupant' ? 'contracts.addOccupant' : 'tenant.parkingRegister')}
      closeLabel={t('nav.close')} onClose={close}>
      {registration === 'occupant' && canAddOccupant && <OccupantForm contractId={contract.id} tenant onSaved={() => save('occupant')} onCancel={close} />}
      {registration === 'vehicle' && <TenantVehicleForm contractId={contract.id} services={contract.parkingServices ?? []} onSaved={() => save('vehicle')} onCancel={close} />}
    </EditDialog>}
  </section>
}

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
      <ContractSummaryCard contract={contract} tenant detailHref={overview ? `/thue/hop-dong/${id}` : undefined}>
        <TenantRoomDetails key={contract.id} contract={contract} />
      </ContractSummaryCard>
      {!open && <p className="tenant-record-note">{t('contracts.readOnlyHistory')}</p>}
    </div>
    <DepositCard invoice={contract.depositInvoice} />
    {!overview && <>
      <div className="contracts-actions tenant-document-actions"><Link className="rooms-button rooms-button--outline" to={`/thue/hop-dong/${id}/in`}>{t('contracts.print')}</Link>
        {contract.signedAt && <DocumentAccess label={t('contracts.scan')} load={async () => [{ label: contract.code, document: await getMyContractScan(id) }]} />}
      </div>
      {contract.status === 'ACTIVE' && <RequestActions contractId={id} />}
      <div className="tenant-record-sections"><ContractInformation contract={contract} tenant /></div>
    </>}
  </div>
}
