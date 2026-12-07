import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FilterChip, RoomsButton, SectionHeading } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import { getPublicFilters, listPublicLocations, listPublicRooms, publicQueryKeys } from './api'
import type { PublicFiltersView, PublicRoomListItem } from './api'
import { labelOf } from './attributes'
import { ListState } from './ListState'
import { useSavedRooms } from './saved-rooms'
import { RoomPreviewDialog } from './RoomPreviewDialog'
import { allPages } from '../../shared/api'
import { publicBuildingLocations } from './building-locations'
import { listModelBuildings } from './area-buildings'
import './home-vacant-rooms.css'

function VacantRoomCard({ room, catalog, distanceLabel, saved, onToggle, onPreview }: {
  room: PublicRoomListItem
  catalog?: PublicFiltersView
  distanceLabel?: string
  saved: boolean
  onToggle: () => void
  onPreview: (pointer: boolean) => void
}) {
  const { lang, t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const roomName = t('room.name', { code: room.code })
  const type = room.roomType && catalog ? labelOf(room.roomType, catalog.roomTypes, lang) : null
  const tags = [
    ...(room.hasBalcony ? [t('room.balcony')] : []),
    ...(room.hasWindow ? [t('room.window')] : []),
    ...(room.petsAllowed ? [t('home.vacant.pets')] : []),
    ...(catalog ? (room.buildingAmenities ?? []).map(code => labelOf(code, catalog.amenities, lang)) : []),
  ].slice(0, 3)
  return <article className="home-vacancy-card">
    <div className="home-vacancy-media">
      {room.imageUrl
        ? <img src={room.imageUrl} loading="lazy" alt={t('room.imageAlt', { code: room.code, building: room.buildingName })} />
        : <div className="home-vacancy-no-photo"><svg viewBox="0 0 48 48" aria-hidden="true">
          <rect x="5" y="10" width="38" height="29" rx="4" /><circle cx="17" cy="20" r="3" /><path d="m8 35 10-9 6 5 7-9 10 12" />
        </svg><span>{t('room.noPhoto')}</span></div>}
      <span className="home-vacancy-status">{t('home.vacant.badge', { code: room.code })}</span>
      <span className="home-vacancy-price"><strong>{formatMoney(room.price)}</strong><small>{t('rooms.price.month')}</small></span>
    </div>
    <div className="home-vacancy-copy">
      <p className="home-vacancy-building">{room.buildingName} · {t('room.floor')} {room.floor}</p>
      <h3>{roomName} · {room.district}</h3>
      {distanceLabel && <p>{distanceLabel}</p>}
      <dl className="home-vacancy-facts">
        <div><dt>{t('room.area')}</dt><dd>{room.areaM2.toLocaleString('vi-VN')} m²</dd></div>
        {type && <div><dt>{t('room.type')}</dt><dd>{type}</dd></div>}
        <div><dt>{t('room.detail.people')}</dt><dd>{t('room.detail.personUnit', { count: room.maxOccupants })}</dd></div>
      </dl>
      {tags.length > 0 && <ul className="home-vacancy-tags">
        {tags.map(label => <li key={label}><span aria-hidden="true">✓</span> {label}</li>)}
      </ul>}
      <div className="home-vacancy-actions">
        <Link className="home-vacancy-cta" to={`/phong/${room.id}`} onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          event.currentTarget.focus({ preventScroll: true })
          onPreview(event.detail > 0)
        }} aria-label={t('room.jump.book', { code: room.code }) + ' · ' + room.buildingName}>
          {t('home.featured.viewing')}
        </Link>
        <button type="button" aria-pressed={saved}
          aria-label={t(saved ? 'rooms.saved.remove' : 'rooms.saved.add', { room: roomName + ' · ' + room.buildingName })} onClick={onToggle}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z" /></svg>
        </button>
      </div>
    </div>
  </article>
}

