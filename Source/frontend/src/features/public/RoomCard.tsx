import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getPublicRoom, publicQueryKeys } from './api'
import { Link } from 'react-router'
import { StatusBadge } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import type { PublicRoomListItem, PublicUnavailableRoom } from './api'
import './public.css'

interface RoomCardProps {
  room: PublicRoomListItem | PublicUnavailableRoom
  ctaLabel?: string
  listing?: { typeLabel?: string; saved?: boolean; onToggle?: () => void }
}

const unavailableBadges = {
  'Đang thuê': { label: 'building.room.rented', tone: 'occupied' },
  'Đã cọc': { label: 'building.room.reserved', tone: 'reserved' },
  'Bảo trì': { label: 'building.room.maintenance', tone: 'maintenance' },
  'Chưa mở thuê': { label: 'building.room.unlisted', tone: 'maintenance' },
} as const

function ListingPhotos({ room, fallback }: { room: RoomCardProps['room']; fallback: ReactElement }) {
  const { lang, t } = useI18n()
  const frame = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const inventory = 'status' in room
  useEffect(() => {
    if (!frame.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '120px' })
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])
  const detail = useQuery({
    queryKey: inventory ? publicQueryKeys.roomInventory(room.id, lang) : [...publicQueryKeys.room(room.id), lang],
    queryFn: () => inventory ? getPublicRoom(room.id, true) : getPublicRoom(room.id),
    enabled: visible && (!inventory || room.status === 'Đang thuê'),
    retry: false,
    staleTime: 60_000,
  })
  const urls = [...new Set(detail.data?.images?.map(image => image.url))].slice(0, 4)
  return <div className="catalog-photos" ref={frame} data-count={urls.length}>
    {urls.length ? urls.map((url, index) => <img key={url} src={url} loading="lazy"
      alt={index === 0 ? t('room.imageAlt', { code: room.code, building: room.buildingName }) : ''} />) : fallback}
  </div>
}

// Rented apartments link to their read-only detail. Only rentable rooms can be saved.
export function RoomCard({ room, ctaLabel, listing }: RoomCardProps): ReactElement {
  const { lang, t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const badge = 'status' in room ? (unavailableBadges[room.status] ?? unavailableBadges['Chưa mở thuê']) : undefined
  const canOpen = !('status' in room) || room.status === 'Đang thuê'
  const price = room.price === null ? t('building.pricePending') : formatMoney(room.price)
  const photo = room.imageUrl
    ? <img className="public-room-image" src={room.imageUrl} loading={badge ? 'lazy' : undefined}
        alt={t('room.imageAlt', { code: room.code, building: room.buildingName })} />
    : <span className="public-room-media">{t('room.noPhoto')}</span>
  if (listing || badge) {
    const title = `${t('room.name', { code: room.code })} · ${room.buildingName}`
    const titleId = `catalog-room-${room.id}`
    const detailId = `${titleId}-detail`
    const content = <>
      <ListingPhotos room={room} fallback={photo} />
      <div className="catalog-card-body">
        <h3 id={titleId}>{title}</h3>
        <p className="catalog-price"><strong>{price}</strong>{room.price !== null && <> <small>{t('rooms.price.month')}</small></>}</p>
        <p className="catalog-address">{[room.ward, room.district].filter(Boolean).join(', ')}</p>
        <ul className="catalog-facts">
          <li>{room.areaM2.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')} m²</li>
          <li>{t('room.floor')} {room.floor}</li>
          {listing?.typeLabel && <li>{listing.typeLabel}</li>}
        </ul>
        <div className="catalog-card-footer">
          <StatusBadge tone={badge?.tone}>{t(badge?.label ?? 'room.available')}</StatusBadge>
          {ctaLabel && canOpen && <span className="catalog-detail" id={detailId}>{ctaLabel}</span>}
        </div>
      </div>
    </>
    return <article className="catalog-card">
      {canOpen ? <Link className="public-room-card" to={`/phong/${room.id}`} aria-labelledby={ctaLabel ? `${detailId} ${titleId}` : titleId}>{content}</Link>
        : <div className="public-room-card">{content}</div>}
      {!badge && listing?.onToggle && <button type="button" className="catalog-heart" aria-pressed={listing.saved}
        aria-label={t(listing.saved ? 'rooms.saved.remove' : 'rooms.saved.add', { room: title })} onClick={listing.onToggle}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill={listing.saved ? 'currentColor' : 'none'}
          stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z" />
        </svg>
      </button>}
    </article>
  }
  return <Link className="public-room-card" to={`/phong/${room.id}`}>
    {photo}
    <h3>{t('room.name', { code: room.code })}</h3>
    <p>{room.buildingName}</p>
    <p>{[room.ward, room.district].filter(Boolean).join(', ')}</p>
    <dl className="public-room-facts">
      <div><dt>{t('room.rent')}</dt><dd className="public-room-rent">{price}</dd></div>
      <div><dt>{t('room.area')}</dt><dd>{room.areaM2.toLocaleString('vi-VN')} m²</dd></div>
      <div><dt>{t('room.floor')}</dt><dd>{room.floor}</dd></div>
    </dl>
    {ctaLabel && <span className="public-room-cta">{ctaLabel}<span aria-hidden="true">→</span></span>}
  </Link>
}
