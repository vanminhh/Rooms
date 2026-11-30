import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigationType } from 'react-router'
import { ElevatedCard, FilterChip, IllustrationLabel, RoomsButton, TextField } from '../../components'
import { listAreaBuildings, matchAreaBuildings } from '../../features/public/area-buildings'
import { AreaMap } from '../../features/public/AreaMap'
import { AreaBuildingDialog } from '../../features/public/AreaBuildingDialog'
import type { PublicBuildingDetail } from '../../features/public/api'
import { districtImages } from '../../features/public/district-images'
import { ListState } from '../../features/public/ListState'
import { useI18n } from '../../shared/i18n'
import '../../features/public/public-areas.css'

export function PublicAreasPage() {
  const { t, lang } = useI18n()
  const navigation = useNavigationType()
  useEffect(() => {
    if (navigation === 'PUSH') window.scrollTo(0, 0)
  }, [navigation])
  const query = useQuery({ queryKey: ['public', 'area-buildings', lang], queryFn: listAreaBuildings, placeholderData: previous => previous })
  return <div className="area-directory-page">
    <header className="area-intro"><h1>{t('areas.title')}</h1><p>{t('areas.lead')}</p></header>
    <ListState status={query.status} error={query.error} isEmpty={query.data?.length === 0}
      loadingLabel={t('areas.loading')} emptyTitle={t('areas.empty')} emptyHint={<Link to="/phong">{t('nav.findRoom')}</Link>}
      onRetry={() => void query.refetch()}>
      {query.data && <AreaDirectory buildings={query.data} />}
    </ListState>
  </div>
}

function AreaDirectory({ buildings }: { buildings: PublicBuildingDetail[] }) {
  const { t } = useI18n()
  const [search, setSearch] = useState('')
  const [district, setDistrict] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const districts = [...new Set(buildings.map(item => item.district))]
  const visible = useMemo(() => matchAreaBuildings(buildings, district, search), [buildings, district, search])
  const selected = buildings.find(item => item.id === selectedId)
  function selectPin(name: string) {
    const matches = visible.filter(item => item.district === name)
    if (matches.length === 1) setSelectedId(matches[0].id)
    else if (matches.length) {
      setDistrict(name)
      listHeading.current?.focus()
    }
  }
  return <>
    <div className="area-atlas">
      <AreaMap buildings={visible} onChoose={selectPin} />
      <div className="area-search"><TextField type="search" label={t('areas.search')} placeholder={t('areas.search')}
        value={search} onChange={event => setSearch(event.target.value)} /></div>
    </div>
    <p className="area-map-caption">{t('areas.accuracy')}</p>
    <section aria-labelledby="area-directory-title">
      <div className="area-list-bar">
        <h2 id="area-directory-title" ref={listHeading} tabIndex={-1}>{t('areas.directory')} <span aria-live="polite">{visible.length}</span></h2>
        <div className="area-chips" role="group" aria-label={t('nav.area')}>
          {['', ...districts].map(name => <FilterChip key={name} selected={district === name}
            onClick={() => setDistrict(name)}>{name || t('areas.all')}</FilterChip>)}
        </div>
      </div>
      {visible.length === 0 ? <div className="rooms-empty"><p>{t('areas.noMatches')}</p>
        <RoomsButton variant="outline" onClick={() => { setSearch(''); setDistrict('') }}>{t('areas.reset')}</RoomsButton>
      </div> : <div className="area-cards">{visible.map(building => {
        const cover = building.rooms.find(room => room.imageUrl)
        return <ElevatedCard className="area-card" key={building.id}>
          <div className="area-card-media">{cover?.imageUrl
            ? <img loading="lazy" src={cover.imageUrl} alt={t('areaPhoto.caption', { room: cover.code, building: building.name })} />
            : <><img loading="lazy" src={districtImages[building.district] ?? '/images/rooms-hanoi-exterior.webp'} alt="" />
              <IllustrationLabel>{t('home.illustration')}</IllustrationLabel></>}</div>
          <div className="area-card-copy"><p className="rooms-eyebrow">{building.district}</p><h3>{building.name}</h3>
            <p>{[building.address, building.ward].filter(Boolean).join(', ')}</p>
            <button className="area-card-open" type="button" onClick={() => setSelectedId(building.id)}
              aria-label={t('areas.openNamed', { name: building.name })}>{t('areas.open')} <span aria-hidden="true">→</span></button>
          </div>
        </ElevatedCard>
      })}</div>}
    </section>
    {selected && <AreaBuildingDialog key={selected.id} building={selected} onClose={() => setSelectedId(null)} />}
  </>
}

