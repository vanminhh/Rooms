import './social-links.css'
import type { PublicContact } from './api'

type Channels = Pick<PublicContact, 'zaloUrl' | 'facebookUrl'>

export function SocialLinks({ contact, floating = false }: { contact?: Channels | null; floating?: boolean }) {
  const channels = [
    { name: 'Zalo', href: contact?.zaloUrl, icon: 'zalo' },
    { name: 'Facebook', href: contact?.facebookUrl, icon: 'facebook' },
  ].filter(channel => channel.href?.startsWith('https://'))
  if (!channels.length) return null
  return <div className={floating ? 'social-links social-links--floating' : 'social-links'}>
    {channels.map(({ name, href, icon }) => <a key={name} href={href ?? undefined} target="_blank" rel="noopener noreferrer"
      aria-label={name} title={name} className={'social-link social-link--' + icon}>
      {icon === 'zalo'
        ? <span className="social-zalo" aria-hidden="true" />
        : <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M14 22v-9h3l.5-3.5H14V7.3c0-1 .3-1.8 1.8-1.8H18V2.4a26 26 0 0 0-2.8-.2c-2.9 0-4.8 1.7-4.8 4.9v2.4H7.3V13h3.1v9z" /></svg>}
      {!floating && <span>{name}</span>}
    </a>)}
  </div>
}
