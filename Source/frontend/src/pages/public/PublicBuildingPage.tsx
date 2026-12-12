import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { IllustrationLabel } from '../../components'
import { buildingExterior, getPublicBuilding, getPublicFilters, publicQueryKeys } from '../../features/public/api'
import type { PublicBuildingDetail, PublicFiltersView } from '../../features/public/api'
import { labelOf, roomTypeText } from '../../features/public/attributes'
import { ContactCard } from '../../features/public/ContactCard'
import { ListState } from '../../features/public/ListState'
import { RateTable } from '../../features/public/RateTable'
import { RoomCard } from '../../features/public/RoomCard'
import { useSavedRooms } from '../../features/public/saved-rooms'
import '../../features/public/public-listing.css'
import '../../features/public/public-building.css'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { NotFoundPage } from './NotFoundPage'

// PUB-02: a building that is not public, or a bad id, shows the 404 page. No automatic retry, so a 404 shows at once.
export function PublicBuildingPage() {
  const { lang, t } = useI18n()
  const { id } = useParams()
  const buildingId = Number(id)
  const valid = Number.isSafeInteger(buildingId) && buildingId > 0
  const building = useQuery({
    queryKey: [...publicQueryKeys.building(buildingId), 'inventory', lang],
    queryFn: () => getPublicBuilding(buildingId, true),
    enabled: valid, retry: false,
    refetchInterval: query => query.state.status === 'success' ? 60_000 : false,
  })
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters, enabled: building.isSuccess })
  if (!valid || (building.error instanceof ApiError && building.error.status === 404)) return <NotFoundPage />

  return <ListState
    status={building.isFetching ? 'pending' : building.status}
    error={building.error}
    isEmpty={false}
    loadingLabel={t('rooms.building.loading')}
    emptyTitle=""
    onRetry={() => void building.refetch()}
  >
    {building.data && <BuildingDetail building={building.data} catalog={catalog.data} catalogLoading={catalog.isPending} />}
  </ListState>
}

// `catalog` (GET /public/filters) gives the amenity labels (BLD-08); without it a code shows as is.
export function BuildingDetail({ building, catalog, catalogLoading = false }: { building: PublicBuildingDetail; catalog?: PublicFiltersView; catalogLoading?: boolean }) {
  const { lang, t } = useI18n()
  const orderedRooms = [...building.rooms, ...(building.unavailableRooms ?? [])].sort((a, b) =>
    a.floor - b.floor || a.code.localeCompare(b.code, 'vi', { numeric: true }))
  const roomCount = orderedRooms.length
  const vacantCount = building.rooms.length
  const [failedPhoto, setFailedPhoto] = useState<{ id: number; url: string } | null>(null)
  const showRealPhoto = !!building.photoUrl && !(failedPhoto?.id === building.id && failedPhoto.url === building.photoUrl)
  const exterior = buildingExterior(showRealPhoto ? building : { photoUrl: null })
  const saved = useSavedRooms()
  const amenities = catalogLoading ? [] : building.amenities // wait for the labels instead of showing codes
  return <article className="room-catalog public-building">
    <div className="public-listing-intro">
      <nav className="public-building-breadcrumb" aria-label={t('building.breadcrumb')}>
        <Link to="/timphong">{t('room.detail.home')}</Link><span aria-hidden="true">›</span>
        <Link to="/phong">{t('nav.findRoom')}</Link><span aria-hidden="true">›</span>
        <span aria-current="page">{building.name}</span>
      </nav>
      <header className="public-building-hero">
        {exterior && <img className="public-building-exterior" src={exterior}
          alt={showRealPhoto ? building.name : t('home.model.placeholderCaption', { code: building.code, name: building.name })}
          onError={() => { if (showRealPhoto && building.photoUrl) setFailedPhoto({ id: building.id, url: building.photoUrl }) }} />}
        {!showRealPhoto && <IllustrationLabel className="public-building-photo-label">{t('home.illustration')}</IllustrationLabel>}
        <div className="public-building-intro">
          <p className="rooms-eyebrow">{t('building.title', { code: building.code })}</p>
          <h1>{building.name}</h1>
          <p className="public-building-address">{[building.address, building.ward, building.district].filter(Boolean).join(', ')}</p>
          {building.description && <p className="public-building-description">{building.description}</p>}
          <dl className="public-building-facts" aria-label={t('building.facts')}>
            <div><dt>{t('building.area')}</dt><dd>{[building.ward, building.district].filter(Boolean).join(', ')}</dd></div>
            <div><dt>{t('building.water')}</dt><dd>{t(building.waterMode === 'PER_M3' ? 'building.water.meter' : 'building.water.person')}</dd></div>
            <div><dt>{t('building.rooms')}</dt><dd>{vacantCount.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')}</dd></div>
          </dl>
        </div>
      </header>
    </div>

    <section className="public-results" aria-label={t('building.inventory')}>
      <div className="public-results-heading">
        <div className="catalog-result-title">
          <h2 id="public-results-title">{t('building.inventory')}</h2>
          <span>{t('building.inventoryCount', { count: roomCount })}</span>
        </div>
        {vacantCount > 0 && <Link className="rooms-button rooms-button--outline public-building-all-rooms" to={`/phong?buildingId=${building.id}`}>{t('building.viewRooms')}</Link>}
      </div>
      {roomCount > 0
        ? <div className="public-grid public-room-listing">
            {orderedRooms.map(room => {
              const typeLabel = roomTypeText(room, catalog, lang)
              return <RoomCard key={room.id} room={room} ctaLabel={t('rooms.list.viewDetail')} listing={'status' in room
                ? { typeLabel }
                : { typeLabel, saved: saved.ids.includes(room.id), onToggle: () => saved.toggle(room.id) }} />
            })}
          </div>
        : <div className="rooms-empty"><p>{t('building.inventoryEmpty')}</p></div>}
    </section>

    <div className="catalog-side">
      {amenities.length > 0 && <section className="public-building-amenities" aria-labelledby="building-amenities-title">
        <h2 id="building-amenities-title">{t('building.amenities.eyebrow')}</h2>
        <ul className="public-tags">{amenities.map(item => <li key={item}>{labelOf(item, catalog?.amenities, lang)}</li>)}</ul>
      </section>}

      <div className="public-building-panels">
        <section className="public-building-panel" aria-label={t('building.rates')}>
          <RateTable rates={building.rates} upcomingRates={building.upcomingRates} waterMode={building.waterMode} />
        </section>
        {building.contact && <aside className="public-building-panel public-building-contact" aria-label={t('building.contact')}>
          <p className="rooms-eyebrow">{t('building.viewing')}</p>
          <ContactCard contact={building.contact} />
        </aside>}
      </div>
    </div>
  </article>
}
