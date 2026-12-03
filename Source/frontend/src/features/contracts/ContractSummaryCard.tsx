import { Link } from 'react-router'
import type { ReactNode } from 'react'
import { ElevatedCard, StatusBadge } from '../../components'
import { useI18n } from '../../shared/i18n'
import { formatDate, formatMoney } from '../../shared/formatters'
import { contractStatusTones } from '../../shared/status-labels'
import type { ContractSummary } from './types'

export function ContractSummaryCard({ contract, detailHref, tenant = false, children }: { contract: ContractSummary; detailHref?: string; tenant?: boolean; children?: ReactNode }) {
  const { t } = useI18n()
  const room = <>{contract.building.name} · {t('contracts.room')} {contract.room.code}</>
  return <ElevatedCard className={tenant ? 'contracts-card tenant-panel tenant-contract-summary' : 'contracts-card'}>
    <div className="contracts-card-head">
      {tenant ? <div>
        <span className="tenant-record-code">{contract.code}</span>
        <h3 className="tenant-contract-location">{detailHref ? <Link className="tenant-record-link" to={detailHref}>{room}</Link> : room}</h3>
      </div> : <h3>{detailHref ? <Link to={detailHref}>{contract.code}</Link> : contract.code}</h3>}
      <StatusBadge tone={contractStatusTones[contract.status]}>{t(`contract.status.${contract.status}`)}</StatusBadge></div>
    {!tenant && <p>{room}</p>}
    <p>{contract.tenant.fullName} · {contract.tenant.phone}</p>
    <dl className={tenant ? 'contracts-facts tenant-record-facts' : 'contracts-facts'}>
      <div><dt>{t('contracts.dates')}</dt><dd>{formatDate(contract.startDate)} – {formatDate(contract.endDate)}</dd></div>
      <div><dt>{t('contracts.rent')}</dt><dd>{formatMoney(contract.rent)}</dd></div>
      <div><dt>{t('contracts.deposit')}</dt><dd>{formatMoney(contract.deposit)}</dd></div>
      {tenant && contract.status === 'HOLD' && <div><dt>{t('contracts.moveInDate')}</dt><dd>{formatDate(contract.startDate)}</dd></div>}
    </dl>
    {children}
  </ElevatedCard>
}
