import { useI18n } from '../../shared/i18n'
import { ElevatedCard } from '../../components'
import { useAuth } from '../../app/auth-context'
import { ChangePasswordForm } from '../../features/auth/ChangePasswordForm'
import { EmailForm, PersonalInfoForm } from '../../features/auth/ProfileForm'
import { GoogleLinkCard } from '../../features/auth/GoogleLinkCard'
import '../../features/auth/auth.css'
import '../../features/auth/forgot-password.css'
import '../../features/auth/account.css'
import './tenant-profile-viewings.css'

// /thue/tai-khoan (mockup 06, mobile first): email card, then change password card (AUTH-09), hidden without a password (D-51).
export function TenantAccountPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  return <div className="tenant-page auth-account-page tenant-profile">
    <header className="tenant-page-head"><h1>{t('account.title')}</h1></header>
    <div className="auth-account-grid">
      <ElevatedCard className="tenant-panel auth-account-card tenant-profile-info">
        <header className="auth-account-card-heading">
          <h2 id="account-info-title">{t('account.info')}</h2>
        </header>
        {user && <dl className="tenant-profile-identity">
          <div><dt>{t('auth.fullName')}</dt><dd>{user.fullName}</dd></div>
          <div><dt>{t('auth.phone')}</dt><dd>{user.phone}</dd></div>
        </dl>}
        <p>{t('account.emailIntro')}</p>
        <EmailForm />
        <PersonalInfoForm />
      </ElevatedCard>
      {user?.hasPassword !== false && <ElevatedCard className="tenant-panel auth-account-card tenant-profile-password">
        <header className="auth-account-card-heading">
          <h2 id="account-password-title">{t('auth.changePassword')}</h2>
          <p>{t('account.passwordIntro')}</p>
        </header>
        <ChangePasswordForm afterSuccess="stay" layout="page" />
      </ElevatedCard>}
      <GoogleLinkCard />
    </div>
  </div>
}