export function HomeVacantRooms({ origin }: { origin?: GeolocationCoordinates }) {
  const { lang, t } = useI18n()
  const [district, setDistrict] = useState('')
  const [preview, setPreview] = useState<(PublicRoomListItem & { animateOpen: boolean }) | null>(null)
  const saved = useSavedRooms()
  const locations = useQuery({ queryKey: [...publicQueryKeys.locations, lang], queryFn: listPublicLocations })
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters })
  const limit = publicBuildingLocations.length
  const filter = { page: 1, limit, district: district || undefined }
  const rooms = useQuery({ queryKey: [...publicQueryKeys.rooms(filter), lang], queryFn: () => listPublicRooms(filter) })
  const directory = useQuery({ queryKey: ['public', 'model-buildings', lang], queryFn: listModelBuildings, enabled: !district && !origin })
  const nearby = useQuery({
    queryKey: ['public', 'nearby-vacancies', district, lang],
    enabled: !!origin,
    queryFn: () => allPages(page => listPublicRooms({ page, limit: 100, district: district || undefined })),
  })
  const distances = new Map<string, number>()
  if (origin) {
    const radians = Math.PI / 180
    for (const building of publicBuildingLocations) {
      const center = /!2d([\d.-]+)!3d([\d.-]+)/.exec(building.src)
      if (!center) continue
      const latitude = Number(center[2]) * radians
      const from = origin.latitude * radians
      const deltaLon = (Number(center[1]) - origin.longitude) * radians
      const a = Math.sin((latitude - from) / 2) ** 2 +
        Math.cos(from) * Math.cos(latitude) * Math.sin(deltaLon / 2) ** 2
      distances.set(building.code, 12742 * Math.asin(Math.sqrt(Math.min(1, a))))
    }
  }
  const firstPerBuilding = !district && !origin ? (directory.data ?? []).flatMap(building =>
    [...building.rooms].sort((a, b) => a.price - b.price || a.id - b.id).slice(0, 1)) : []
  const firstIds = new Set(firstPerBuilding.map(room => room.id))
  const showcase = [...firstPerBuilding, ...(rooms.data?.data ?? []).filter(room => !firstIds.has(room.id))].slice(0, limit)
  const visible = origin ? [...nearby.data ?? []].sort((a, b) =>
    (distances.get(a.buildingCode) ?? Infinity) - (distances.get(b.buildingCode) ?? Infinity)) : showcase
  const active = origin ? nearby : rooms
  const total = locations.data?.reduce((sum, item) => sum + item.roomCount, 0) ?? (district ? undefined : rooms.data?.meta.total)
  const moreRooms = { pathname: '/phong', search: district ? new URLSearchParams({ district }).toString() : '' }

  return <section id="phong-trong" className="home-vacancies" aria-labelledby="home-vacancies-title">
    <div className="home-vacancies-heading">
      <SectionHeading eyebrow={t('home.vacant.eyebrow')} description={t('home.vacant.intro')}>
        <span id="home-vacancies-title">{t(origin ? 'nearby.title' : 'home.vacant.title')}</span>
      </SectionHeading>
      <div className="home-vacancies-filters" role="group" aria-label={t('rooms.district.quickLabel')}>
        <FilterChip selected={!district} count={total} onClick={() => setDistrict('')}>{t('home.vacant.all')}</FilterChip>
        {locations.data?.map(item => <FilterChip key={item.district} count={item.roomCount}
          selected={district === item.district} onClick={() => setDistrict(item.district)}>{item.district}</FilterChip>)}
        {district && !locations.data?.some(item => item.district === district) && <FilterChip selected
          count={rooms.data?.meta.total} onClick={() => setDistrict('')}>{district}</FilterChip>}
        {locations.isError && <RoomsButton variant="outline" onClick={() => void locations.refetch()}>{t('home.vacant.retryDistricts')}</RoomsButton>}
      </div>
    </div>
    <ListState status={active.status} error={active.error} isEmpty={!visible?.length}
      loadingLabel={t('rooms.list.loading')} emptyTitle={t(district ? 'rooms.list.empty' : 'rooms.list.noVacancy')}
      onRetry={() => void active.refetch()} emptyHint={<Link to="/phong">{t('home.featured.all')}</Link>}>
      <div className="home-vacancies-grid">
        {visible?.map(room => <VacantRoomCard key={room.id} room={room} catalog={catalog.data}
          distanceLabel={origin && (distances.has(room.buildingCode)
            ? t('nearby.distance', { km: distances.get(room.buildingCode)!.toLocaleString(lang, { maximumFractionDigits: 1 }) })
            : t('nearby.unknown'))}
          saved={saved.ids.includes(room.id)} onToggle={() => saved.toggle(room.id)} onPreview={animateOpen => setPreview({ ...room, animateOpen })} />)}
      </div>
      {!origin && rooms.data && rooms.data.meta.total > rooms.data.data.length &&
        <p className="home-vacancies-more"><Link to={moreRooms}>{t('home.vacant.more', { count: rooms.data.meta.total })} <span aria-hidden="true">→</span></Link></p>}
    </ListState>
    {preview && <RoomPreviewDialog animateOpen={preview.animateOpen} key={preview.id} selection={{ id: preview.id, code: preview.code, building: preview.buildingName }} onClose={() => setPreview(null)} />}
  </section>
}
