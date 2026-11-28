import { useValidationLanguage } from '../../features/auth/useValidationLanguage'
import { t as translate, useI18n } from '../../shared/i18n'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router'
import { FormError, RoomsButton, Spinner, TextField } from '../../components'
import { useAuth } from '../../app/auth-context'
import { postLoginPath } from '../../app/guards'
import { googleCompleteRequest } from '../../features/auth/api'
import { AuthFrame } from '../../features/auth/AuthFrame'
import { clearPendingGoogle, readPendingGoogle } from '../../features/auth/pendingGoogle'
import type { PendingGoogle } from '../../features/auth/pendingGoogle'
import { googleProfileSchema } from '../../features/auth/schemas'
import type { GoogleProfileValues } from '../../features/auth/schemas'
import { ApiError } from '../../shared/api'
import { applyApiError } from '../../shared/form-errors'

// /hoan-tat-google (AUTH-18, D-50): phone (required) and name (prefilled) after the first Google login; the email comes
// from Google and is read only. Without a pending sign-up, or once it is older than 15 minutes, the visitor starts again.
export function GoogleProfilePage() {
  const { t } = useI18n()
  const [pending, setPending] = useState<PendingGoogle | null>(() => readPendingGoogle())
  if (!pending) {
    return <AuthFrame titleId="google-profile-title" title={t('auth.google.profileTitle')} description={t('auth.google.expired')}>
      <p className="auth-signup-switch"><Link to="/dang-nhap">{t('auth.backToLogin')}</Link></p>
    </AuthFrame>
  }
  return <ProfileForm pending={pending} onExpired={() => { clearPendingGoogle(); setPending(null) }} />
}

function ProfileForm({ pending, onExpired }: { pending: PendingGoogle; onExpired: () => void }) {
  const { t, lang } = useI18n()
  const { acceptSession } = useAuth()
  const navigate = useNavigate()
  const [formError, setFormError] = useState('')
  const [taken, setTaken] = useState<'phone' | 'email' | null>(null)
  const [takenPhone, setTakenPhone] = useState('')
  const [emailError, setEmailError] = useState('') // the email is read only, so its error is not a form field
  const schema = useMemo(() => googleProfileSchema((key, params) => translate(key, params, lang)), [lang])
  const { register, trigger, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<GoogleProfileValues>({
    resolver: zodResolver(schema),
    defaultValues: { phone: '', fullName: pending.fullName ?? '' },
  })
  useValidationLanguage(lang, errors, trigger)

  // D-51: both ways go through logging into that phone account; there it links Google (AUTH-20) or deletes itself
  // (AUTH-22, a guest). The pending sign-up is dropped: afterwards the visitor presses Google again.
  function toAccount(phone: string) {
    clearPendingGoogle()
    navigate('/dang-nhap?next=%2Ftoi%2Ftai-khoan', { state: { phone } })
  }

  async function onSubmit(values: GoogleProfileValues) {
    setFormError('')
    setTaken(null)
    setEmailError('')
    try {
      const data = await googleCompleteRequest({ signupToken: pending.signupToken, phone: values.phone, fullName: values.fullName })
      const user = acceptSession(data)
      clearPendingGoogle()
      navigate(postLoginPath(user.role, pending.next), { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'GOOGLE_TOKEN_INVALID') return onExpired()
      // AUTH-18 / AUTH-11: the account already exists; the visitor signs in to it first (D-51).
      setTaken(error instanceof ApiError ? error.code === 'PHONE_TAKEN' ? 'phone' : error.code === 'EMAIL_TAKEN' ? 'email' : null : null)
      setTakenPhone(values.phone)
      if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') return setEmailError(error.fields?.email ?? error.message)
      setFormError(applyApiError(error, setError, ['phone', 'fullName'], lang))
    }
  }

  return <AuthFrame titleId="google-profile-title" title={t('auth.google.profileTitle')} description={t('auth.google.profileIntro')}>
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <TextField
        label={t('auth.google.emailFromGoogle')}
        type="email"
        readOnly
        value={pending.email}
        error={emailError || undefined}
      />
      <TextField
        label={t('auth.phone')}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        placeholder={t('auth.phonePlaceholder')}
        disabled={isSubmitting}
        error={errors.phone?.message}
        {...register('phone')}
      />
      <TextField
        label={t('auth.fullName')}
        autoComplete="name"
        disabled={isSubmitting}
        error={errors.fullName?.message}
        {...register('fullName')}
      />
      <div className="auth-login-form-message" aria-live="polite">
        <FormError>{formError}</FormError>
        {taken === 'email' && <p className="auth-signup-switch"><Link to="/dang-nhap">{t('auth.login')}</Link></p>}
        {taken === 'phone' && <div className="auth-google-taken">
          <RoomsButton type="button" variant="outline" onClick={() => toAccount(takenPhone)}>{t('auth.google.takenLink')}</RoomsButton>
          <RoomsButton type="button" variant="outline" onClick={() => toAccount(takenPhone)}>{t('auth.google.takenDelete')}</RoomsButton>
        </div>}
      </div>
      <RoomsButton className="auth-login-submit" type="submit" disabled={isSubmitting}>
        <span>{isSubmitting ? t('auth.google.finishing') : t('auth.google.finish')}</span>
        {isSubmitting ? <Spinner label={t('auth.google.finishing')} /> : <span aria-hidden="true">→</span>}
      </RoomsButton>
    </form>
  </AuthFrame>
}
