import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useSearchParams } from 'react-router'
import { allPages } from '../../shared/api'
import { landmarks, rankedBuildings, readNearby } from '../../features/public/nearby-search'
import { usePublicBuildings } from '../../features/public/usePublicBuildings'
import { FilterChip, RoomsButton } from '../../components'
import { getPublicBuilding, getPublicFilters, listPublicLocations, listPublicRooms, listSavedRooms, publicQueryKeys } from '../../features/public/api'
import { ListState } from '../../features/public/ListState'
import { RoomCard } from '../../features/public/RoomCard'
import { roomTypeOptions, roomTypeText } from '../../features/public/attributes'
import { districtImages } from '../../features/public/district-images'
import { wardLocations } from '../../features/public/ward-locations'
import { useSavedRooms } from '../../features/public/saved-rooms'
import { useSearchPresets } from '../../features/public/search-presets'
import { RoomFilters } from '../../features/public/RoomFilters'
import { filtersToParams, filtersToQuery, needsCatalog, parseFilters, validFilters, withCatalog } from '../../features/public/room-filters'
import type { PublicFilters } from '../../features/public/room-filters'
import { useI18n } from '../../shared/i18n'
import '../../features/public/public-listing.css'

const PAGE_SIZE = 20

// Anything that is not a positive whole number in the URL means page 1.
function pageOf(params: URLSearchParams): number {
  const page = Number(params.get('page'))
  return Number.isInteger(page) && page >= 1 ? page : 1
}

