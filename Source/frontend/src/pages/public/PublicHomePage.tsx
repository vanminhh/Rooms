import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router'
import { IllustrationLabel, RoomSearch, SectionHeading } from '../../components'
import type { RoomSearchValues } from '../../components'
import { getPublicFilters, listFeaturedRooms, listPublicLocations, listPublicRooms, publicQueryKeys } from '../../features/public/api'
import { ListState } from '../../features/public/ListState'
import { HomeBuildingAreas } from '../../features/public/HomeBuildingAreas'
import { HomeResidentStories } from '../../features/public/HomeResidentStories'
import { HomeViewingInvitation } from '../../features/public/HomeViewingInvitation'
import { RoomCard } from '../../features/public/RoomCard'
import { formatMoney } from '../../shared/formatters'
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
    icon: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 12V9m3 3V7m3 5v-2' },
  { number: '02', title: 'home.steps.2.title', body: 'home.steps.2.body',
    icon: 'M18.5 9c0 4.5-6.5 10-6.5 10S5.5 13.5 5.5 9a6.5 6.5 0 1 1 13 0Zm-4.5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM6 22h12' },
  { number: '03', title: 'home.steps.3.title', body: 'home.steps.3.body',
    icon: 'M12.2 14a5 5 0 1 1 0-4H21l1.5 1.5-3 3-2-2-2 2-1.5-.5h-1.8ZM6.5 12h.01' },
] as const

function roomsSearch({ district, maxPrice, roomType }: RoomSearchValues): string {
  const params = new URLSearchParams()
  if (district) params.set('district', district)
  if (maxPrice === '5000000+') params.set('minPrice', '5000000')
  else if (maxPrice) params.set('maxPrice', maxPrice)
  if (roomType) params.set('roomType', roomType)
  return params.toString()
}

