import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../app/auth-context'
import { ApiError } from '../../shared/api'
import { postLoginPath, safeNext } from '../../app/guards'
import { useI18n } from '../../shared/i18n'
import { googleLoginRequest } from './api'
import { googleClientId, loadGoogle } from './googleClient'
import type { GoogleButtonOptions } from './googleClient'
import { writePendingGoogle } from './pendingGoogle'
import './auth.css'

// KIT-14: Google's own button inside a kit layout. Renders nothing while Google is not configured or its script is
// blocked, so the phone + password form is never held up by it.
export function GoogleButton({ text, busy, onCredential, onUnavailable }: {
  text: GoogleButtonOptions['text']
  busy?: boolean
  onCredential: (idToken: string) => void
  onUnavailable?: () => void
}) {
  const { lang } = useI18n()
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(onCredential)
  const [failed, setFailed] = useState(false)
  const clientId = googleClientId()

  useEffect(() => { latest.current = onCredential })

  useEffect(() => {
    if (!clientId) return
    let alive = true
    loadGoogle().then(id => {
      const node = host.current
      if (!alive || !node) return
      id.initialize({ client_id: clientId, ux_mode: 'popup', callback: r => { if (r.credential) latest.current(r.credential) } })
      while (node.firstChild) node.removeChild(node.firstChild) // a language change renders the button again
      id.renderButton(node, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text, locale: lang })
    }).catch(() => { if (alive) { setFailed(true); onUnavailable?.() } })
    return () => { alive = false }
  }, [clientId, text, lang]) // eslint-disable-line react-hooks/exhaustive-deps -- onUnavailable only reports a failure

  if (!clientId || failed) return null
  return <div ref={host} className="auth-google-button" aria-busy={busy || undefined} />
}

// AUTH-17, AUTH-18: the Google login of /dang-nhap and /dang-ky. "hoặc" + the button; a session goes home as AUTH-06,
// a new Google account goes to /hoan-tat-google. Errors go to the page's form error slot.
export function GoogleLogin({ text, portal, remember, onError }: {
  text: 'signin_with' | 'signup_with'
  portal?: 'TENANT' | 'STAFF'
  remember?: () => boolean
  onError: (message: string, code?: string) => void
}) {
  const { t } = useI18n()
  const { acceptSession } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  if (unavailable || portal === 'STAFF' || !googleClientId()) return null // AUTH-17: never at the staff entry

  async function onCredential(idToken: string) {
    onError('')
    setBusy(true)
    const next = safeNext(params.get('next'))
    try {
      const result = await googleLoginRequest({ idToken, portal, remember: remember?.() ?? false })
      if (result.status === 'LOGGED_IN') {
        const user = acceptSession(result)
        navigate(postLoginPath(user.role, next), { replace: true })
        return
      }
      writePendingGoogle({ signupToken: result.signupToken, email: result.email, fullName: result.fullName, next })
      navigate('/hoan-tat-google')
    } catch (error) {
      // AUTH-17: EMAIL_TAKEN carries its advice in fields.email; there is no email field on this page to put it under.
      if (error instanceof ApiError && error.fields?.email) onError(error.fields.email)
      else onError(error instanceof Error && error.message ? error.message : t('common.apiGeneric'), error instanceof ApiError ? error.code : undefined)
    } finally {
      setBusy(false)
    }
  }

  return <div className="auth-google">
    <p className="auth-google-or"><span>{t('auth.google.or')}</span></p>
    <GoogleButton text={text} busy={busy} onCredential={onCredential} onUnavailable={() => setUnavailable(true)} />
  </div>
}