// /phong (UI-22): every filter, the page and the sort live in the URL query, both ways (PUB-01, ROOM-05).
export function PublicRoomsPage() {
  const buildings = usePublicBuildings()
  const { lang, t } = useI18n()
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const near = readNearby(params, state?.nearbyPoint)
  const { prices, areas } = useSearchPresets()
  const saved = useSavedRooms()
  const savedOnly = params.get('saved') === '1'
  const titleRef = useRef<HTMLHeadingElement>(null)
  const intro = useRef<HTMLElement>(null)
  const [barTop, setBarTop] = useState<number | null>(null)
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const section = intro.current
    const header = document.querySelector('.public-discovery-header')
    if (!section || !header) return
    function measure() {
      if (!section || !header) return
      const top = Math.max(0, header.getBoundingClientRect().bottom)
      const pageBottom = section.parentElement?.getBoundingClientRect().bottom ?? 0
      setBarTop(section.getBoundingClientRect().bottom <= top && pageBottom > top + 54 ? top : null)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(header)
    resize.observe(section)
    window.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => { resize.disconnect(); window.removeEventListener('scroll', measure) }
  }, [])
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters })
  // PUB-06: a code in the URL that the list does not know is dropped before the request; until the list loads, a URL that needs it waits.
  const parsed = useMemo(() => parseFilters(params), [params])
  const filterCatalog = needsCatalog(parsed) ? catalog.data : undefined
  const values = useMemo(() => filterCatalog ? withCatalog(parsed, filterCatalog) : parsed, [parsed, filterCatalog])
  const page = pageOf(params)
  const valid = validFilters(values)
  const ready = valid && (catalog.data !== undefined || catalog.isError || !needsCatalog(values))
  const query = { ...filtersToQuery(values), page: near ? 1 : page, limit: near ? 100 : PAGE_SIZE }

  const locations = useQuery({ queryKey: [...publicQueryKeys.locations, lang], queryFn: listPublicLocations })
  const rooms = useQuery({
    queryKey: [...(savedOnly ? ['public', 'saved-rooms', saved.ids, query] : publicQueryKeys.rooms(query)), lang, near ? 'all-pages' : 'page'],
    queryFn: async () => {
      if (savedOnly && !saved.ids.length) return { data: [], meta: { page, limit: PAGE_SIZE, total: 0 } }
      const load = (page: number) => savedOnly ? listSavedRooms({ ...query, page }, saved.ids) : listPublicRooms({ ...query, page })
      if (!near) return load(page)
      const data = await allPages(load)
      return { data, meta: { page: 1, limit: query.limit, total: data.length } }
    },
    select: result => {
      if (!near) return result
      const distances = new Map<string, number>(rankedBuildings(near.point, buildings.data ?? []).filter(b => b.km <= near.radius).map(b => [b.code, b.km]))
      const matches = result.data.filter(room => distances.has(room.buildingCode))
        .sort((a, b) => distances.get(a.buildingCode)! - distances.get(b.buildingCode)!)
      return { data: matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), meta: { page, limit: PAGE_SIZE, total: matches.length } }
    },
    enabled: ready && (!near || buildings.data !== undefined),
  })
  const hasBuilding = valid && values.buildingId !== ''
  const building = useQuery({
    queryKey: [...publicQueryKeys.building(Number(values.buildingId)), lang],
    queryFn: () => getPublicBuilding(Number(values.buildingId), true),
    enabled: hasBuilding,
  })

  // A new filter set starts again at page 1, because the page is not carried over.
  const setFilters = (next: URLSearchParams, showSaved = savedOnly) => {
    if (showSaved) next.set('saved', '1')
    if (near) { next.set('near', near.id); next.set('radius', String(near.radius)) }
    setParams(next, { state })
  }
  const apply = (next: PublicFilters) => setFilters(filtersToParams(next))
  const reset = () => setParams(savedOnly ? { saved: '1' } : {})
  const selectWard = (ward: string) => {
    apply({ ...values, district: '', ward })
    titleRef.current?.focus()
  }
  const goToPage = (target: number) => {
    const next = filtersToParams(values)
    next.set('page', String(target))
    setFilters(next)
  }

  const totalLocations = locations.data?.reduce((sum, item) => sum + item.roomCount, 0) ?? 0
  const wards = wardLocations(locations.data ?? [])
  const totalPages = rooms.data ? Math.max(1, Math.ceil(rooms.data.meta.total / rooms.data.meta.limit)) : 1

  // Removing a saved room can make the last page disappear, including in another tab.
  useEffect(() => {
    if (!savedOnly || !ready || !rooms.isSuccess || page <= totalPages) return
    const next = new URLSearchParams(params)
    if (totalPages === 1) next.delete('page')
    else next.set('page', String(totalPages))
    setParams(next, { replace: true, state })
  }, [page, params, ready, rooms.isSuccess, savedOnly, setParams, state, totalPages])

  return <div className="room-catalog room-search-catalog">
    <section ref={intro} className="public-listing-intro" aria-labelledby="public-listing-title">
      <div className="catalog-titlebar">
        <div className="catalog-result-title">
          <h1 id="public-listing-title" tabIndex={-1} ref={titleRef}>{t('rooms.page.title')}</h1>
          {ready && rooms.isSuccess && <span aria-live="polite">{t('rooms.list.count', { count: rooms.data.meta.total })}</span>}
        </div>
        <RoomsButton className="catalog-saved" variant={savedOnly ? 'primary' : 'outline'} aria-pressed={savedOnly}
          onClick={() => setFilters(filtersToParams(values), !savedOnly)}>
          <span className="catalog-saved-symbol" aria-hidden="true">♥</span>
          <span>{t('rooms.saved.title')} ({saved.ids.length})</span>
        </RoomsButton>
      </div>
      <RoomFilters locations={locations.data ?? []} catalog={catalog.data} values={values} onChange={apply} onReset={reset} />
      {near && <p key={`${near.id}:${near.radius}:${near.point.latitude}:${near.point.longitude}`} className="catalog-radius-status" role="status">
        {t('near.active', { km: near.radius, name: landmarks.find(item => item.id === near.id)?.name ?? t('near.gpsLabel') })}
      </p>}
      {!near && params.get('near') === 'gps' && <p role="status">{t('near.restoreGps')}</p>}
      {hasBuilding && <div className="public-building-filter">
        <span className="public-building-filter-status" aria-live="polite">
          {building.isPending && <span role="status">{t('rooms.building.loading')}</span>}
          {building.isError && <span role="alert">
            <span>{building.error instanceof Error ? building.error.message : t('rooms.building.error')}</span>
            <button type="button" onClick={() => void building.refetch()}>{t('common.retry')}</button>
          </span>}
        </span>
        {building.data && <span>{t('rooms.building.active', { name: building.data.name })}</span>}
        <RoomsButton variant="outline" onClick={() => apply({ ...values, buildingId: '' })}>{t('rooms.building.remove')}</RoomsButton>
      </div>}
    </section>

    {barTop !== null && <div className="catalog-fixed-filters" style={{ top: barTop }} role="group" aria-label={t('nav.findRoom')}>
      <button type="button" onClick={() => {
        titleRef.current?.focus({ preventScroll: true })
        window.scrollTo({ top: window.scrollY + (intro.current?.getBoundingClientRect().top ?? 0) - barTop - 8 })
      }}>{t('rooms.filters.toggle')}</button>
      <select aria-label={t('home.search.district')} value={values.ward}
        onChange={e => apply({ ...values, district: '', ward: e.target.value })}>
        <option value="">{t('home.search.district')}</option>
        {wards.map(item => <option key={item.ward}>{item.ward}</option>)}
      </select>
      <select aria-label={t('home.search.roomType')} value={values.roomType} onChange={e => apply({ ...values, roomType: e.target.value })}>
        <option value="">{t('home.search.roomType')}</option>
        {roomTypeOptions(catalog.data, values.roomType).map(item => <option key={item.code} value={item.code}>{lang === 'en' ? item.labelEn || item.label : item.label}</option>)}
      </select>
      {(['price', 'area'] as const).map(kind => {
        const [lower, upper] = kind === 'price' ? ['minPrice', 'maxPrice'] as const : ['minArea', 'maxArea'] as const
        const options = kind === 'price' ? prices : areas
        const label = t(kind === 'price' ? 'home.search.budget' : 'room.area')
        const min = values[lower], max = values[upper]
        const selected = min ? min + '+' : max
        const custom = selected && (min && max || !options.some(item => item.value === selected))
        return <select key={kind} aria-label={label} value={custom ? 'custom' : selected} onChange={e => {
          const value = e.target.value
          apply({ ...values, [lower]: value.endsWith('+') ? value.slice(0, -1) : '', [upper]: value.endsWith('+') ? '' : value })
        }}>
          <option value="">{label}</option>
          {custom && <option value="custom">{label} · {min || '0'} – {max || '∞'}</option>}
          {options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      })}
      <button type="button" onClick={reset}>{t('rooms.list.clear')}</button>
    </div>}
    {ready && <ListState
      status={near && buildings.isError ? 'error' : near && buildings.isPending ? 'pending' : rooms.status}
      error={near && buildings.isError ? buildings.error : rooms.error}
      isEmpty={!rooms.data?.data.length}
      loadingLabel={t('rooms.list.loading')}
      emptyTitle={t(savedOnly ? 'rooms.saved.empty' : 'rooms.list.empty')}
      emptyHint={<div className="public-filter-actions"><RoomsButton variant="outline" onClick={reset}>{t('rooms.list.clear')}</RoomsButton>
        {savedOnly && <RoomsButton onClick={() => setFilters(new URLSearchParams(), false)}>{t('rooms.saved.browse')}</RoomsButton>}</div>}
      onRetry={() => { if (near && buildings.isError) void buildings.refetch(); else void rooms.refetch() }}
    >
      <section className="public-results" aria-labelledby="public-results-title">
        <div className="public-results-heading">
          <h2 id="public-results-title">{t(savedOnly ? 'rooms.saved.title' : 'rooms.list.results')}</h2>
          {rooms.data && rooms.data.meta.total > 0 && <p>{t('rooms.list.page', { page, total: totalPages })}</p>}
        </div>
        <div className="public-grid public-room-listing">
          {rooms.data?.data.map(room => <RoomCard key={room.id} room={room} ctaLabel={t('rooms.list.viewDetail')}
            listing={{ saved: saved.ids.includes(room.id), onToggle: () => saved.toggle(room.id),
              typeLabel: roomTypeText(room, catalog.data, lang) }} />)}
        </div>
        {rooms.data && (page > 1 || rooms.data.meta.total > rooms.data.meta.limit) && <nav className="public-pager" aria-label={t('rooms.list.pagination')}>
          <RoomsButton variant="outline" disabled={page <= 1} onClick={() => goToPage(page - 1)}>{t('rooms.list.previous')}</RoomsButton>
          <span aria-current="page">{t('rooms.list.page', { page, total: totalPages })}</span>
          <RoomsButton variant="outline" disabled={page * rooms.data.meta.limit >= rooms.data.meta.total} onClick={() => goToPage(page + 1)}>{t('rooms.list.next')}</RoomsButton>
        </nav>}
      </section>
    </ListState>}

    <aside className="catalog-side">
      <section className="catalog-price-links" aria-labelledby="catalog-price-title">
        <h2 id="catalog-price-title">{t('home.search.budget')}</h2>
        {prices.map(option => {
          const lowerBound = option.value.endsWith('+')
          const minPrice = lowerBound ? option.value.slice(0, -1) : ''
          const maxPrice = lowerBound ? '' : option.value
          return <button key={option.value} type="button"
            aria-pressed={values.minPrice === minPrice && values.maxPrice === maxPrice}
            onClick={() => apply({ ...values, minPrice, maxPrice })}>
            {option.label}<span aria-hidden="true">›</span>
          </button>
        })}
      </section>
      <section className="catalog-districts" aria-label={t('rooms.district.quickLabel')}>
        <div className="public-results-heading">
          <h2>{t('rooms.district.quickTitle')}</h2>
          <FilterChip selected={!values.ward && !values.district} count={totalLocations} onClick={() => selectWard('')}>{t('rooms.district.all')}</FilterChip>
        </div>
        {locations.isPending && <p role="status">{t('rooms.district.loading')}</p>}
        {locations.isError && <RoomsButton variant="outline" onClick={() => void locations.refetch()}>{t('common.retry')}</RoomsButton>}
        <div className="catalog-district-grid">
          {wards.map(item => <button key={item.ward} type="button" className="catalog-district"
            aria-pressed={values.ward === item.ward} onClick={() => selectWard(item.ward)}>
            <img src={buildings.data?.find(building => building.ward === item.ward && building.photoUrl)?.photoUrl
              ?? districtImages[item.ward] ?? '/images/rooms-hanoi-exterior.webp'} alt="" loading="lazy" />
            <strong>{item.ward}</strong>
            <span className="catalog-district-count">{t('home.district.availableCount', { count: item.roomCount })}</span>
          </button>)}
        </div>
      </section>
    </aside>
  </div>
}

