import type { ReactElement } from 'react'
import type { PublicRoomDetail } from './api'
import { useI18n } from '../../shared/i18n'

// BLD-04: the manager's contact as the API gives it; a missing link is left out, never shown empty.
export function ContactCard({ contact }: { contact: PublicRoomDetail['contact'] }): ReactElement | null {
  const { t } = useI18n()
  if (!contact) return null
  return <section className="public-contact">
    <h3>{t('room.contact.title')}</h3>
    <p><a href={`tel:${contact.phone}`}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="m5 3 4 4-2 3a16 16 0 0 0 7 7l3-2 4 4-2 3C10 21 3 14 2 5l3-2Z" />
      </svg>
      {contact.phone}
    </a></p>
    {contact.zaloUrl && <p><a href={contact.zaloUrl} target="_blank" rel="noreferrer">{t('room.contact.zalo')}</a></p>}
    {contact.facebookUrl && <p><a href={contact.facebookUrl} target="_blank" rel="noreferrer">Facebook</a></p>}
  </section>
}
