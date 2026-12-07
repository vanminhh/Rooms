import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import { buildingExterior, listFeaturedBuildings, type FeaturedBuilding } from './api'
import { districtImages } from './district-images'
import './home-building-areas.css'

function AreaCard({ building }: { building: FeaturedBuilding }) {
  const { t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const { district, vacancyCount, lowestPrice } = building
  const exterior = buildingExterior(building.code)
  const image = exterior ?? districtImages[district] ?? '/images/rooms-hanoi-exterior.webp'
  return <Link className="home-building-card" to={{ pathname: '/phong', search: new URLSearchParams({ district }).toString() }}>
    <div className="home-building-image">
      <img loading="lazy" src={image} alt={exterior ? building.name : ''} />
      <span className="home-building-district">{t('home.showcase.district', { district })}</span>
    </div>
    <div className="home-building-details">
      <h3>{building.name}</h3>
      <p className="home-building-address">{[building.address, building.ward].filter(Boolean).join(', ')}</p>
      {building.description && <p className="home-building-description">{building.description}</p>}
      <div className="home-building-facts">
        <span>{vacancyCount > 0 && <>{t('home.showcase.buildings', { count: 1 })} · </>}{t('home.district.availableCount', { count: vacancyCount })}</span>
        {lowestPrice !== null && <strong>{t('home.showcase.from', { price: formatMoney(lowestPrice) })}</strong>}
      </div>
    </div>
  </Link>
}

export function HomeBuildingAreas() {
  const { t, lang } = useI18n()
  const featured = useQuery({ queryKey: ['public', 'featured-buildings', lang], queryFn: listFeaturedBuildings })
  return <section id="khu-vuc" className="home-building-areas" aria-label={t('home.areas.label')}>
    <header className="home-building-intro">
      <SectionHeading eyebrow={t('home.areas.eyebrow')} description={t('home.areas.description')}>{t('home.areas.title')}</SectionHeading>
      <Link className="home-building-map" to="/khu-vuc">{t('home.showcase.map')} <span aria-hidden="true">↗</span></Link>
    </header>
    {featured.isPending && <Spinner label={t('rooms.list.loading')} />}
    {featured.isError && <div className="home-building-error">
      <FormError>{featured.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void featured.refetch()}>{t('common.retry')}</RoomsButton>
    </div>}
    {featured.isSuccess && (featured.data.length
      ? <div className="home-building-grid">{featured.data.map(building => <AreaCard key={building.id} building={building} />)}</div>
      : <p>{t('areas.empty')}</p>)}
  </section>
}
