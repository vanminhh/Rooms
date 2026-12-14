import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { PointerEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { RoomSearch } from '../../components'
import type { RoomSearchValues } from '../../components'
import { getPublicFilters, listPublicLocations, publicQueryKeys } from '../../features/public/api'
import { HomeBuildingAreas } from '../../features/public/HomeBuildingAreas'
import { HomeModelExplorer } from '../../features/public/HomeModelExplorer'
import { HomeResidentStories } from '../../features/public/HomeResidentStories'
import { HomeVacantRooms } from '../../features/public/HomeVacantRooms'
import { HomeViewingInvitation } from '../../features/public/HomeViewingInvitation'
import { HomeStudentPromo } from '../../features/public/HomeStudentPromo'
import { wardLocations } from '../../features/public/ward-locations'
import { useSearchPresets } from '../../features/public/search-presets'
import { useI18n } from '../../shared/i18n'
import '../../features/public/home-lower.css'
import '../../features/public/home-search-stitch.css'
import '../../features/public/public-home-reasons.css'
import '../../features/auth/auth.css'
import '../../features/public/home-hero.css'

const reasons = [
  { title: 'home.reasons.1.title', body: 'home.reasons.1.body', note: 'home.reasons.1.note',
    icon: 'M6 17V4l2 1 2-1 2 1 2-1 2 1 2-1v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1h10v1a2 2 0 0 0 2 2M9 9h6m-6 4h4', noteIcon: 'm5 12 4 4 10-10' },
  { title: 'home.reasons.2.title', body: 'home.reasons.2.body', note: 'home.reasons.2.note',
    icon: 'M4 6h16v15H4zM4 10h16M8 3v4m8-4v4M8 14h1m3 0h1m3 0h1m-9 3h1m3 0h1', noteIcon: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2' },
  { title: 'home.reasons.3.title', body: 'home.reasons.3.body', note: 'home.reasons.3.note',
    icon: 'm3 10 9-7 9 7M5 9v11h14V9M9 20v-7h6v7', noteIcon: 'M4 4h16v16H4zM4 14h8V4m0 10v6' },
  { title: 'home.reasons.4.title', body: 'home.reasons.4.body', note: 'home.reasons.4.note',
    icon: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0m-6.5-2.5-1.3 3.7-3.7 1.3 1.3-3.7z', noteIcon: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0m-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0' },
] as const

const steps = [
  { number: '01', title: 'home.steps.1.title', body: 'home.steps.1.body',
    image: '/images/rental-01-chon-phong.jpg',
    icon: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 12V9m3 3V7m3 5v-2' },
  { number: '02', title: 'home.steps.2.title', body: 'home.steps.2.body',
    image: '/images/rental-02-dat-lich.jpg',
    icon: 'M18.5 9c0 4.5-6.5 10-6.5 10S5.5 13.5 5.5 9a6.5 6.5 0 1 1 13 0Zm-4.5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM6 22h12' },
  { number: '03', title: 'home.steps.3.title', body: 'home.steps.3.body',
    image: '/images/rental-03-nhan-phong.jpg',
    icon: 'M12.2 14a5 5 0 1 1 0-4H21l1.5 1.5-3 3-2-2-2 2-1.5-.5h-1.8ZM6.5 12h.01' },
] as const

function positionStepPreview(event: PointerEvent<HTMLLIElement>) {
  if (event.pointerType !== 'mouse') return
  const card = event.currentTarget
  const bounds = card.getBoundingClientRect()
  const previewHeight = Math.min(280, bounds.width * 0.86) * 2 / 3
  const spaceBelow = window.innerHeight - bounds.bottom
  card.dataset.previewSide = bounds.top < previewHeight + 32 && spaceBelow > bounds.top ? 'below' : 'above'
  card.style.setProperty('--preview-x', `${event.clientX - bounds.left}px`)
  card.style.setProperty('--preview-tilt', `${Math.max(-8, Math.min(8, event.movementX * 0.25))}deg`)
  card.dataset.preview = 'on'
}

function roomsSearch({ district, maxPrice, area, roomType }: RoomSearchValues): string {
  const params = new URLSearchParams()
  if (district) params.set('ward', district)
  if (maxPrice === '5000000+') params.set('minPrice', '5000000')
  else if (maxPrice) params.set('maxPrice', maxPrice)
  if (area?.endsWith('+')) params.set('minArea', area.slice(0, -1))
  else if (area) params.set('maxArea', area)
  if (roomType) params.set('roomType', roomType)
  return params.toString()
}

export function PublicHomePage() {
  const { prices: budgets, areas } = useSearchPresets()
  const { lang, t } = useI18n()
  const [origin, setOrigin] = useState<GeolocationCoordinates>()
  const [geoStatus, setGeoStatus] = useState<'idle' | 'waiting' | 'error'>('idle')
  function findNearby() {
    if (!navigator.geolocation) { setGeoStatus('error'); return }
    setGeoStatus('waiting')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setOrigin(coords)
      setGeoStatus('idle')
      document.getElementById('phong-trong')?.scrollIntoView({ block: 'start' })
    }, () => setGeoStatus('error'), { timeout: 15000, maximumAge: 60000 })
  }
  const navigate = useNavigate()
  // AUTH-22: after deleting the account the visitor lands here with a notice.
  const deleted = (useLocation().state as { notice?: string } | null)?.notice === 'account-deleted'
  const locations = useQuery({ queryKey: [...publicQueryKeys.locations, lang], queryFn: listPublicLocations })
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters })
  const availableRoomCount = locations.data?.reduce((sum, item) => sum + item.roomCount, 0)
  const districts = wardLocations(locations.data ?? []).filter(item => item.roomCount > 0).map(item => item.ward)
  const summary = availableRoomCount === undefined ? t('home.hero.network')
    : districts.length ? t('home.hero.inventory', { count: availableRoomCount, districts: new Intl.ListFormat(lang).format(districts) })
    : t('home.hero.available', { count: availableRoomCount })
  return <>
    {deleted && <p className="auth-notice auth-home-notice" role="status">{t('auth.delete.done')}</p>}
    <HomeStudentPromo />
    <div className="home-intro-band">
      <section id="tim-phong" className="public-hero" aria-labelledby="public-home-title">
        <div className="public-hero-copy">
          <p className="rooms-eyebrow">{t('home.hero.styleLabel')}</p>
          <h1 id="public-home-title">{t('home.hero.leading')}<span><em>{t('home.hero.highlight')}</em>{t('home.hero.trailing')}</span></h1>
          <p className="public-hero-intro">{t('home.hero.intro')}</p>
          <p className="home-hero-inventory">{summary}</p>
          <div className="home-hero-actions">
            <button type="button" className="public-hero-link" disabled={geoStatus === 'waiting'} onClick={findNearby}>
              {t(geoStatus === 'waiting' ? 'nearby.wait' : 'nearby.find')} <span aria-hidden="true">→</span>
            </button>
            <a className="home-hero-model" href="#mo-hinh-3d">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9" />
              </svg>{t('home.hero.model')}
            </a>
          </div>
          {geoStatus === 'error' && <p role="status">{t('nearby.error')} <Link to="/phong">{t('home.findVacant')}</Link></p>}
        </div>
        <figure className="public-hero-visual">
          <img className="public-hero-image" src="/images/hero-building.webp" alt={t('home.hero.imageAlt')} />

        </figure>
      </section>

      <div className="public-search">
        <RoomSearch districts={wardLocations(locations.data ?? []).map(item => item.ward)} budgets={budgets}
          districtLabel={t('home.search.district')} budgetLabel={t('home.search.budget')} submitLabel={t('home.search.submit')}
          allDistrictsLabel={t('home.search.allDistricts')} allBudgetsLabel={t('home.search.allBudgets')}
          catalog={{
            roomTypes: catalog.data?.roomTypes.map(item => ({ value: item.code, label: lang === 'en' ? item.labelEn || item.label : item.label })) ?? [],
            roomTypeLabel: t('home.search.roomType'),
            allRoomTypesLabel: catalog.isPending ? t('rooms.filters.loading') : t('home.search.allRoomTypes'),
            typesDisabled: !catalog.data,
            areas, areaLabel: t('room.area'), allAreasLabel: t('rooms.filters.allAreas'),
          }}
          onSearch={values => navigate({ pathname: '/phong', search: roomsSearch(values) })} />
        {catalog.isError && !catalog.data && <p className="home-search-error" role="status">
          {t('home.search.typesUnavailable')} <button type="button" onClick={() => void catalog.refetch()}>{t('common.retry')}</button>
        </p>}
      </div>
    </div>
    <HomeVacantRooms origin={origin} />
    <section className="public-home-reasons" aria-labelledby="public-reasons-title">
      <header className="public-home-reasons-intro">
        <span className="public-home-reasons-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="m2 9 4-5h12l4 5-10 12zM2 9h20M7 9l3-5m7 5-3-5M7 9l5 12 5-12" /></svg>
        </span>
        <h2 id="public-reasons-title">{t('home.reasons.title')}</h2>
        <p>{t('home.reasons.intro')}</p>
      </header>
      <div className="public-home-reasons-grid">
        {reasons.map(reason => <article className="public-home-reason" key={reason.title}>
          <span className="public-home-reason-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d={reason.icon} /></svg></span>
          <h3>{t(reason.title)}</h3>
          <p>{t(reason.body)}</p>
          <small>{t(reason.note)} <svg viewBox="0 0 24 24" aria-hidden="true"><path d={reason.noteIcon} /></svg></small>
        </article>)}
      </div>
    </section>

    <HomeModelExplorer />
    <HomeBuildingAreas />

    <section id="quy-trinh-thue" className="public-process" aria-labelledby="public-process-title">
      <header className="public-process-heading">
        <p className="rooms-eyebrow">{t('home.process.eyebrow')}</p>
        <h2 id="public-process-title">{t('home.process.title')}</h2>
        <p>{t('home.process.intro')}</p>
      </header>
      <ol className="public-step-grid" role="list">
        {steps.map(step => <li key={step.number} onPointerEnter={positionStepPreview} onPointerMove={positionStepPreview}
          onPointerLeave={event => { delete event.currentTarget.dataset.preview }}>
          <div className="public-step-symbols" aria-hidden="true">
            <span>{step.number}</span>
            <svg viewBox="0 0 24 24" focusable="false"><path d={step.icon} /></svg>
          </div>
          <h3>{t(step.title)}</h3>
          <p>{t(step.body)}</p>
          <img className="public-step-preview" src={step.image} alt="" loading="lazy" width="672" height="448" />
        </li>)}
      </ol>
    </section>
    <HomeResidentStories />
    <HomeViewingInvitation />
  </>
}
