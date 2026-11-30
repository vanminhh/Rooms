import './social-links.css'
import type { PublicContact } from './api'

type Channels = Pick<PublicContact, 'zaloUrl' | 'facebookUrl' | 'instagramUrl' | 'tiktokUrl'>

export function SocialLinks({ contact }: { contact?: Channels | null }) {
  const channels = [
    { name: 'Facebook', href: contact?.facebookUrl, icon: 'facebook' },
    { name: 'Zalo', href: contact?.zaloUrl, icon: 'zalo' },
    { name: 'Instagram', href: contact?.instagramUrl, icon: 'instagram' },
    { name: 'TikTok', href: contact?.tiktokUrl, icon: 'tiktok' },
  ].filter(channel => channel.href?.startsWith('https://'))
  if (!channels.length) return null
  return <div className="social-links">
    {channels.map(({ name, href, icon }) => <a key={name} href={href ?? undefined} target="_blank" rel="noopener noreferrer"
      aria-label={name} title={name} className={'social-link social-link--' + icon}>
      {icon === 'zalo'
        ? <span className="social-zalo" aria-hidden="true" />
        : icon === 'tiktok' ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M16 2c.3 2.6 1.7 4.4 5 4.8v3.5a10 10 0 0 1-5-1.6v7.1a6.5 6.5 0 1 1-6.4-6.5v3.6a3 3 0 1 0 2.8 3V2z" /></svg>
        : icon === 'instagram' ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
        : <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M14 22v-9h3l.5-3.5H14V7.3c0-1 .3-1.8 1.8-1.8H18V2.4a26 26 0 0 0-2.8-.2c-2.9 0-4.8 1.7-4.8 4.9v2.4H7.3V13h3.1v9z" /></svg>}
      <span className="rooms-visually-hidden">{name}</span>
    </a>)}
  </div>
}
