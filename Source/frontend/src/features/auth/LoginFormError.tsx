import { Link } from 'react-router'
import type { Portal } from '../../app/guards'
import { FormError } from '../../components'
import { useI18n } from '../../shared/i18n'

export type LoginError = string | { deniedPortal: Portal }

export function LoginFormError({ error, portal }: { error: LoginError; portal?: Portal }) {
  const { t } = useI18n()
  if (typeof error === 'string') return <FormError>{error}</FormError>
  if (error.deniedPortal !== portal) return null
  return <FormError>
    {t(portal === 'TENANT' ? 'auth.portal.notTenant' : 'auth.portal.notStaff')}
    <Link className="auth-general-login" to="/dang-nhap">{t('auth.portal.generalLogin')}</Link>
  </FormError>
}