export function PublicHomePage() {
  const { lang, t } = useI18n()
  const navigate = useNavigate()
  const homeActions = useOutletContext<{ openHomeModel(): void } | null>()
  // AUTH-22: after deleting the account the visitor lands here with a notice.
  const deleted = (useLocation().state as { notice?: string } | null)?.notice === 'account-deleted'
  const budgets = [2_000_000, 3_000_000, 4_000_000, 5_000_000].map(value => ({ value: String(value), label: t('home.budget.upTo', { amount: formatMoney(value) }) }))
  budgets.push({ value: '5000000+', label: t('home.budget.from', { amount: formatMoney(5_000_000) }) })
  const featured = useQuery({ queryKey: [...publicQueryKeys.featured, lang], queryFn: listFeaturedRooms })
  const locations = useQuery({ queryKey: [...publicQueryKeys.locations, lang], queryFn: listPublicLocations })
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters })
  const availableRoomCount = locations.data?.reduce((sum, item) => sum + item.roomCount, 0)
  const districtCount = locations.data?.length
  const wardCount = locations.data?.reduce((sum, item) => sum + item.wards.length, 0)
  const spotlight = featured.data?.[0]
  const spotlightFilter = { buildingId: spotlight?.buildingId, limit: 1 }
  const vacancies = useQuery({
    queryKey: [...publicQueryKeys.rooms(spotlightFilter), lang],
    queryFn: () => listPublicRooms(spotlightFilter),
    enabled: !!spotlight,
  })
  const statValue = (value: number | undefined) => locations.isError ? '—' : value ?? '…'
  return <>
    {deleted && <p className="auth-notice auth-home-notice" role="status">{t('auth.delete.done')}</p>}
    <div className="home-intro-band">
      <section id="tim-phong" className="public-hero" aria-labelledby="public-home-title">
        <div className="public-hero-copy">
          <p className="rooms-eyebrow">{t('home.hero.styleLabel')}</p>
          <h1 id="public-home-title">{t('home.hero.leading')}<span><em>{t('home.hero.highlight')}</em>{t('home.hero.trailing')}</span></h1>
          <p className="public-hero-intro">{t('home.hero.intro')}</p>
          <div className="home-hero-actions">
            <Link className="public-hero-link" to="/phong">{t('home.findVacant')} <span aria-hidden="true">→</span></Link>
            <button type="button" className="home-hero-model" aria-haspopup="dialog" onClick={() => homeActions?.openHomeModel()}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9" />
              </svg>{t('home.hero.model')}
            </button>
          </div>
          <dl className="public-hero-stats" aria-label={t('home.stats.label')}>
            <div><dt>{statValue(availableRoomCount)}</dt><dd>{t('home.stats.rooms')}</dd></div>
            <div><dt>{statValue(districtCount)}</dt><dd>{t('home.stats.districts')}</dd></div>
            <div><dt>{statValue(wardCount)}</dt><dd>{t('home.stats.wards')}</dd></div>
          </dl>
        </div>
        <div className="public-hero-visual">
          <img className="public-hero-image" src="/images/hero-building.webp" alt={t('home.hero.imageAlt')} />
          <div className="public-hero-availability" aria-live="polite">
            <span className="home-availability-dot" aria-hidden="true" />
            <p><strong>{spotlight?.buildingName ?? t('home.hero.network')}</strong><small>
              {spotlight
                ? (vacancies.data ? t('home.hero.available', { count: vacancies.data.meta.total }) : t('room.name', { code: spotlight.code }))
                : (availableRoomCount === undefined ? t('home.hero.updating') : t('home.hero.available', { count: availableRoomCount }))}
            </small></p>
            <IllustrationLabel>{t('home.illustration')}</IllustrationLabel>
          </div>
        </div>
      </section>

      <div className="public-search">
        <RoomSearch districts={locations.data?.map(item => item.district) ?? []} budgets={budgets}
          districtLabel={t('home.search.district')} budgetLabel={t('home.search.budget')} submitLabel={t('home.search.submit')}
          allDistrictsLabel={t('home.search.allDistricts')} allBudgetsLabel={t('home.search.allBudgets')}
          catalog={{
            roomTypes: catalog.data?.roomTypes.map(item => ({ value: item.code, label: lang === 'en' ? item.labelEn || item.label : item.label })) ?? [],
            roomTypeLabel: t('home.search.roomType'),
            allRoomTypesLabel: catalog.isPending ? t('rooms.filters.loading') : t('home.search.allRoomTypes'),
            availabilityLabel: t('home.search.availability'),
            vacantLabel: t('home.search.vacant'),
            typesDisabled: !catalog.data,
          }}
          onSearch={values => navigate({ pathname: '/phong', search: roomsSearch(values) })} />
        {catalog.isError && !catalog.data && <p className="home-search-error" role="status">
          {t('home.search.typesUnavailable')} <button type="button" onClick={() => void catalog.refetch()}>{t('common.retry')}</button>
        </p>}
      </div>
    </div>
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

    <section className="public-section public-featured" aria-label={t('home.featured.label')}>
      <SectionHeading eyebrow={t('home.featured.eyebrow')} description={t('home.featured.description')}>{t('home.featured.label')}</SectionHeading>
      <p className="public-section-link"><Link to="/phong">{t('home.featured.all')}</Link></p>
      <ListState status={featured.status} error={featured.error} isEmpty={!featured.data?.length}
        loadingLabel={t('rooms.list.loading')} emptyTitle={t('rooms.list.noVacancy')}
        emptyHint={<Link to="/phong">{t('home.featured.all')}</Link>} onRetry={() => void featured.refetch()}>
        <div className="public-grid">
          {featured.data?.map(room => <RoomCard key={room.id} room={room} ctaLabel={t('home.featured.viewing')} />)}
        </div>
      </ListState>
    </section>

    <HomeBuildingAreas locations={locations} />

    <section id="quy-trinh-thue" className="public-process" aria-labelledby="public-process-title">
      <header className="public-process-heading">
        <p className="rooms-eyebrow">{t('home.process.eyebrow')}</p>
        <h2 id="public-process-title">{t('home.process.title')}</h2>
        <p>{t('home.process.intro')}</p>
      </header>
      <ol className="public-step-grid" role="list">
        {steps.map(step => <li key={step.number}>
          <div className="public-step-symbols" aria-hidden="true">
            <span>{step.number}</span>
            <svg viewBox="0 0 24 24" focusable="false"><path d={step.icon} /></svg>
          </div>
          <h3>{t(step.title)}</h3>
          <p>{t(step.body)}</p>
        </li>)}
      </ol>
    </section>
    <HomeResidentStories />
    <HomeViewingInvitation />
  </>
}
