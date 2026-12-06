import { useEffect, useState } from 'react'
import { staffChatVi as copy } from '../../shared/i18n/vi'

const zone = 'Asia/Ho_Chi_Minh'
const dayMs = 86_400_000
const hanoiOffset = 7 * 3_600_000
const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: zone })
const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone })

function startOfToday() {
  return Math.floor((Date.now() + hanoiOffset) / dayMs) * dayMs - hanoiOffset
}

export function useStaffChatDay() {
  const [day, setDay] = useState(startOfToday)
  useEffect(() => {
    const refresh = () => setDay(startOfToday())
    const timer = window.setTimeout(refresh, Math.max(0, day + dayMs - Date.now()))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [day])
  return day
}

export function staffChatStamp(iso: string, now = Date.now()) {
  const instant = new Date(iso)
  if (!Number.isFinite(instant.getTime())) return undefined
  const day = date.format(instant)
  const clock = time.format(instant)
  const today = date.format(now)
  let preview = day.slice(6) === today.slice(6) ? day.slice(0, 5) : day
  let heading = day
  if (day === today) {
    preview = clock
    heading = `${copy.today}, ${day}`
  } else if (day === date.format(now - dayMs)) {
    preview = copy.yesterday
    heading = `${copy.yesterday}, ${day}`
  }
  return { day, clock, full: `${clock} · ${day}`, preview, heading }
}

export function chatInitials(name: string) {
  const words = name.trim().split(/\s+/)
  return (words[0].charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : '')).toLocaleUpperCase('vi')
}
