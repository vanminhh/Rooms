import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import '../components'
import { useQuery } from '@tanstack/react-query'
import { listPublicLocations, publicQueryKeys } from '../features/public/api'
import type { RoomsNavItem } from '../components/Navigation'
import type { EntryChoice } from '../features/public/entry-choice'
import { RoomsFooter, RoomsHeader } from '../components'
import { EntryScreen } from '../features/public/EntryScreen'
import { readEntryChoice, saveEntryChoice } from '../features/public/entry-choice'
import { useAuth } from '../app/auth-context'
import { homeOf } from '../app/guards'
import { ContactInfo } from '../features/auth/ContactInfo'
import { publicContactEmail, usePublicContact } from '../features/auth/usePublicContact'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import './layouts.css'

export function PublicLayout() {
  const { status, user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [choice, setChoice] = useState(readEntryChoice)
  // UI-11 (owner 29/11/2026): / is always the entry screen; the find-room home is /timphong, so Back reaches the screen again.
  const showEntry = pathname === '/'
  const contact = usePublicContact()
  const { lang, setLang, t } = useI18n()
  // UI-11 (owner 21/11/2026): a visitor who chose "Tìm phòng" is a prospective guest, so the corner button offers sign-up (the sign-up page links back to login).
  const account = user
    ? { label: t('nav.myPage'), href: homeOf(user.role) }
    : choice === '/'
      ? { label: t('auth.register'), href: '/dang-ky' }
      : { label: t('nav.login'), href: '/dang-nhap' }
  const locations = useQuery({ queryKey: [...publicQueryKeys.locations, lang], queryFn: listPublicLocations, enabled: !showEntry })
  function remember(picked: EntryChoice) {
    saveEntryChoice(picked)
    setChoice(picked)
  }
  const links: RoomsNavItem[] = [
    { choice: 'entry', label: t('nav.findRoom'), links: [
      { label: t('nav.findRoom'), href: '/timphong', onSelect: () => remember('/') },
      { label: t('nav.tenantEntry'), href: '/thue', onSelect: () => remember('/thue') },
      { label: t('nav.staffEntry'), href: '/ql', onSelect: () => remember('/ql') },
    ] },
    { choice: 'area', label: t('nav.area'), links: locations.data?.length
      ? locations.data.map(({ district }) => ({ label: district, href: '/phong?' + new URLSearchParams({ district }) }))
      : [{ label: t('footer.viewAreas'), href: '/timphong#khu-vuc' }] },
    { choice: 'contact', label: t('nav.contact'), links: [{ label: t('nav.bookViewing'), href: '/phong' }, { label: t('footer.connect'), href: '#lien-he' }] },
    { choice: 'language', label: t(lang === 'vi' ? 'nav.vietnamese' : 'nav.english'), links: [
      { label: t('nav.vietnamese'), href: '', action: true, onSelect: () => setLang('vi') },
      { label: t('nav.english'), href: '', action: true, onSelect: () => setLang('en') },
    ] },
    ...(status === 'loading' ? [] : [account]),
  ]

  return <div className="rooms-theme" data-functional={pathname === '/timphong' ? undefined : ''} onClick={event => handleInternalLinkClick(event, navigate)}>
    <div inert={showEntry}>
    <RoomsHeader
      homeHref="/timphong"
      links={links}
      accountHref={status === 'loading' ? undefined : account.href}
      logoSrc="/images/rooms-logo.webp"
      homeLabel={t('nav.homeLabel')}
      closeLabel={t('nav.close')}
      menuLabel={t('nav.menu')}
      mainNavLabel={t('nav.main')}
      exploreLabel={t('nav.explore')}
    />
    <main className="layout-main"><Outlet /></main>
    <RoomsFooter id="lien-he" description={t('footer.description')} phone={contact.data?.phone} contact={[contact.data?.zaloUrl, contact.data?.facebookUrl, contact.data?.instagramUrl, contact.data?.tiktokUrl].some(url => url?.startsWith('https://')) ? <ContactInfo contact={contact.data ?? null} socialOnly /> : null}
      links={[{ label: t('footer.viewRooms'), href: '/phong' }]} areaLinks={[{ label: t('footer.viewAreas'), href: '/timphong#khu-vuc' }]}
      findTitle={t('footer.support')} findDescription={t('footer.findDescription')}
      email={publicContactEmail}
      contactStatus={contact.isPending ? <span role="status">{t('home.contact.loading')}</span>
        : contact.isError ? <span role="alert">{t('home.contact.error')} <button type="button" onClick={() => void contact.refetch()}>{t('common.retry')}</button></span> : undefined}
      areaTitle={t('footer.areaTitle')} areaDescription={t('footer.areaDescription')}
      contactTitle={t('footer.connect')} contactEmpty={t('footer.contactEmpty')} bottomLocation={t('footer.location')} />
    </div>
    {showEntry && <EntryScreen videoSrc="/videos/rooms-entry.mp4" onChoose={remember} />}
  </div>
}
