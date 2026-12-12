import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { EditDialog, RoomsButton, StatusBadge } from '../../components'
import { ApiError } from '../../shared/api'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import { getPublicFilters, getPublicRoom, publicQueryKeys } from './api'
import { labelOf, roomAttributeFacts } from './attributes'
import './room-preview-dialog.css'

export type RoomPreviewSelection = { id?: number; code: string; building: string; includeInventory?: boolean }

export function RoomPreviewDialog({ selection, onClose, animateOpen }: { animateOpen?: boolean; selection: RoomPreviewSelection; onClose(): void }) {
  const { t, lang } = useI18n()
  const { formatMoney } = usePublicMoney()
  const [photoIndex, setPhotoIndex] = useState(0)
  const detail = useQuery({
    queryKey: selection.includeInventory ? publicQueryKeys.roomInventory(selection.id ?? 0, lang) : [...publicQueryKeys.room(selection.id ?? 0), lang],
    queryFn: () => selection.includeInventory ? getPublicRoom(selection.id!, true) : getPublicRoom(selection.id!),
    refetchOnMount: selection.includeInventory ? 'always' : undefined,
    refetchInterval: selection.includeInventory ? 60_000 : undefined,
    enabled: selection.id !== undefined,
    retry: false,
  })
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters, enabled: detail.isSuccess })
  const unavailable = selection.id === undefined || (detail.error instanceof ApiError && detail.error.status === 404)
  // A refresh can remove a listing. Hide cached content as soon as the public endpoint rejects it.
  const room = detail.isSuccess && !detail.isFetching ? detail.data : undefined
  const rented = room !== undefined && 'status' in room
  const images = room ? [...room.images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id) : []
  const index = Math.min(photoIndex, Math.max(0, images.length - 1))
  const photo = images[index]

  return <EditDialog animateOpen={animateOpen} animateDismiss={animateOpen !== undefined} title={`${t('room.name', { code: selection.code })} · ${selection.building}`} closeLabel={t('nav.close')} onClose={onClose}>
    <div className="room-preview">
      {unavailable ? <p role="status">{t('room.preview.unavailable')}</p>
        : detail.isPending || detail.isFetching ? <>
          <div className="room-preview-gallery" aria-hidden="true"><figure /></div>
          <div className="room-preview-info"><p role="status">{t('rooms.list.loading')}</p></div>
        </>
          : detail.isError ? <div role="alert"><p>{t('room.preview.loadError')}</p>
            <RoomsButton variant="outline" onClick={() => void detail.refetch()}>{t('common.retry')}</RoomsButton></div>
            : room && <>
              <div className="room-preview-gallery" aria-label={t('room.gallery.label', { code: room.code })}>
                <figure>
                  {photo ? <img src={photo.url} alt={t('room.gallery.photoAlt', { code: room.code, building: room.building.name, index: index + 1, total: images.length })} />
                    : <span>{t('room.noPhoto')}</span>}
                  {images.length > 1 && <figcaption>
                    <RoomsButton variant="outline" aria-label={t('room.gallery.previous')} onClick={() => setPhotoIndex((index + images.length - 1) % images.length)}>←</RoomsButton>
                    <span aria-live="polite">{index + 1} / {images.length}</span>
                    <RoomsButton variant="outline" aria-label={t('room.gallery.next')} onClick={() => setPhotoIndex((index + 1) % images.length)}>→</RoomsButton>
                  </figcaption>}
                </figure>
                {images.length > 1 && <div className="room-preview-thumbnails">{images.map((image, position) =>
                  <button key={image.id} type="button" aria-pressed={position === index}
                    aria-label={t('room.gallery.view', { index: position + 1, code: room.code })} onClick={() => setPhotoIndex(position)}>
                    <img src={image.url} alt="" loading="lazy" />
                  </button>)}</div>}
              </div>
              <div className="room-preview-info">
                <StatusBadge tone={rented ? 'occupied' : 'available'}>{t(rented ? 'building.room.rented' : 'room.available')}</StatusBadge>
                {room.price !== null && <p className="room-preview-price"><strong>{formatMoney(room.price)}</strong> {t('rooms.price.month')}</p>}
                <p>{[room.building.address, room.building.ward, room.building.district].filter(Boolean).join(', ')}</p>
                <dl>
                  <div><dt>{t('room.area')}</dt><dd>{room.areaM2.toLocaleString('vi-VN')} m²</dd></div>
                  <div><dt>{t('room.floor')}</dt><dd>{room.floor}</dd></div>
                  <div><dt>{t('room.detail.people')}</dt><dd>{t('room.detail.personUnit', { count: room.maxOccupants })}</dd></div>
                  {'deposit' in room && <div><dt>{t('room.detail.deposit')}</dt><dd>{formatMoney(room.deposit)}</dd></div>}
                  {roomAttributeFacts(room, catalog.data, catalog.isPending, lang).map(fact =>
                    <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
                </dl>
                {room.description && <p className="room-preview-description">{room.description}</p>}
                {room.furniture.length > 0 && <p><strong>{t('room.detail.furniture')}</strong><br />{room.furniture.join(', ')}</p>}
                {catalog.data && room.building.amenities.length > 0 && <ul className="room-preview-tags">{room.building.amenities.map(code =>
                  <li key={code}>{labelOf(code, catalog.data.amenities, lang)}</li>)}</ul>}
                <div className="room-preview-actions">
                  {!rented && <Link to={`/phong/${room.id}#dat-lich-xem`} className="rooms-button rooms-button--primary" onClick={onClose}>{t('home.featured.viewing')}</Link>}
                  <Link to={`/phong/${room.id}`} onClick={onClose}>{t('rooms.list.viewDetail')}</Link>
                </div>
              </div>
            </>}
    </div>
  </EditDialog>
}
