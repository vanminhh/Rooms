// AUTH-17..AUTH-20, D-50, KIT-14: Google Identity Services (the "Sign in with Google" button), loaded only when needed.

// Set by vite.config.ts from VITE_GOOGLE_CLIENT_ID. Read through typeof so the Node tests (no Vite) see '' or a test value.
declare const __GOOGLE_CLIENT_ID__: string | undefined

export function googleClientId(): string {
  return typeof __GOOGLE_CLIENT_ID__ === 'string' ? __GOOGLE_CLIENT_ID__.trim() : ''
}

export interface GoogleButtonOptions {
  type: 'standard'
  theme: 'outline'
  size: 'large'
  shape: 'pill'
  text: 'signin_with' | 'signup_with' | 'continue_with'
  locale: string
  width?: number
}

export interface GoogleAccountsId {
  initialize(config: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: 'popup' }): void
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void
}

declare global {
  interface Window { google?: { accounts?: { id?: GoogleAccountsId } } }
}

const SCRIPT_URL = 'https://accounts.google.com/gsi/client'
let loading: Promise<GoogleAccountsId> | null = null

/** Loads Google's script once per page. A failure (ad blocker, offline) can be retried on the next mount. */
export function loadGoogle(): Promise<GoogleAccountsId> {
  const ready = window.google?.accounts?.id
  if (ready) return Promise.resolve(ready)
  loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => {
      const id = window.google?.accounts?.id
      if (id) resolve(id)
      else { loading = null; reject(new Error('Google sign-in did not load')) }
    }
    script.onerror = () => { loading = null; reject(new Error('Google sign-in did not load')) }
    document.head.appendChild(script)
  })
  return loading
}
