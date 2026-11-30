import { useValidationLanguage } from '../../features/auth/useValidationLanguage'
import { t as translate, useI18n } from '../../shared/i18n'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Checkbox, FormError, RoomsButton, Spinner, TextField } from '../../components'
import { useAuth } from '../../app/auth-context'
import { portalOf, postLoginPath, safeNext } from '../../app/guards'
import { loginCodeRequest, loginCodeVerifyRequest } from '../../features/auth/api'
import { AuthFrame } from '../../features/auth/AuthFrame'
import { LoginFormError, type LoginError } from '../../features/auth/LoginFormError'
import { secondsLeft } from '../../features/auth/pendingVerification'
import { forgotSchema, loginCodeSchema } from '../../features/auth/schemas'
import type { ForgotValues, LoginCodeValues } from '../../features/auth/schemas'
import { ApiError } from '../../shared/api'
import { applyApiError } from '../../shared/form-errors'
import '../../features/auth/auth.css'

// /dang-nhap-ma (AUTH-21, D-51): phone, then the 6-digit code mailed to the account's Gmail. The first step always gets the
// same reply, so the page never tells whether the phone has an account.
export function LoginCodePage() {
  const { t, lang } = useI18n()
  const location = useLocation()
  const [params] = useSearchParams()
  const portal = portalOf(params.get('loi-vao'))
  const [sent, setSent] = useState<string | null>(null) // the phone a code was asked for
  const [formError, setFormError] = useState('')
  const schema = useMemo(() => forgotSchema((key, p) => translate(key, p, lang)), [lang])
  const initialPhone = (location.state as { phone?: unknown } | null)?.phone
  const { register, trigger, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ForgotValues>({
    resolver: zodResolver(schema),
    defaultValues: { phone: typeof initialPhone === 'string' ? initialPhone : '' },
  })
  useValidationLanguage(lang, errors, trigger)

  async function onSubmit(values: ForgotValues) {
    setFormError('')
    try {
      await loginCodeRequest({ phone: values.phone, portal })
      setSent(values.phone)
    } catch (error) {
      setFormError(applyApiError(error, setError, ['phone'], lang))
    }
  }

  if (sent) return <CodeStep phone={sent} portal={portal} onBack={() => setSent(null)} />

  return <AuthFrame titleId="login-code-title" title={t('auth.loginCode.title')} description={t('auth.loginCode.phoneIntro')}>
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <TextField
        label={t('auth.phone')}
        type="tel"
        inputMode="numeric"
        autoComplete="username"
        placeholder={t('auth.phonePlaceholder')}
        disabled={isSubmitting}
        error={errors.phone?.message}
        {...register('phone')}
      />
      <div className="auth-login-form-message" aria-live="polite">
        <FormError>{formError}</FormError>
      </div>
      <RoomsButton className="auth-login-submit" type="submit" disabled={isSubmitting}>
        <span>{t('auth.sendCode')}</span>
        {isSubmitting ? <Spinner label={t('auth.sendCode')} /> : <span aria-hidden="true">→</span>}
      </RoomsButton>
      <div className="auth-code-actions">
        <Link to={loginHref(params)}>{t('auth.backToLogin')}</Link>
      </div>
    </form>
  </AuthFrame>
}

// Back to /dang-nhap with the same entry and next.
function loginHref(params: URLSearchParams): string {
  const keep = new URLSearchParams()
  for (const key of ['next', 'loi-vao']) { const value = params.get(key); if (value) keep.set(key, value) }
  const query = keep.toString()
  return query ? `/dang-nhap?${query}` : '/dang-nhap'
}

function CodeStep({ phone, portal, onBack }: { phone: string; portal: 'TENANT' | 'STAFF' | undefined; onBack: () => void }) {
  const { t, lang } = useI18n()
  const { acceptSession } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [formError, setFormError] = useState<LoginError>('')
  const [sending, setSending] = useState(false)
  const [sentAt, setSentAt] = useState(() => Date.now()) // mounted right after the code was asked for
  const [now, setNow] = useState(sentAt)
  const schema = useMemo(() => loginCodeSchema((key, p) => translate(key, p, lang)), [lang])
  const { register, trigger, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<LoginCodeValues>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', remember: false },
  })
  useValidationLanguage(lang, errors, trigger)
  const left = secondsLeft(sentAt, now)

  useEffect(() => {
    if (left === 0) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [left === 0]) // eslint-disable-line react-hooks/exhaustive-deps -- only the running / stopped state matters

  async function onSubmit(values: LoginCodeValues) {
    setFormError('')
    try {
      const data = await loginCodeVerifyRequest({ phone, code: values.code, portal, remember: values.remember })
      const user = acceptSession(data)
      navigate(postLoginPath(user.role, safeNext(params.get('next'))), { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'OTP_INVALID') {
        setError('code', { type: 'server', message: error.message })
        return
      }
      setFormError(error instanceof ApiError && error.code === 'WRONG_PORTAL' && portal
        ? { deniedPortal: portal } : applyApiError(error, setError, ['code'], lang))
    }
  }

  async function resend() {
    setFormError('')
    setSending(true)
    try {
      await loginCodeRequest({ phone, portal })
      const at = Date.now()
      setSentAt(at)
      setNow(at)
    } catch (error) {
      setFormError(applyApiError(error, setError, [], lang))
    } finally {
      setSending(false)
    }
  }

  return <AuthFrame titleId="login-code-title" title={t('auth.loginCode.title')} description={t('auth.loginCode.sent')}>
    <form noValidate onSubmit={handleSubmit(onSubmit)}>
      <TextField
        label={t('auth.code')}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder={t('auth.codePlaceholder')}
        disabled={isSubmitting}
        error={errors.code?.message}
        {...register('code')}
      />
      <Checkbox label={t('auth.remember')} disabled={isSubmitting} {...register('remember')} />
      <div className="auth-login-form-message" aria-live="polite">
        <LoginFormError error={formError} portal={portal} />
      </div>
      <RoomsButton className="auth-login-submit" type="submit" disabled={isSubmitting}>
        <span>{isSubmitting ? t('auth.signingIn') : t('auth.loginCode.submit')}</span>
        {isSubmitting ? <Spinner label={t('auth.signingIn')} /> : <span aria-hidden="true">→</span>}
      </RoomsButton>
      <div className="auth-code-actions">
        <RoomsButton type="button" variant="outline" disabled={sending || left > 0} onClick={resend}>
          {left > 0 ? t('auth.resendCountdown', { seconds: left }) : t('auth.resend')}
        </RoomsButton>
        <button type="button" className="auth-text-button" onClick={onBack}>{t('auth.loginCode.changePhone')}</button>
      </div>
    </form>
  </AuthFrame>
}
