import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../app/auth-context'
import { RoomsBrand } from '../../components'
import { useI18n } from '../../shared/i18n'
import { NotificationBell } from '../notifications/NotificationBell'
import { listPublicRooms, publicQueryKeys } from './api'
import { usePublicBuildings } from './usePublicBuildings'
import { NearbyPicker } from './NearbyPicker'
import { readNearby } from './nearby-search'
import type { NearbySearch } from './nearby-search'
import { DisplayPreferences } from './DisplayPreferences'
import { usePublicMoney } from './display-currency'
import { ROOM_KEYWORD_LIMIT } from './room-filters'
import './public-discovery-header.css'

export const PUBLIC_VIEWING_HREF = '/timphong#dat-lich'

const iconPaths = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  pin: 'M20 10c0 6-8 11-8 11s-8-5-8-11a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  chevron: 'm6 9 6 6 6-6',
  search: 'M15.5 15.5 21 21 M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  heart: 'M20.8 6.2a4.9 4.9 0 0 0-7 0L12 8 10.2 6.2a4.9 4.9 0 0 0-7 7l1.8 1.9 7 6.2 7-6.2 1.8-1.9a4.9 4.9 0 0 0 0-7Z',
  bell: 'M18 9a6 6 0 0 0-12 0c0 6-2.5 7-2.5 8.5h17C20.5 16 18 15 18 9ZM10 20a2.3 2.3 0 0 0 4 0',
  contact: 'M4 4h16v12H8l-4 4V4Z M8 8h8m-8 4h5',
  calendar: 'M4 6h16v15H4z M8 3v6m8-6v6M4 11h16m-12 5h2m4 0h2',
  door: 'M4 21h16M7 21V3h10v18m-4-8h1',
  buildings: 'M3 21h18M5 21V7h7v14m0-11h7v11M8.5 10v1m0 2v1m0 2v1m7-4v1m0 2v1',
  services: 'm14 6 3 3 4-4a6 6 0 0 1-7.6 7.6l-7 7a2 2 0 0 1-2.8-2.8l7-7A6 6 0 0 1 18 2l-4 4Z',
  model: 'm12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z M4 7.5l8 4.5 8-4.5M12 12v9',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
} as const

type IconName = keyof typeof iconPaths
type Panel = 'categories' | 'locations' | 'search'

function HeaderIcon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={iconPaths[name]} />
  </svg>
}

function catalogHref(keyword: string, ward: string, district: string, newest = false) {
  const params = new URLSearchParams()
  if (keyword) params.set('q', keyword)
  if (ward) params.set('ward', ward)
  if (district) params.set('district', district)
  if (newest) params.set('sort', 'newest')
  const query = params.toString()
  return query ? `/phong?${query}` : '/phong'
}

