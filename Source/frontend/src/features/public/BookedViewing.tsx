import type { ReactNode } from 'react'
import { useI18n } from '../../shared/i18n'
import type { OwnViewingView } from '../viewings/api'
import { viewingTime } from '../viewings/time'

const icon = { viewBox: '0 0 24 24', width: 28, height: 28, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
export function CalendarIcon() {
  return <svg {...icon}><path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM8 3v4M16 3v4M4 10h16M9 15l2 2 4-4" /></svg>
}
export function WarningIcon() {
  return <svg {...icon}><path d="M12 4 2.8 19.5h18.4ZM12 10v4M12 17h.01" /></svg>
}

// The guest's existing viewing, named in the booking popups (VIEW-02a, VIEW-16a).
export function BookedViewing({ viewing, children }: { viewing: OwnViewingView; children?: ReactNode }) {
  const { t, lang } = useI18n()
  return <>
    <p>{t('viewing.bookedLead')} <strong>{t('viewing.roomInline', { code: viewing.roomCode })} · {viewing.buildingName}</strong> {t('viewing.bookedAt')} <time dateTime={viewing.visitAt ?? undefined}>{viewingTime(viewing, lang)}</time>.</p>
    {children && <p>{children}</p>}
  </>
}
