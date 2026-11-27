// AUTH-18: what /hoan-tat-google needs after a reload. sessionStorage like pendingVerification.ts (gone with the tab);
// the BE refuses the token after 15 minutes (A-30), so an older one is treated as missing here too.
export const GOOGLE_SIGNUP_MS = 15 * 60 * 1000

export interface PendingGoogle {
  signupToken: string
  email: string
  fullName: string | null
  next: string | null
  expiresAt: number
}

const KEY = 'rooms.pendingGoogle'

export function readPendingGoogle(now = Date.now()): PendingGoogle | null {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<PendingGoogle>
    if (typeof v.signupToken !== 'string' || typeof v.email !== 'string' || typeof v.expiresAt !== 'number' || v.expiresAt <= now) return null
    return {
      signupToken: v.signupToken,
      email: v.email,
      fullName: typeof v.fullName === 'string' ? v.fullName : null,
      next: typeof v.next === 'string' ? v.next : null,
      expiresAt: v.expiresAt,
    }
  } catch {
    return null
  }
}

export function writePendingGoogle(value: Omit<PendingGoogle, 'expiresAt'>, now = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...value, expiresAt: now + GOOGLE_SIGNUP_MS }))
  } catch {
    // shortcut: with storage blocked a reload loses the sign-up; the visitor presses the Google button again.
  }
}

export function clearPendingGoogle(): void {
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    // nothing stored, nothing to clear
  }
}