// UI-21 / PUB-07: the header uses the same searchable catalog and viewing flow as the rest of the public site.
export function PublicDiscoveryHeader({ account }: { account: ReactNode }) {
  const { t } = useI18n()
  const { user, status } = useAuth()
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(pathname === '/phong' || pathname === '/phong/' ? search : '')
  const buildings = usePublicBuildings()
  const ward = buildings.data?.find(location => location.ward === params.get('ward'))?.ward ?? ''
  const district = buildings.data?.find(location => location.district === params.get('district'))?.district ?? ''
  const active = readNearby(params, state?.nearbyPoint)
  const [input, setInput] = useState(() => (params.get('q') ?? '').trim().slice(0, ROOM_KEYWORD_LIMIT))
  const [panel, setPanel] = useState<Panel | null>(null)
  const keyword = input.trim()
  const categoriesId = useId()
  const locationsId = useId()
  const suggestionsId = useId()
  const header = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const locationButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const closePanel = () => setPanel(null)

  useEffect(() => {
    if (!panel) return
    function closeOutside(event: PointerEvent) {
      if (!(event.target instanceof Node) || !header.current?.contains(event.target) || actions.current?.contains(event.target)) {
        setPanel(null)
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [panel])

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape' || !panel) return
    event.preventDefault()
    const trigger = panel === 'categories' ? menuButton : panel === 'locations' ? locationButton : searchInput
    trigger.current?.focus()
    closePanel()
  }

  function searchRooms(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    closePanel()
    if (active) {
      params.delete('page')
      if (keyword) params.set('q', keyword)
      else params.delete('q')
      void navigate({ pathname: '/phong', search: params.toString() }, { state })
    } else void navigate(catalogHref(keyword, ward, district))
    window.scrollTo(0, 0)
  }

  function applyNearby(value?: NearbySearch) {
    for (const key of ['near', 'radius', 'district', 'ward', 'buildingId', 'page']) params.delete(key)
    if (value) { params.set('near', value.id); params.set('radius', String(value.radius)) }
    if (keyword) params.set('q', keyword)
    else params.delete('q')
    closePanel()
    void navigate({ pathname: '/phong', search: params.toString() }, {
      state: value?.id === 'gps' ? { nearbyPoint: value.point } : null,
    })
  }

  const categoryLinks = [
    { label: t('home.findVacant'), href: '/phong', icon: 'door' },
    { label: t('home.header.areas'), href: '/khu-vuc', icon: 'buildings' },
    { label: t('services.title'), href: '/dich-vu', icon: 'services' },
    { label: t('home.header.model'), href: '/timphong#mo-hinh-3d', icon: 'model' },
    { label: t('nav.contact'), href: '/lien-he', icon: 'contact' },
  ] satisfies { label: string; href: string; icon: IconName }[]
  const currentSection = pathname === '/phong' || pathname.startsWith('/phong/') ? '/phong' : pathname.replace(/\/$/, '') + hash
  const showSuggestions = panel === 'search' && !active
  const hasInbox = status === 'ready' && user && !user.mustChangePassword && user.role !== 'GUEST'

  return <header ref={header} className="public-discovery-header" onKeyDown={closeOnEscape} onBlur={event => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) closePanel()
  }}>
    <div className="public-discovery-menu">
      <button ref={menuButton} type="button" className="public-discovery-menu-toggle public-discovery-control"
        aria-label={t('home.header.categories')} aria-expanded={panel === 'categories'} aria-controls={categoriesId}
        onClick={() => setPanel(panel === 'categories' ? null : 'categories')}>
        <HeaderIcon name="menu" />
      </button>
      <div className="public-discovery-panel public-discovery-categories" id={categoriesId} hidden={panel !== 'categories'}>
        <nav aria-label={t('home.header.categories')}>
          <p className="public-discovery-panel-heading">{t('home.header.categories')}</p>
          <ul>{categoryLinks.map(item => <li key={item.href}>
            <a className="public-discovery-option" href={item.href}
              aria-current={currentSection === item.href ? (item.href.includes('#') ? 'location' : 'page') : undefined} onClick={closePanel}>
              <HeaderIcon name={item.icon} /><span>{item.label}</span>
            </a>
          </li>)}</ul>
        </nav>
        <div className="public-discovery-preferences">{panel === 'categories' && <DisplayPreferences inMenu />}</div>
      </div>
    </div>

    <RoomsBrand href="/timphong" label={t('nav.homeLabel')} logoSrc="/images/rooms-logo.webp" onClick={closePanel} />

    <div className="public-discovery-search-tools">
      <div className="public-discovery-location">
        <button ref={locationButton} type="button" className="public-discovery-control public-discovery-location-toggle"
          aria-expanded={panel === 'locations'} aria-controls={locationsId}
          onClick={() => setPanel(panel === 'locations' ? null : 'locations')}>
          <HeaderIcon name="pin" /><span>{active ? `${active.radius} km` : t('home.header.allHanoi')}</span><HeaderIcon name="chevron" />
        </button>
        <div id={locationsId} className="public-discovery-panel public-discovery-locations" hidden={panel !== 'locations'}>
          {panel === 'locations' && <NearbyPicker active={active} onApply={applyNearby} />}
        </div>
      </div>
      <form className="public-discovery-search" role="search" aria-label={t('nav.findRoom')} onSubmit={searchRooms}>
        <div className="public-discovery-search-field">
          <HeaderIcon name="search" />
          <input ref={searchInput} type="search" name="q" autoComplete="off" maxLength={ROOM_KEYWORD_LIMIT}
            aria-label={t('nav.findRoom')} aria-controls={showSuggestions ? suggestionsId : undefined}
            placeholder={t('home.header.searchPlaceholder')} value={input}
            onFocus={() => setPanel('search')} onClick={() => setPanel('search')}
            onChange={event => { setInput(event.currentTarget.value); setPanel('search') }} />
          <button type="submit" className="public-discovery-submit public-discovery-control" aria-label={t('nav.findRoom')}>
            <HeaderIcon name="search" />
          </button>
        </div>
        {showSuggestions && <RoomSuggestions id={suggestionsId} keyword={keyword} ward={ward} district={district}
          onSelect={closePanel} />}
      </form>
    </div>

    <div ref={actions} className="public-discovery-actions" onFocus={closePanel}>
      <a className="public-discovery-control public-discovery-saved" href="/phong?saved=1" aria-label={t('rooms.saved.title')}
        title={t('rooms.saved.title')} aria-current={params.get('saved') === '1' ? 'page' : undefined} onClick={closePanel}>
        <HeaderIcon name="heart" />
      </a>
      {hasInbox ? <NotificationBell inboxHref={user.role === 'TENANT' ? '/thue/thong-bao' : undefined} />
        : status === 'ready' && !user && <a className="public-discovery-control public-discovery-bell" href="/dang-nhap"
          aria-label={t('home.header.signInNotifications')} title={t('home.header.signInNotifications')} onClick={closePanel}>
          <HeaderIcon name="bell" />
        </a>}
      <a className="public-discovery-control public-discovery-contact" href="/lien-he" aria-label={t('nav.contact')}
        aria-current={pathname.replace(/\/$/, '') === '/lien-he' ? 'page' : undefined} onClick={closePanel}>
        <HeaderIcon name="contact" /><span>{t('nav.contact')}</span>
      </a>
      <a className="public-discovery-control public-discovery-book"
        href={PUBLIC_VIEWING_HREF} aria-label={t('home.header.book')}
        aria-current={pathname + hash === PUBLIC_VIEWING_HREF ? 'location' : undefined} onClick={closePanel}>
        <HeaderIcon name="calendar" /><span>{t('home.header.book')}</span>
      </a>
      {account}
    </div>
  </header>
}

