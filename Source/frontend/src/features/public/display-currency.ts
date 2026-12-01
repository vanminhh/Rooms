import { useSyncExternalStore } from 'react'
import { formatMoney } from '../../shared/formatters'

export type DisplayCurrency = 'VND' | 'USD'
// Owner-approved illustrative display rate, 01/12/2026. API amounts are integer VND.
export const VND_PER_USD = 26_000
const STORAGE_KEY = 'rooms.display-currency'
const CHANGE_EVENT = 'rooms:display-currency'
let memoryCurrency: DisplayCurrency = 'VND'
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', currencyDisplay: 'code' })

function snapshot(): DisplayCurrency {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'USD' || saved === 'VND') return saved
  } catch { /* Storage can be unavailable in private browsing. */ }
  return memoryCurrency
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}

function setCurrency(next: DisplayCurrency) {
  memoryCurrency = next
  try { localStorage.setItem(STORAGE_KEY, next) } catch { /* Keep the current tab's choice in memory. */ }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function formatDisplayMoney(amount: number, currency: DisplayCurrency): string {
  if (!Number.isSafeInteger(amount)) return '-'
  return currency === 'USD' ? usd.format(amount / VND_PER_USD) : formatMoney(amount)
}

export function usePublicMoney() {
  const currency = useSyncExternalStore(subscribe, snapshot, () => 'VND' as const)
  return { currency, setCurrency, formatMoney: (amount: number) => formatDisplayMoney(amount, currency) }
}
