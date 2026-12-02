import { useEffect, useEffectEvent, useState } from 'react'

export function useChatExpired(purgeAt: string | undefined, refresh: () => void) {
  const [expiredAt, setExpiredAt] = useState<string | null>(null)
  const catchUp = useEffectEvent(refresh)
  useEffect(() => {
    if (!purgeAt) return
    const expiry = purgeAt
    const deadline = Date.parse(expiry)
    let timeout: number
    function checkExpiry() {
      window.clearTimeout(timeout)
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        setExpiredAt(expiry)
        catchUp()
      } else {
        timeout = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647))
      }
    }
    timeout = window.setTimeout(checkExpiry, Math.min(Math.max(0, deadline - Date.now()), 2_147_483_647))
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [purgeAt])
  return purgeAt === expiredAt
}
