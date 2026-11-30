import { Link, useParams } from 'react-router'
import { FormError } from '../../components'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { useI18n } from '../../shared/i18n'
import { TenantContractView } from '../../features/contracts/TenantContractView'
import '../../features/contracts/contracts.css'
import './tenant-records.css'

export function TenantContractDetailPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { id } = useParams()
  const scope = authScopeKey(user)
  return <section className="tenant-page tenant-records">
    <header className="tenant-page-head">
      <h1>{t('contracts.detailTitle')}</h1>
      <Link className="tenant-link" to="/thue/hop-dong"><span aria-hidden="true">←</span> {t('contracts.back')}</Link>
    </header>
    {Number.isInteger(Number(id)) && Number(id) >= 1
      ? <TenantContractView key={`${scope}:${id}`} id={Number(id)} scope={scope} />
      : <FormError>{t('contracts.notFound')}</FormError>}
  </section>
}
