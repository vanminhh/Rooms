import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './Navigation.css'

export type RoomsLink = { label: string; href: string; onSelect?: () => void; action?: boolean }
/** A header item that opens its links on click (KIT-15). */
export type RoomsLinkGroup = { label: string; links: RoomsLink[]; choice?: 'entry' | 'area' | 'contact' | 'language' }
export type RoomsNavItem = RoomsLink | RoomsLinkGroup

const isAuthEntry = (href: string) => href === '/dang-nhap' || href === '/dang-ky'
const isGroup = (item: RoomsNavItem): item is RoomsLinkGroup => 'links' in item
// Section roots such as '/' or '/ql' match only exactly, so they do not claim every page under them.
const matchesPath = (href: string, path?: string) => path !== undefined && (path === href || (href.split('/').length > 2 && path.startsWith(`${href}/`)))

type RoomsHeaderProps = {
  links: RoomsNavItem[]
  /** Current pathname: the link (or group holding it) is marked as current. */
  currentPath?: string
  supplementalLinks?: RoomsLink[]
  accountHref?: string
  action?: ReactNode
  homeHref?: string
  logoSrc?: string
  homeLabel?: string
  closeLabel?: string
  menuLabel?: string
  mainNavLabel?: string
  exploreLabel?: string
  /** A workspace uses section links in a rail, with utilities always visible above the content. */
  workspace?: { icons: Record<string, ReactNode>; search: ReactNode }
}

