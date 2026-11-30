import type { PublicContact } from './api'
import { useI18n } from '../../shared/i18n'
import { SocialLinks } from './SocialLinks'
import './auth.css'

// Only https links are shown (A11): a javascript: or http: value from the API is dropped.
function httpsOnly(url: string | null | undefined): string | null {
  return url?.startsWith('https://') ? url : null
}

export function ContactInfo({ contact, socialOnly = false }: { contact: PublicContact | null; socialOnly?: boolean }) {
  const { t } = useI18n()
  const phone = socialOnly ? null : contact?.phone || null
  const zalo = httpsOnly(contact?.zaloUrl)
  const facebook = httpsOnly(contact?.facebookUrl)
  if (!phone && !zalo && !facebook && !httpsOnly(contact?.instagramUrl) && !httpsOnly(contact?.tiktokUrl)) return null
  return <div className="auth-contact">
    {phone && <p>{t('auth.contact.phone', { phone })}</p>}
    <SocialLinks contact={contact} />
  </div>
}