function RoomSuggestions({ id, keyword, ward, district, onSelect }: {
  id: string; keyword: string; ward: string; district: string; onSelect: () => void
}) {
  const { t, lang } = useI18n()
  const { formatMoney } = usePublicMoney()
  const [settledKeyword, setSettledKeyword] = useState(keyword)
  useEffect(() => {
    if (keyword === settledKeyword) return
    const timer = window.setTimeout(() => setSettledKeyword(keyword), 260)
    return () => window.clearTimeout(timer)
  }, [keyword, settledKeyword])

  const waiting = keyword !== settledKeyword
  const query = { q: settledKeyword || undefined, ward: ward || undefined, district: district || undefined, sort: 'newest' as const, page: 1, limit: 4 }
  const rooms = useQuery({
    queryKey: [...publicQueryKeys.rooms(query), lang],
    queryFn: () => listPublicRooms(query),
    enabled: !waiting,
    staleTime: 60_000,
    retry: false,
  })

  return <section id={id} aria-labelledby={`${id}-title`}
    className="public-discovery-panel public-discovery-suggestions">
    <div className="public-discovery-panel-heading">
      <h2 id={`${id}-title`}>{t(keyword ? 'rooms.list.results' : 'home.header.suggestions')}</h2>
      <span>{ward || district || t('home.header.hanoi')}</span>
    </div>
    {waiting || rooms.isPending ? <p className="public-discovery-status" role="status">{t('rooms.list.loading')}</p>
      : rooms.isError ? <p className="public-discovery-status" role="status">{t('home.header.suggestionsError')}</p>
        : rooms.data.data.length === 0 ? <p className="public-discovery-status" role="status">{t('rooms.list.empty')}</p>
          : <ul>{rooms.data.data.map(room => <li key={room.id}>
            <a className="public-discovery-result" href={`/phong/${room.id}`} onClick={onSelect}>
              <span className="public-discovery-result-icon"><HeaderIcon name="door" /></span>
              <span className="public-discovery-result-copy">
                <strong>{t('room.name', { code: room.code })} · {room.ward}</strong>
                <small>{room.buildingName} · {formatMoney(room.price)} {t('rooms.price.month')}</small>
              </span>
            </a>
          </li>)}</ul>}
    <a className="public-discovery-result public-discovery-result-all" href={catalogHref(keyword, ward, district, true)} onClick={onSelect}>
      <span className="public-discovery-result-icon"><HeaderIcon name="arrow" /></span>
      <span>{t(keyword ? 'home.header.allResults' : 'home.header.updatedRooms')}</span>
    </a>
  </section>
}
