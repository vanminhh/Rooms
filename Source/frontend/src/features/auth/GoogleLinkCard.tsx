import { useState } from 'react'
import { Link } from 'react-router'
import { ElevatedCard, FormError, RoomsButton, Spinner } from '../../components'
import { useAuth } from '../../app/auth-context'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { linkGoogleRequest, unlinkGoogleRequest } from './api'
import { GoogleButton } from './GoogleSignIn'
import { googleClientId } from './googleClient'
import './account.css'

// AUTH-20 (D-50): "Liên kết Google" on /toi/tai-khoan and /thue/tai-khoan. Linking keeps the account email; unlinking needs
// a password first (CONFLICT_STATE -> "Quên mật khẩu"). Hidden while Google is not configured, unless already linked.
export function GoogleLinkCard() {
  const { t } = useI18n()
  const { user, refreshMe } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needPassword, setNeedPassword] = useState(false)
  if (!user || (user.role !== 'GUEST' && user.role !== 'TENANT')) return null
  if (!user.googleLinked && !googleClientId()) return null

  async function run(action: () => Promise<unknown>) {
    setError('')
    setNeedPassword(false)
    setBusy(true)
    try {
      await action()
      await refreshMe()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONFLICT_STATE') setNeedPassword(true)
      else setError(e instanceof Error && e.message ? e.message : t('common.apiGeneric'))
    } finally {
      setBusy(false)
    }
  }

  return <ElevatedCard className="auth-account-card">
    <header className="auth-account-card-heading">
      <h3 id="account-google-title">{t('account.google.title')}</h3>
      <p>{user.googleLinked ? t('account.google.linked') : t('account.google.notLinked')}</p>
    </header>
    {user.googleLinked
      ? <div className="auth-google-linked">
        {user.googleEmail && <p className="auth-google-email">{user.googleEmail}</p>}
        <RoomsButton type="button" variant="outline" disabled={busy} onClick={() => run(unlinkGoogleRequest)}>
          {busy ? <Spinner label={t('account.google.unlink')} /> : t('account.google.unlink')}
        </RoomsButton>
      </div>
      : <GoogleButton text="continue_with" busy={busy} onCredential={idToken => run(() => linkGoogleRequest({ idToken }))} />}
    <div aria-live="polite">
      <FormError>{error}</FormError>
      {needPassword && <p className="auth-notice" role="status">
        {t('account.google.needPassword')} <Link to="/quen-mat-khau">{t('auth.forgotLink')}</Link>
      </p>}
    </div>
  </ElevatedCard>
}
