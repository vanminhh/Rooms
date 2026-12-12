import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { BookingJumpBar } from '../../features/public/BookingJumpBar'
import { RoomEquipment } from '../../features/public/RoomEquipment'
import { useI18n } from '../../shared/i18n'
import type { DictKey } from '../../shared/i18n'
import '../../features/public/public-room-detail.css'

export interface RoomDetailViewData {
  id: number
  code: string
  floor: number
  areaM2: number
  maxOccupants: number
  furniture: string[]
  description: string | null
  price: number | null
  deposit?: number
  images: { id: number; url: string; sortOrder: number }[]
  building: {
    id: number
    name: string
    address: string
    district: string
    ward: string
    amenities: string[]
    description: string | null
  }
}

export interface RoomDetailViewProps {
  room: RoomDetailViewData
  statusBadge: ReactNode
  estimatePanel: ReactNode
  rateTable: ReactNode
  contactCard: ReactNode
  viewingForm: ReactNode
  attributeFacts?: { label: string; value: string }[] // ROOM-10: only the values staff entered
  formatMoney(value: number): string
}

export function RoomDetailView({ room, statusBadge, estimatePanel, rateTable, contactCard, viewingForm, attributeFacts, formatMoney }: RoomDetailViewProps) {
  const { t } = useI18n()
  const { building } = room
  const [shareMessage, setShareMessage] = useState<DictKey | null>(null)
  const bookingCard = useRef<HTMLElement>(null)
  const canBook = Boolean(viewingForm)
  const priceLabel = room.price === null ? t('building.pricePending') : formatMoney(room.price)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#dat-lich-xem') {
      bookingCard.current?.scrollIntoView({ block: 'start' })
      bookingCard.current?.focus({ preventScroll: true })
    }
  }, [hash, room.id, canBook])

  async function copyCurrentLink() {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(window.location.href)
    } else {
      const input = document.createElement('input')
      input.value = window.location.href
      input.setAttribute('readonly', '')
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      input.remove()
    }
    setShareMessage('room.detail.copied')
  }

  async function shareRoom() {
    setShareMessage(null)
    if (navigator.share) {
      try {
        await navigator.share({ title: `${t('room.name', { code: room.code })} · ${building.name}`, url: window.location.href })
        setShareMessage('room.detail.shared')
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await copyCurrentLink()
    } catch {
      setShareMessage('room.detail.shareError')
    }
  }

  const facts = [
    { label: t('room.area'), value: `${room.areaM2.toLocaleString('vi-VN')} m²`, icon: 'M4 4h16v16H4zM4 10h5m-5 5h3M10 4v5m5-5v3' },
    { label: t('room.floor'), value: String(room.floor), icon: 'M5 21V3h14v18M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3' },
    { label: t('room.detail.people'), value: t('room.detail.personUnit', { count: room.maxOccupants }), icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 4a4 4 0 0 1 0 8m6 9v-2a4 4 0 0 0-3-3M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0' },
    ...(attributeFacts ?? []).slice(0, 2).map(fact => ({ ...fact, icon: 'M3 11 12 3l9 8M5 10v11h14V10M10 21v-7h4v7' })),
  ]
  return <article className="public-detail public-room-detail">
    <div className="public-detail-topbar">
      <nav className="public-detail-breadcrumb" aria-label={t('room.detail.breadcrumb')}>
        <Link to="/timphong">{t('room.detail.home')}</Link><span aria-hidden="true">›</span>
        <Link to={`/phong?ward=${encodeURIComponent(building.ward)}`}>{building.ward}</Link><span aria-hidden="true">›</span>
        <Link to={`/toa/${building.id}`}>{building.name}</Link><span aria-hidden="true">›</span>
        <span aria-current="page">{t('room.name', { code: room.code })}</span>
      </nav>
      <div className="public-detail-share">
        <button type="button" className="public-share-button" onClick={() => void shareRoom()} aria-describedby="public-share-message">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4" /></svg>
          {t('room.detail.share')}
        </button>
        <span id="public-share-message" className="public-share-message" aria-live="polite">{shareMessage && t(shareMessage)}</span>
      </div>
    </div>
    <div className="public-detail-grid public-booking-layout public-room-composition">
      <div className="public-detail-main">
        <header className="public-detail-header">
          <div className="public-detail-title">
            <div className="public-detail-kicker"><span className="public-detail-code">{t('room.detail.code', { code: room.code })}</span>{statusBadge}</div>
            <h1>{t('room.name', { code: room.code })} <span>· {building.name}</span></h1>
            <p className="public-room-address"><span>{t('room.floor')} {room.floor}</span><span>{[building.address, building.ward, building.district].filter(Boolean).join(', ')}</span></p>
          </div>
        </header>
        <RoomGallery key={room.id} room={room} />
        <dl className="public-detail-facts" aria-label={t('room.detail.facts')}>
          {facts.map(fact => <div key={fact.label}>
            <dt>{fact.label}</dt><dd>
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={fact.icon} /></svg>
              <span>{fact.value}</span>
            </dd>
          </div>)}
        </dl>
        <RoomEquipment furniture={room.furniture} amenities={building.amenities} />
        <section className="public-detail-costs" aria-label={t('room.detail.costs')}>{rateTable}{estimatePanel}</section>
        {(room.description || building.description || (attributeFacts?.length ?? 0) > 2) && <section className="public-detail-description">
          <h2>{t('room.detail.description')}</h2>
          {room.description && <p>{room.description}</p>}
          {building.description && <p>{building.description}</p>}
          {(attributeFacts?.length ?? 0) > 2 && <dl className="public-extra-facts">{attributeFacts?.slice(2).map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>}
        </section>}
      </div>
      <aside ref={canBook ? bookingCard : undefined} id={canBook ? 'dat-lich-xem' : undefined} tabIndex={canBook ? -1 : undefined}
        className="public-detail-aside public-booking-card" aria-label={canBook ? t('room.detail.booking', { code: room.code }) : t('building.room.rented')}>
        <div className="public-booking-price">
          <p className="rooms-eyebrow">{t('room.detail.listedRent')}</p>
          <p><strong>{priceLabel}</strong>{room.price !== null && <span>{t('rooms.price.month')}</span>}</p>
          {canBook ? <dl>
            {typeof room.deposit === 'number' && <div><dt>{t('room.detail.deposit')}</dt><dd>{formatMoney(room.deposit)}</dd></div>}
            <div><dt>{t('room.detail.term')}</dt><dd>{t('room.detail.minTerm')}</dd></div>
          </dl> : <p>{t('room.detail.rentedNotice')}</p>}
        </div>
        {viewingForm}
        {canBook && <div className="public-booking-promises" aria-label={t('room.detail.bookingInfo')}>
          <p><span aria-hidden="true">✓</span> {t('room.detail.confirm')}</p>
          <p><span aria-hidden="true">◇</span> {t('room.detail.noHold')}</p>
        </div>}
        {contactCard}
      </aside>
    </div>
    {canBook && <BookingJumpBar target={bookingCard} roomCode={room.code} priceLabel={priceLabel} />}
  </article>
}

function RoomGallery({ room }: { room: RoomDetailViewData }) {
  const { t } = useI18n()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [isOpen, setOpen] = useState(false)
  const images = [...room.images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
  const activeIndex = Math.max(0, images.findIndex(image => image.id === selectedId))
  const active = images[activeIndex]
  const opener = useRef<HTMLButtonElement | null>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const previousButton = useRef<HTMLButtonElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const trigger = opener.current
    closeButton.current?.focus()
    return () => trigger?.focus()
  }, [isOpen])

  function closeImage() {
    setOpen(false)
  }

  const hasMany = images.length > 1

  function step(delta: number) {
    setSelectedId(current => {
      const index = Math.max(0, images.findIndex(image => image.id === current))
      return images[(index + delta + images.length) % images.length].id
    })
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeImage()
      return
    }
    if (hasMany && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (event.key !== 'Tab') return
    const first = closeButton.current
    // With one photo there are no ‹ › buttons, so the close button is the only stop in the trap.
    const last = hasMany ? nextButton.current : closeButton.current
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return <div className="public-room-overview">
    {active ? <button ref={opener} type="button" className="public-gallery-item" aria-haspopup="dialog" onClick={() => setOpen(true)}
      aria-label={t('room.gallery.view', { index: activeIndex + 1, code: room.code })}>
      <img className="public-room-image" src={active.url} alt={t('room.gallery.photoAlt', { code: room.code, building: room.building.name, index: activeIndex + 1, total: images.length })} />
      <span className="public-gallery-expand" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" /></svg></span>
    </button> : <div className="public-gallery--empty" role="img" aria-label={t('room.gallery.emptyAlt', { code: room.code })}>{t('room.noPhoto')}</div>}
    <div className="public-room-summary">

      {hasMany && <div className="public-room-thumbnails" role="group" aria-label={t('room.gallery.label', { code: room.code })}>
        {images.map((image, index) => <button key={image.id} type="button" aria-pressed={index === activeIndex}
          aria-label={t('room.gallery.view', { index: index + 1, code: room.code })} onClick={() => setSelectedId(image.id)}>
          <img src={image.url} alt="" loading="lazy" />
        </button>)}
      </div>}
    </div>
    {isOpen && active && <div className="public-lightbox" role="dialog" aria-modal="true" aria-label={t('room.gallery.large', { code: room.code })} onKeyDown={handleDialogKeyDown}>
      <button ref={closeButton} type="button" className="public-lightbox-close" onClick={closeImage} aria-label={t('room.gallery.close')}>×</button>
      {hasMany && <button ref={previousButton} type="button" className="public-lightbox-nav public-lightbox-nav--prev" onClick={() => step(-1)} aria-label={t('room.gallery.previous')}>‹</button>}
      <img src={active.url} alt={t('room.gallery.largeAlt', { code: room.code, index: activeIndex + 1, total: images.length })} />
      {hasMany && <button ref={nextButton} type="button" className="public-lightbox-nav public-lightbox-nav--next" onClick={() => step(1)} aria-label={t('room.gallery.next')}>›</button>}
      <p>{activeIndex + 1} / {images.length}</p>
    </div>}
  </div>
}
