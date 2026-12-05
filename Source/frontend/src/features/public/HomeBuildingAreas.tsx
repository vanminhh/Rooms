import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FormError, IllustrationLabel, RoomsButton, SectionHeading, Spinner } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import { listAreaBuildings } from './area-buildings'
import type { PublicBuildingDetail, PublicLocation } from './api'
import { publicBuildingLocations } from './building-locations'
import { districtImages } from './district-images'
import { buildingExterior } from './api'
import './home-building-areas.css'

type MapLocation = (typeof publicBuildingLocations)[number]

function AreaCard({ location, buildings, count }: {
  location: MapLocation
  buildings: PublicBuildingDetail[]
  count: number | undefined
}) {
  const { t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const district = location.name
  const singleBuilding = buildings.length === 1 ? buildings[0] : undefined
  const rooms = buildings.flatMap(building => building.rooms)
  const lowestPrice = rooms.reduce<number | undefined>(
    (lowest, room) => lowest === undefined || room.price < lowest ? room.price : lowest, undefined,
  )
  const cover = rooms.find(room => room.imageUrl)
  const exterior = buildingExterior(location.code)
  const title = singleBuilding?.name || t('home.showcase.area', { district })
  const addresses = buildings.map(building => [building.address, building.ward].filter(Boolean).join(', ')).filter(Boolean)
  const address = addresses.length ? addresses.join(' · ') : t(location.addressKey)
  return <Link className="home-building-card" to={{ pathname: '/phong', search: new URLSearchParams({ district }).toString() }}>
    <div className="home-building-image">
      {exterior ? <img loading="lazy" src={exterior} alt={district} /> : cover?.imageUrl
        ? <img loading="lazy" src={cover.imageUrl} alt={t('areaPhoto.caption', { room: cover.code, building: cover.buildingName })} />
        : <><img loading="lazy" src={districtImages[district] ?? '/images/rooms-hanoi-exterior.webp'} alt="" />
          <IllustrationLabel>{t('home.illustration')}</IllustrationLabel></>}
      <span className="home-building-district">{t('home.showcase.district', { district })}</span>
    </div>
    <div className="home-building-details">
      <h3>{title}</h3>
      <p className="home-building-address">{address}</p>
      {singleBuilding?.description && <p className="home-building-description">{singleBuilding.description}</p>}
      <div className="home-building-facts">
        {count !== undefined && <span>
          {buildings.length > 0 && count > 0 && <>{t('home.showcase.buildings', { count: buildings.length })} · </>}
          {t('home.district.availableCount', { count })}
        </span>}
        {!!count && lowestPrice !== undefined && <strong>{t('home.showcase.from', { price: formatMoney(lowestPrice) })}</strong>}
      </div>
    </div>
  </Link>
}

export function HomeBuildingAreas({ locations }: { locations: UseQueryResult<PublicLocation[]> }) {
  const { t, lang } = useI18n()
  const directory = useQuery({ queryKey: ['public', 'area-buildings', lang], queryFn: listAreaBuildings })
  const error = locations.error ?? directory.error
  return <section id="khu-vuc" className="home-building-areas" aria-label={t('home.areas.label')}>
    <header className="home-building-intro">
      <SectionHeading eyebrow={t('home.areas.eyebrow')} description={t('home.areas.description')}>{t('home.areas.title')}</SectionHeading>
      <Link className="home-building-map" to="/khu-vuc">{t('home.showcase.map')} <span aria-hidden="true">↗</span></Link>
    </header>
    {locations.isPending && <Spinner label={t('rooms.list.loading')} />}
    {error && <div className="home-building-error">
      <FormError>{error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => {
        if (locations.isError) void locations.refetch()
        if (directory.isError) void directory.refetch()
      }}>{t('common.retry')}</RoomsButton>
    </div>}
    <div className="home-building-grid">
      {publicBuildingLocations.map(location => {
        const buildings = directory.data?.filter(building => building.district === location.name) ?? []
        const count = locations.data
          ? locations.data.find(item => item.district === location.name)?.roomCount ?? 0
          : directory.data ? buildings.reduce((sum, building) => sum + building.rooms.length, 0) : undefined
        return <AreaCard key={location.name} location={location} buildings={buildings} count={count} />
      })}
    </div>
  </section>
}
