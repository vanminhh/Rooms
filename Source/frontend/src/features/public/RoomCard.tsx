import type { ReactElement } from 'react'
import { Link } from 'react-router'
import { StatusBadge } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import type { PublicRoomListItem } from './api'
import './public.css'

interface RoomCardProps {
  room: PublicRoomListItem
  ctaLabel?: string
  listing?: { saved: boolean; onToggle: () => void; typeLabel?: string }
}

// One room in a public list; the whole card links to the room detail (PUB-02).
export function RoomCard({ room, ctaLabel, listing }: RoomCardProps): ReactElement {
  const { lang, t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const photo = room.imageUrl
      ? <img className="public-room-image" src={room.imageUrl} alt={t('room.imageAlt', { code: room.code, building: room.buildingName })} />
      : <span className="public-room-media">{t('room.noPhoto')}</span>
  if (listing) {
    const title = `${t('room.name', { code: room.code })} · ${room.buildingName}`
    const titleId = `catalog-room-${room.id}`
    const detailId = `${titleId}-detail`
    return <article className="catalog-card">
      <Link className="public-room-card" to={`/phong/${room.id}`} aria-labelledby={ctaLabel ? `${detailId} ${titleId}` : titleId}>
        {photo}
        <div className="catalog-card-body">
          <h3 id={titleId}>{title}</h3>
          <p className="catalog-price"><strong>{formatMoney(room.price)}</strong> <small>{t('rooms.price.month')}</small></p>
          <p className="catalog-address">{[room.ward, room.district].filter(Boolean).join(', ')}</p>
          <ul className="catalog-facts">
            <li>{room.areaM2.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')} m²</li>
            <li>{t('room.floor')} {room.floor}</li>
            {listing.typeLabel && <li>{listing.typeLabel}</li>}
          </ul>
          <div className="catalog-card-footer">
            <StatusBadge>{t('room.available')}</StatusBadge>
            {ctaLabel && <span className="catalog-detail" id={detailId}>{ctaLabel}</span>}
          </div>
        </div>
      </Link>
      <button type="button" className="catalog-heart" aria-pressed={listing.saved}
        aria-label={t(listing.saved ? 'rooms.saved.remove' : 'rooms.saved.add', { room: title })} onClick={listing.onToggle}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill={listing.saved ? 'currentColor' : 'none'}
          stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z" />
        </svg>
      </button>
    </article>
  }
  return <Link className="public-room-card" to={`/phong/${room.id}`}>
    {photo}
    <h3>{t('room.name', { code: room.code })}</h3>
    <p>{room.buildingName}</p>
    <p>{room.ward}, {room.district}</p>
    <dl className="public-room-facts">
      <div><dt>{t('room.rent')}</dt><dd className="public-room-rent">{formatMoney(room.price)}</dd></div>
      <div><dt>{t('room.area')}</dt><dd>{room.areaM2.toLocaleString('vi-VN')} m²</dd></div>
      <div><dt>{t('room.floor')}</dt><dd>{room.floor}</dd></div>
    </dl>
    {ctaLabel && <span className="public-room-cta">{ctaLabel}<span aria-hidden="true">→</span></span>}
  </Link>
}
