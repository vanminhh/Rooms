import { Outlet, useLocation, useNavigate } from 'react-router'
import { useState } from 'react'
import '../components'
import type { RoomsNavItem } from '../components/Navigation'
import type { EntryChoice } from '../features/public/entry-choice'
import { AccountMenu, EditDialog, RoomsFooter, RoomsHeader } from '../components'
import { EntryScreen } from '../features/public/EntryScreen'
import { publicBuildingLocations } from '../features/public/building-locations'
import { saveEntryChoice } from '../features/public/entry-choice'
import { useAuth } from '../app/auth-context'
import { homeOf } from '../app/guards'
import { ContactInfo } from '../features/auth/ContactInfo'
import { useSignOut } from '../features/auth/useSignOut'
import { publicContactEmail, usePublicContact } from '../features/auth/usePublicContact'
import { useI18n } from '../shared/i18n'
import { handleInternalLinkClick } from './internal-links'
import './layouts.css'

export function PublicLayout() {
  const { status, user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // UI-11 (owner 29/11/2026): / is always the entry screen; the find-room home is /timphong, so Back reaches the screen again.
  const showEntry = pathname === '/'
  const isPublicHome = pathname === '/timphong' || pathname === '/timphong/'
  const [modelOpen, setModelOpen] = useState(false)
  if (modelOpen && !isPublicHome) setModelOpen(false)
  const openHomeModel = () => setModelOpen(true)
  const contact = usePublicContact()
  const { lang, setLang, t } = useI18n()
  const { signOut, signingOut } = useSignOut()
  const remember = (picked: EntryChoice) => saveEntryChoice(picked)
  const portalLinks = [
    { label: t('nav.tenantEntry'), href: '/thue', onSelect: () => remember('/thue') },
    { label: t('nav.staffEntry'), href: '/ql', onSelect: () => remember('/ql') },
  ]
  const switchLanguage = () => setLang(lang === 'vi' ? 'en' : 'vi')
  // KIT-17 (owner 01/12/2026): the corner account button replaces the single "Đăng nhập" / "Đăng ký" / "Trang của tôi" link of UI-11.
  const accountItems = user
    ? [
      { label: t('nav.myPage'), href: homeOf(user.role) },
      { label: t('nav.myAccount'), href: homeOf(user.role) + '/tai-khoan' },
      { label: t('nav.signOut'), disabled: signingOut, onSelect: () => void signOut() },
    ]
    : [{ label: t('nav.login'), href: '/dang-nhap' }, { label: t('auth.register'), href: '/dang-ky' }]
  const links: RoomsNavItem[] = isPublicHome ? [
    { label: t('nav.findRoom'), href: '/phong' },
    { label: t('home.header.areas'), href: '/khu-vuc' },
    { label: t('home.header.model'), href: '', action: true, popup: 'dialog', onSelect: openHomeModel },
    { label: t('home.header.book'), href: '/phong' },
    { label: t('nav.contact'), href: '#lien-he' },
  ] : [
    { choice: 'entry', label: t('nav.findRoom'), links: [
      { label: t('nav.findRoom'), href: '/timphong', onSelect: () => remember('/') },
      ...portalLinks,
    ] },
    { label: t('nav.area'), href: '/khu-vuc' },
    { label: t('nav.contact'), href: '#lien-he' },
    { label: t(lang === 'vi' ? 'nav.vietnamese' : 'nav.english'), href: '', action: true, onSelect: switchLanguage },
  ]

  return <div className="rooms-theme" data-functional={isPublicHome || pathname === '/khu-vuc' ? undefined : ''} onClick={event => handleInternalLinkClick(event, navigate)}>
    <div className={isPublicHome ? 'layout-public layout-site layout-public-home' : 'layout-public layout-site'} inert={showEntry}>
    <RoomsHeader
      key={isPublicHome ? 'home' : 'public'}
      homeHref="/timphong"
      currentPath={pathname}
      links={links}
      action={isPublicHome && <a className="rooms-header-cta" href="/phong">{t('home.header.schedule')}</a>}
      account={status === 'loading' ? undefined : <AccountMenu label={t('nav.account')} showLabel={isPublicHome}
        items={isPublicHome ? [...accountItems, ...portalLinks, {
          label: t(lang === 'vi' ? 'nav.english' : 'nav.vietnamese'), onSelect: switchLanguage,
        }] : accountItems} />}
      logoSrc="/images/rooms-logo.webp"
      homeLabel={t('nav.homeLabel')}
      closeLabel={t('nav.close')}
      menuLabel={t('nav.menu')}
      mainNavLabel={t('nav.main')}
      exploreLabel={t('nav.explore')}
    />
    <main className="layout-main"><Outlet context={isPublicHome ? { openHomeModel } : undefined} /></main>
    {isPublicHome && modelOpen && <EditDialog title={t('home.hero.modelSoonTitle')} closeLabel={t('nav.close')} onClose={() => setModelOpen(false)}>
      <p>{t('home.hero.modelSoonBody')}</p>
    </EditDialog>}
    <RoomsFooter id="lien-he" description={t(isPublicHome ? 'footer.home.description' : 'footer.description')} phone={contact.data?.phone} contact={[contact.data?.zaloUrl, contact.data?.facebookUrl, contact.data?.instagramUrl, contact.data?.tiktokUrl].some(url => url?.startsWith('https://')) ? <ContactInfo contact={contact.data ?? null} socialOnly /> : null}
      home={isPublicHome ? {
        phoneLabel: t('footer.home.phone'), emailLabel: t('footer.home.email'),
        bottomLinks: [
          { label: t('footer.home.process'), href: '#quy-trinh-thue' },
          { label: t('home.header.schedule'), href: '#dat-lich' },
        ],
      } : undefined}
      faq={{
        eyebrow: t('footer.support'), title: t('footer.faq.title'),
        action: { label: t('home.findVacant'), href: '/phong' },
        items: [
          { question: t('footer.faq.book'), answer: t('footer.faq.bookAnswer'), link: { label: t('footer.faq.chooseRoom'), href: '/phong' } },
          { question: t('footer.faq.change'), answer: t('footer.faq.changeAnswer'), link: { label: t('footer.appointments'), href: '/toi' } },
          { question: t('footer.faq.invoice'), answer: t('footer.faq.invoiceAnswer'), link: { label: t('footer.faq.openInvoices'), href: '/thue/hoa-don' } },
        ],
      }}
      findTitle={t(isPublicHome ? 'footer.home.services' : 'footer.quickLinks')}
      links={[
        ...(isPublicHome ? [{ label: t('footer.viewRooms'), href: '/phong' }] : []),
        { label: t('footer.appointments'), href: '/toi' },
        { label: t('footer.tenantPortal'), href: '/thue' },
        ...(status === 'loading' ? [] : [user
          ? { label: t('nav.account'), href: homeOf(user.role) + '/tai-khoan' }
          : { label: t('footer.signIn'), href: '/dang-nhap' }]),
      ]}
      areaTitle={t(isPublicHome ? 'footer.home.areas' : 'footer.addresses')}
      bottomLocation={publicBuildingLocations.map(building => ({
        label: t(building.addressKey), href: '/phong?' + new URLSearchParams({ district: building.name }),
      }))}
      areaLinks={[{ label: t('footer.mapLink'), href: '/khu-vuc' }]}
      homeLink={{ label: t('footer.backToSearch'), href: '/timphong#tim-phong' }}
      email={publicContactEmail}
      contactStatus={contact.isPending ? <span role="status">{t('home.contact.loading')}</span>
        : contact.isError ? <span role="alert">{t('home.contact.error')} <button type="button" onClick={() => void contact.refetch()}>{t('common.retry')}</button></span> : undefined}
      contactTitle={t(isPublicHome ? 'footer.home.support' : 'footer.support')} contactEmpty={t('footer.contactEmpty')} />
    </div>
    {showEntry && <EntryScreen videoSrc="/videos/rooms-entry.mp4" onChoose={remember} />}
  </div>
}