export function RoomsHeader({ links, currentPath, supplementalLinks = [], accountHref, action, homeHref = '/', logoSrc, workspace,
  homeLabel = 'Rooms — Trang chủ', closeLabel = 'Đóng', menuLabel = 'Menu', mainNavLabel = 'Điều hướng chính', exploreLabel = 'Khám phá', // i18n-allow: Vietnamese kit defaults preserve existing callers.
}: RoomsHeaderProps) {
  const [open, setOpen] = useState(false)
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const panelId = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const header = useRef<HTMLElement>(null)

  useEffect(() => {
    if (openGroup === null) return
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.rooms-nav-group')) setOpenGroup(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [openGroup])

  function closeMenu() {
    setOpen(false)
    setOpenGroup(null)
  }

  useEffect(() => {
    if (!open || !workspace) return
    const closeOutside = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open, workspace])

  const brand = <a className="rooms-brand" href={homeHref} aria-label={homeLabel} onClick={closeMenu}>
    {logoSrc && <span className="rooms-brand-mark" aria-hidden="true"><img src={logoSrc} alt="" /></span>}
    <span className="rooms-brand-wordmark"><strong>ROOMS</strong><small>APARTMENTS HANOI</small></span>
  </a>

  if (workspace) return <header ref={header} className="workspace-header" onKeyDown={event => {
    if (event.key === 'Escape' && open) { closeMenu(); toggle.current?.focus() }
  }}>
    <div className="workspace-rail">
      {brand}
      <button type="button" ref={toggle} className="workspace-menu" aria-label={open ? closeLabel : menuLabel}
        aria-controls={panelId} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
      </button>
      <nav id={panelId} className={open ? 'workspace-nav is-open' : 'workspace-nav'} aria-label={mainNavLabel}>
        {links.map(item => {
          const first = isGroup(item) ? item.links[0] : item
          if (!first || first.href === accountHref) return null
          const active = isGroup(item) ? item.links.some(link => matchesPath(link.href, currentPath)) : matchesPath(item.href, currentPath)
          return <a key={item.label} href={first.href} aria-current={active ? (first.href === currentPath ? 'page' : 'location') : undefined} onClick={closeMenu}>
            {workspace.icons[item.label]}{item.label}
          </a>
        })}
      </nav>
    </div>
    <div className="workspace-tools" onClick={closeMenu}>{workspace.search}{action}</div>
  </header>

  return <header ref={header} className={links.some(item => isGroup(item) && item.choice) ? "rooms-header public-header" : "rooms-header"} onKeyDown={event => {
    if (event.key === 'Escape' && openGroup !== null) {
      header.current?.querySelector<HTMLButtonElement>(`[data-group="${CSS.escape(openGroup)}"]`)?.focus()
      setOpenGroup(null)
    } else if (event.key === 'Escape' && open) {
      closeMenu()
      toggle.current?.focus()
    }
  }}>
    {brand}
    <button ref={toggle} className="rooms-menu-toggle" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <span>{open ? closeLabel : menuLabel}</span><span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    <div id={panelId} className={open ? 'rooms-header-panel is-open' : 'rooms-header-panel'}>
      <nav className="rooms-nav" aria-label={mainNavLabel}>
        {links.map((item, index) => isGroup(item)
          ? <RoomsNavGroup key={`group-${item.label}`} group={item} currentPath={currentPath} open={openGroup === item.label}
            onToggle={() => setOpenGroup(value => value === item.label ? null : item.label)} onNavigate={closeMenu} />
          : item.action ? <button key={`action-${index}`} type="button" className="rooms-nav-group-toggle" onClick={() => { item.onSelect?.(); closeMenu() }}>{item.label}</button>
          : <a className={isAuthEntry(item.href) ? 'rooms-account-link rooms-button rooms-button--primary' : item.href === accountHref ? 'rooms-account-link' : undefined} key={`${item.label}-${item.href}`} href={item.href}
            aria-current={matchesPath(item.href, currentPath) ? 'page' : undefined} onClick={closeMenu}>{isAuthEntry(item.href) && <svg className="rooms-account-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{item.href === '/dang-nhap' ? <path d="M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5" /> : <><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a7 7 0 0 1 14 0v2M20 7v6m-3-3h6" /></>}</svg>}{item.label}</a>)}
      </nav>
      {supplementalLinks.length > 0 && <nav className="rooms-nav rooms-nav--supplemental" aria-label={exploreLabel}>
        {supplementalLinks.map(link => <a key={`${link.label}-${link.href}`} href={link.href} onClick={closeMenu}>{link.label}</a>)}
      </nav>}
      {action && <div className="rooms-header-action" onClick={closeMenu}>{action}</div>}
    </div>
  </header>
}

function RoomsNavGroup({ group, currentPath, open, onToggle, onNavigate }: {
  group: RoomsLinkGroup; currentPath?: string; open: boolean; onToggle: () => void; onNavigate: () => void
}) {
  const listId = useId()
  const current = group.links.some(link => matchesPath(link.href, currentPath))
  return <div data-header-choice={group.choice} className={current ? 'rooms-nav-group is-current' : 'rooms-nav-group'}>
    <button type="button" className="rooms-nav-group-toggle" data-group={group.label} aria-expanded={open} aria-controls={listId} onClick={onToggle}>
      {group.label}{group.choice ? <svg className="rooms-choice-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 6l5 5 5-5" /></svg> : <span aria-hidden="true">{open ? '−' : '+'}</span>}
    </button>
    <ul id={listId} className="rooms-nav-group-list" hidden={!open}>
      {group.links.map(link => <li key={`${link.label}-${link.href}`}>
        {link.action ? <button type="button" data-choice-option="" onClick={() => { link.onSelect?.(); onNavigate() }}>{link.label}</button> : <a data-choice-option="" className={group.choice === 'contact' ? 'rooms-header-cta' : undefined} href={link.href} aria-current={matchesPath(link.href, currentPath) ? 'page' : undefined} onClick={() => { link.onSelect?.(); onNavigate() }}>{link.label}</a>}
      </li>)}
    </ul>
  </div>
}

export function RoomsFooter({ description, contact, phone, email, contactStatus, links = [], areaLinks = [], id,
  findTitle = 'Tìm phòng', findDescription = 'Xem phòng đang trống và chọn lịch hẹn phù hợp.', // i18n-allow: Vietnamese kit defaults preserve existing callers.
  areaTitle = 'Khu vực', areaDescription = 'Khám phá các tòa nhà tại Hà Nội theo khu vực.', // i18n-allow: Vietnamese kit defaults preserve existing callers.
  contactTitle = 'Liên hệ', contactEmpty = 'Thông tin đang được cập nhật.', bottomLocation = 'Hà Nội · Việt Nam', // i18n-allow: Vietnamese kit defaults preserve existing callers.
}: { description: string; contact: ReactNode; phone?: string | null; email?: string; contactStatus?: ReactNode; links?: RoomsLink[]; areaLinks?: RoomsLink[]; id?: string;
  findTitle?: string; findDescription?: string; areaTitle?: string; areaDescription?: string;
  contactTitle?: string; contactEmpty?: string; bottomLocation?: string | string[] }) {
  return <footer className="rooms-footer" id={id}>
    <section className="rooms-footer-intro" aria-labelledby="rooms-footer-brand">
      <img className="rooms-footer-mark" src="/images/rooms-logo.webp" width="52" height="52" alt="" loading="lazy" />
      <p className="rooms-footer-brand" id="rooms-footer-brand">ROOMS</p>
      <p className="rooms-footer-wordmark">APARTMENTS HANOI</p>
      <p>{description}</p>
      {Array.isArray(bottomLocation)
        ? <ul className="rooms-footer-addresses">{bottomLocation.map(address => <li key={address}>{address}</li>)}</ul>
        : <p>{bottomLocation}</p>}
    </section>
    <section className="rooms-footer-help">
      <h2>{findTitle}</h2>
      {contactStatus}
      {phone && <a className="rooms-footer-phone" href={`tel:${phone}`}>{phone}</a>}
      {email && <a className="rooms-footer-email" href={`mailto:${email}`}>{email}</a>}
    </section>
    <section className="rooms-footer-contact">
      <h2>{contactTitle}</h2>
      {contact || <p>{contactEmpty}</p>}
    </section>
    <div className="rooms-footer-bottom">
      <div className="rooms-footer-links">
        {links.length > 0 && <nav aria-label={findTitle} title={findDescription}>{links.map(link => <a key={`${link.label}-${link.href}`} href={link.href}>{link.label}</a>)}</nav>}
        {areaLinks.length > 0 && <nav aria-label={areaTitle} title={areaDescription}>{areaLinks.map(link => <a key={`${link.label}-${link.href}`} href={link.href}>{link.label}</a>)}</nav>}
      </div>
      <span>© ROOMS Apartments Hanoi</span>
    </div>
  </footer>
}
