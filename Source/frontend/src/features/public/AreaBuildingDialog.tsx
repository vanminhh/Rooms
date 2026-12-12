import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { EditDialog, RoomsButton } from '../../components'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { buildingExterior, getPublicFilters, getPublicRoom, publicQueryKeys } from './api'
import type { PublicBuildingDetail } from './api'
import { labelOf } from './attributes'
import { mapDirections } from './usePublicBuildings'

export function AreaBuildingDialog({ building, onClose }: { building: PublicBuildingDetail; onClose(): void }) {
  const { t, lang } = useI18n()
  const [index, setIndex] = useState(0)
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters, enabled: !!building.amenities.length })
  const rooms = building.rooms.filter(room => room.imageUrl)
  const gallery = useQuery({
    queryKey: ['public', 'area-photos', building.id, ...rooms.map(room => room.id), lang],
    enabled: rooms.length > 0,
    queryFn: async () => (await Promise.all(rooms.map(async room => {
      try {
        const detail = await getPublicRoom(room.id)
        return detail.images.map(image => ({ url: image.url, room: detail.code }))
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return []
        throw error
      }
    }))).flat(),
  })
  const interiors = gallery.data ?? rooms.flatMap(room => room.imageUrl ? [{ url: room.imageUrl, room: room.code }] : [])
  const exterior = buildingExterior(building)
  const photos = exterior
    ? [{ url: exterior, room: '' }, ...new Map(interiors.map(item => [item.url, item])).values()]
    : interiors
  const currentIndex = Math.min(index, Math.max(0, photos.length - 1))
  const photo = photos[currentIndex]
  const caption = photo?.room ? t('areaPhoto.caption', { room: photo.room, building: building.name }) : building.name
  const address = [building.address, building.ward, building.district, t('areas.city')].filter(Boolean).join(', ')
  const directions = building.latitude != null && building.longitude != null
    ? mapDirections({ latitude: building.latitude, longitude: building.longitude }) : null
  return <EditDialog title={building.name} closeLabel={t('nav.close')} onClose={onClose}>
    <div className="area-detail">
      <div className="area-media-column">
        <figure className="area-gallery">
          {photo ? <><img src={photo.url} alt={caption} />
            {photo.room && <figcaption>{caption}</figcaption>}</>
            : <span>{t('areas.noPhotos')}</span>}
          {photos.length > 1 && <div className="area-gallery-controls">
            <button type="button" aria-label={t('room.gallery.previous')} onClick={() => setIndex((currentIndex + photos.length - 1) % photos.length)}>‹</button>
            <span aria-live="polite">{currentIndex + 1} / {photos.length}</span>
            <button type="button" aria-label={t('room.gallery.next')} onClick={() => setIndex((currentIndex + 1) % photos.length)}>›</button>
          </div>}
        </figure>
        {photos.length > 1 && <div className="area-thumbnails">{photos.map((item, position) =>
          <button key={`${position}-${item.url}`} type="button" aria-pressed={currentIndex === position}
            aria-label={item.room ? t('room.gallery.view', { index: position + 1, code: item.room }) : building.name} onClick={() => setIndex(position)}>
            <img src={item.url} alt="" loading="lazy" />
          </button>)}</div>}
      </div>
      <div className="area-address"><p className="rooms-eyebrow">{building.district}</p><p>{address}</p>
        {building.description && <p>{building.description}</p>}
        {catalog.data && building.amenities.length > 0 && <ul className="public-tags">{building.amenities.map(code =>
          <li key={code}>{labelOf(code, catalog.data.amenities, lang)}</li>)}</ul>}
        {gallery.isError && <div role="status">{t('areas.photoError')} <RoomsButton variant="outline" onClick={() => void gallery.refetch()}>{t('common.retry')}</RoomsButton></div>}
        <div className="area-dialog-actions">
          <Link to={`/toa/${building.id}`} className="rooms-button rooms-button--primary">{t('areas.buildingPage')} →</Link>
          {directions && <a href={directions} target="_blank" rel="noopener noreferrer">{t('areas.directions')} ↗</a>}
        </div>
      </div>
    </div>
  </EditDialog>
}

