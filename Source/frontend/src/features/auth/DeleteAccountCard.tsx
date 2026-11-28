import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ConfirmDialog, ElevatedCard, FormError, RoomsButton, TextField } from '../../components'
import { useAuth } from '../../app/auth-context'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { deleteMeRequest } from './api'
import './account.css'

// AUTH-22 (D-51): a GUEST deletes its own account after typing its phone again. The page checks first (no call on a
// mismatch), the API checks again; then the visitor leaves for "/" with a notice and is signed out.
export function DeleteAccountCard() {
  const { t } = useI18n()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [formError, setFormError] = useState('')
  const [pending, setPending] = useState(false)
  if (!user || user.role !== 'GUEST') return null
  const accountPhone = user.phone

  function close() {
    if (pending) return
    setOpen(false)
    setPhone('')
    setFieldError('')
    setFormError('')
  }

  async function confirm() {
    setFieldError('')
    setFormError('')
    if (phone.trim() !== accountPhone) return setFieldError(t('account.delete.mismatch'))
    setPending(true)
    try {
      await deleteMeRequest({ phone: accountPhone })
      // Leave the guarded page first, so the guard does not add /dang-nhap?next=... (as useSignOut).
      navigate('/', { replace: true, state: { notice: 'account-deleted' } })
      await logout()
    } catch (error) {
      setPending(false)
      const field = error instanceof ApiError ? error.fields?.phone : undefined
      if (field) setFieldError(field)
      else setFormError(error instanceof Error && error.message ? error.message : t('common.apiGeneric'))
    }
  }

  return <ElevatedCard className="auth-account-card">
    <header className="auth-account-card-heading">
      <h3 id="account-delete-title">{t('account.delete.title')}</h3>
      <p>{t('account.delete.intro')}</p>
    </header>
    <div>
      <RoomsButton type="button" variant="outline" onClick={() => setOpen(true)}>{t('account.delete.action')}</RoomsButton>
    </div>
    <ConfirmDialog
      open={open}
      title={t('account.delete.confirmTitle')}
      confirmLabel={t('account.delete.confirmCta')}
      cancelLabel={t('common.cancel')}
      pendingLabel={t('account.delete.deleting')}
      pending={pending}
      onConfirm={confirm}
      onClose={close}
      description={<>
        <p>{t('account.delete.confirmBody', { phone: accountPhone })}</p>
        <TextField
          label={t('account.delete.confirmLabel')}
          name="confirmPhone"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          value={phone}
          disabled={pending}
          error={fieldError || undefined}
          onChange={event => setPhone(event.target.value)}
        />
        <FormError>{formError}</FormError>
      </>}
    />
  </ElevatedCard>
}
