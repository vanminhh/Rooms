import { useState } from 'react'
import { FilterChip, IllustrationLabel, RoomsButton } from '../../components'
import { ServiceInquiryDialog } from '../../features/public/ServiceInquiryDialog'
import { useI18n } from '../../shared/i18n'
import '../../features/public/public-services.css'

const services = [
  { id: 'cleaning', image: '/images/auth-room.webp' },
  { id: 'drains', image: '/images/rooms-logo.webp' },
  { id: 'curtains', image: '/images/rooms-saigon-room.webp' },
  { id: 'mattress', image: '/images/rooms-hanoi-room.webp' },
  { id: 'furniture', image: '/images/auth-room.webp' },
] as const
type ServiceId = (typeof services)[number]['id']

export function PublicServicesPage() {
  const { t } = useI18n()
  const [filter, setFilter] = useState<ServiceId | 'all'>('all')
  const [requested, setRequested] = useState<ServiceId | 'general' | null>(null)
  const visible = filter === 'all' ? services : services.filter(service => service.id === filter)

  return <div className="public-services">
    <section className="public-services-hero" aria-labelledby="public-services-title">
      <div>
        <span className="public-services-eyebrow"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7" /></svg>{t('services.eyebrow')}</span>
        <h1 id="public-services-title">{t('services.title')}</h1>
        <p className="public-services-intro">{t('services.intro')}</p>
        <div className="public-services-actions">
          <RoomsButton onClick={() => setRequested('general')}>{t('services.book')}</RoomsButton>
          <a href="#danh-muc-dich-vu" className="rooms-button rooms-button--outline">{t('services.browse')}</a>
        </div>
        <ul className="public-services-notes">
          {(['services.note.contact', 'services.note.scope'] as const).map(key => <li key={key}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" strokeWidth="2"><path d="m5 12 4 4L19 6" /></svg>{t(key)}</li>)}
        </ul>
      </div>
      <figure className="public-services-photo">
        <img src="/images/auth-room.webp" alt={t('services.photo')} />
        <IllustrationLabel>{t('home.illustration')}</IllustrationLabel>
        <figcaption>{t('services.photo')}</figcaption>
      </figure>
    </section>
    <section id="danh-muc-dich-vu" className="public-services-catalog" aria-labelledby="public-services-catalog-title">
      <header className="public-services-catalog-head">
        <div><h2 id="public-services-catalog-title">{t('services.catalog')}</h2><p>{t('services.catalog.intro')}</p></div>
        <span className="public-services-count" role="status">{t('services.count', { count: visible.length })}</span>
      </header>
      <div className="public-services-filters" role="group" aria-label={t('services.filterLabel')}>
        <FilterChip selected={filter === 'all'} count={services.length} onClick={() => setFilter('all')}>{t('services.all')}</FilterChip>
        {services.map(service => <FilterChip key={service.id} selected={filter === service.id} onClick={() => setFilter(service.id)}>{t(`services.${service.id}.title`)}</FilterChip>)}
      </div>
      <div className="public-services-grid">
        {visible.map(service => <article key={service.id} className="public-service-card">
          <div className={`public-service-image${service.id === 'drains' ? ' public-service-image--brand' : ''}`}>
            <img src={service.image} alt={t(`services.${service.id}.title`)} loading="lazy" />
            <IllustrationLabel>{t('home.illustration')}</IllustrationLabel>
          </div>
          <div className="public-service-copy">
            <p className="public-service-category">{t(`services.${service.id}.category`)}</p>
            <h3>{t(`services.${service.id}.title`)}</h3>
            <p className="public-service-description">{t(`services.${service.id}.description`)}</p>
            <div className="public-service-bottom">
              <p className="public-service-price"><span>{t('services.price.label')}</span><strong>{t('services.price.quote')}</strong></p>
              <RoomsButton onClick={() => setRequested(service.id)} aria-label={`${t('services.request')} · ${t(`services.${service.id}.title`)}`}>{t('services.request')}</RoomsButton>
            </div>
          </div>
        </article>)}
      </div>
    </section>
    {requested && <ServiceInquiryDialog key={requested} initialService={requested} onClose={() => setRequested(null)} />}
  </div>
}

