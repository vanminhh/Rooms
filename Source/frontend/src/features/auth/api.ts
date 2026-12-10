import { apiRequest } from '../../shared/api'

export type Role = 'BOSS' | 'MANAGER' | 'TENANT' | 'GUEST'

export interface MeBuilding {
  id: number
  code: string
  name: string
}

export interface Me {
  id: number
  role: Role
  phone: string
  fullName: string
  email: string | null
  emailVerified: boolean // The current account email's verification status.
  locale: string // AUTH-15
  mustChangePassword: boolean
  contactPhone: string | null
  zaloUrl: string | null
  facebookUrl: string | null
  googleLinked: boolean // AUTH-20
  googleEmail: string | null // AUTH-20: shown read only
  hasPassword: boolean // D-51: false for an account made through Google, which never deals with passwords
  gender: Gender | null // ACC-15
  dateOfBirth: string | null // ACC-15, YYYY-MM-DD
  buildings?: MeBuilding[] // BOSS and MANAGER only
}

export interface PublicContact {
  tiktokUrl?: string | null
  instagramUrl?: string | null
  phone: string | null
  zaloUrl: string | null
  facebookUrl: string | null
}

export type Gender = 'MALE' | 'FEMALE' | 'OTHER' // ACC-14

export type UpdateMeInput = Partial<Record<'email' | 'contactPhone' | 'zaloUrl' | 'facebookUrl' | 'dateOfBirth', string | null>>
  & { locale?: 'vi' | 'en'; gender?: Gender | null }

// Bodies are built field by field so extra form values (e.g. confirmPassword) are never sent.
export function loginRequest(input: { phone: string; password: string; remember: boolean; portal?: 'TENANT' | 'STAFF' }) {
  return apiRequest<{ accessToken: string; user: Me }>('/auth/login', {
    method: 'POST',
    body: { phone: input.phone, password: input.password, remember: input.remember, portal: input.portal },
  })
}

export function logoutRequest() {
  return apiRequest<null>('/auth/logout', { method: 'POST' })
}

export function getMe() {
  return apiRequest<Me>('/auth/me')
}

export function updateMe(input: UpdateMeInput) {
  return apiRequest<Me>('/auth/me', { method: 'PATCH', body: input })
}

export function changePassword(input: { currentPassword: string; newPassword: string }) {
  return apiRequest<null>('/auth/change-password', {
    method: 'POST',
    body: { currentPassword: input.currentPassword, newPassword: input.newPassword },
  })
}

export function forgotPassword(input: { phone: string } | { email: string }) {
  const body = 'phone' in input ? { phone: input.phone } : { email: input.email }
  return apiRequest<null>('/auth/forgot-password', { method: 'POST', body })
}

export function resetPassword(input: { token: string; newPassword: string }) {
  return apiRequest<null>('/auth/reset-password', {
    method: 'POST',
    body: { token: input.token, newPassword: input.newPassword },
  })
}

// AUTH-11: a new GUEST; the API mails a 6-digit code. Bodies are built field by field.
export function registerRequest(input: { fullName: string; phone: string; email: string; password: string }) {
  return apiRequest<null>('/auth/register', {
    method: 'POST',
    body: { fullName: input.fullName, phone: input.phone, email: input.email, password: input.password },
  })
}

// AUTH-12: the right code verifies the email and signs the guest in.
export function verifyEmailRequest(input: { phone: string; code: string }) {
  return apiRequest<{ accessToken: string; user: Me }>('/auth/verify-email', {
    method: 'POST',
    body: { phone: input.phone, code: input.code },
  })
}

// AUTH-13: always answers 200 with no body, whether or not the phone has an account.
export function resendCodeRequest(input: { phone: string }) {
  return apiRequest<null>('/auth/resend-code', { method: 'POST', body: { phone: input.phone } })
}

// AUTH-21 (D-51): always 200 with no body, whether or not the phone has an account.
export function loginCodeRequest(input: { phone: string; portal?: 'TENANT' | 'STAFF' }) {
  return apiRequest<null>('/auth/login-code', { method: 'POST', body: { phone: input.phone, portal: input.portal } })
}

export function loginCodeVerifyRequest(input: { phone: string; code: string; portal?: 'TENANT' | 'STAFF'; remember: boolean }) {
  return apiRequest<{ accessToken: string; user: Me }>('/auth/login-code/verify', {
    method: 'POST',
    body: { phone: input.phone, code: input.code, portal: input.portal, remember: input.remember },
  })
}

export function getPublicContact() {
  return apiRequest<PublicContact | null>('/public/contact')
}

// AUTH-17, AUTH-18 (D-50): either a session, or the sign-up token for "Cập nhật thông tin" (nothing is created yet).
export type GoogleLoginResult =
  | { status: 'LOGGED_IN'; accessToken: string; user: Me }
  | { status: 'NEEDS_PROFILE'; signupToken: string; email: string; fullName: string | null }

export function googleLoginRequest(input: { idToken: string; portal?: 'TENANT' | 'STAFF'; remember: boolean }) {
  return apiRequest<GoogleLoginResult>('/auth/google', {
    method: 'POST',
    body: { idToken: input.idToken, portal: input.portal, remember: input.remember },
  })
}

export function googleCompleteRequest(input: { signupToken: string; phone: string; fullName: string }) {
  return apiRequest<{ accessToken: string; user: Me }>('/auth/google/complete', {
    method: 'POST',
    body: { signupToken: input.signupToken, phone: input.phone, fullName: input.fullName },
  })
}

// AUTH-20: GUEST and TENANT only; the account email never changes.
export function linkGoogleRequest(input: { idToken: string }) {
  return apiRequest<Me>('/auth/me/google/link', { method: 'POST', body: { idToken: input.idToken } })
}

// AUTH-22: GUEST only; the API checks the phone again and clears the refresh cookie.
export function deleteMeRequest(input: { phone: string }) {
  return apiRequest<null>('/auth/me/delete', { method: 'POST', body: { phone: input.phone } })
}

export function unlinkGoogleRequest() {
  return apiRequest<Me>('/auth/me/google/unlink', { method: 'POST', body: {} })
}
