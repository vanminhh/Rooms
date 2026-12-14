import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { IllustrationLabel, RoomsButton, SectionHeading } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import { getPublicFilters, publicQueryKeys } from './api'
import { listModelBuildings } from './area-buildings'
import { modelListings, otherUnavailableRooms, unavailableRoomLabel, type ModelListing } from './home-model-inventory'
import { labelOf } from './attributes'
import { mapDirections, publicBuildingAddress, usePublicBuildings } from './usePublicBuildings'
import { HomeModelCanvas } from './HomeModelCanvas'
import { RoomPreviewDialog, type RoomPreviewSelection } from './RoomPreviewDialog'
import { findModelBuilding, haDongModel, thanhXuanModel, isHiddenGroundModelRoom, modelIdForBuilding, type ModelBuildingId, type ModelRoomStatus, type ModelSide } from './model-catalog'
import { hasApprovedRoomPosition } from './home-approved-layout'
import './home-model-explorer.css'

const thanhXuanPhotos = import.meta.glob<string>('../../assets/building-models/thanh-xuan-rooms/*.jpg', {
  eager: true, query: '?url', import: 'default',
})

const haDongRoomNotes = {
  A: 'home.model.haDongRoomA',
  B: 'home.model.haDongRoomB',
  C: 'home.model.haDongRoomC',
} as const

export function HomeModelExplorer() {
  const { formatMoney } = usePublicMoney()
  const { lang, t } = useI18n()
  const [params] = useSearchParams()
  const legacy = params.get('model3d') === 'legacy'
  const [focus, setFocus] = useState<'core' | 'exit' | null>(null)
  const [selectedCode, setSelectedCode] = useState<string | null>('DD01')
  const [floor, setFloor] = useState<number | null>(null)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [side, setSide] = useState<ModelSide>('iso')
  const [resetKey, setResetKey] = useState(0)
  const [showLofts, setShowLofts] = useState(false)
  const [preview, setPreview] = useState<RoomPreviewSelection | null>(null)
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const locations = usePublicBuildings({ refetchInterval: 60_000, freshInventory: true })
  const publicBuildingLocations = useMemo(() => (locations.data ?? []).map(item => ({ ...item, modelId: item.legacyOriginCode ? modelIdForBuilding(item.legacyOriginCode) : null })), [locations.data])
  const directory = useQuery({
    queryKey: ['public', 'model-buildings', lang, publicBuildingLocations.map(item => item.id).join(',')],
    queryFn: () => listModelBuildings(publicBuildingLocations), enabled: locations.data !== undefined,
    refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 60_000,
  })
  // Do not present stale prices or room statuses while a refresh is pending or has failed (PUB-05).
  const currentDirectory = directory.isFetching || directory.isError ? undefined : directory.data
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters })
  const roomStatuses = useMemo(() => {
    const statuses = new Map<string, ModelRoomStatus>()
    for (const mapped of publicBuildingLocations) {
      const publicRooms = modelListings(currentDirectory?.find(item => item.code === mapped.code))
      const layout = findModelBuilding(mapped.modelId)
      if (!layout) continue
      for (const slot of layout.rooms) {
        const room = publicRooms.find(room => room.floor === slot.floor && room.code === slot.code)
        if (room) statuses.set(slot.id, room.modelStatus)
      }
    }
    return statuses
  }, [currentDirectory, publicBuildingLocations])
  const location = publicBuildingLocations.find(item => item.code === selectedCode)
  const buildingId = location?.modelId ?? null
  const model = location ? findModelBuilding(buildingId) : undefined
  const isHaDong = !!location && buildingId === haDongModel.id
  const isThanhXuan = !!location && buildingId === thanhXuanModel.id
  const illustration = isHaDong ? haDongModel : isThanhXuan ? thanhXuanModel : undefined
  const isIllustration = Boolean(illustration)
  const haDongCutaway = isHaDong && floor === 1
  const noModel = !!location && !buildingId
  const showRealPhoto = !!location?.photoUrl && failedPhoto !== location.photoUrl
  const buildingLabel = location ? { code: location.code, district: location.ward || location.district } : illustration
  const building = location && currentDirectory?.find(item => item.code === location.code)
  const rooms = modelListings(building)
  const vacantRooms = building?.rooms ?? []
  const statusText = (status: ModelRoomStatus) => t(status === 'rented' ? 'home.model.rented' : 'home.model.available')
  const openRoom = (room: ModelListing) => setPreview({ id: room.id, code: room.code, building: name, includeInventory: true })
  const positionedRooms = model?.rooms.filter(room => legacy || hasApprovedRoomPosition(model.id, room)) ?? []
  const listedModelRooms = positionedRooms.filter(room => roomStatuses.has(room.id))
  const offPlan = rooms.filter(room => (floor === null || floor === room.floor)
    && !isHiddenGroundModelRoom(buildingId, room)
    && !listedModelRooms.some(slot => slot.floor === room.floor && slot.code === room.code))
  const unmodeledRooms = noModel ? [...offPlan].sort((a, b) => a.floor - b.floor || a.code.localeCompare(b.code, undefined, { numeric: true })) : []
  const selected = model?.rooms.find(room => room.id === roomId)
  const listing = selected && rooms.find(room => room.floor === selected.floor && room.code === selected.code)
  const roomOptions = (isIllustration ? positionedRooms : listedModelRooms).filter(room => floor === null || room.floor === floor)
  const roomFloors = [...new Set(roomOptions.map(room => room.floor))].sort((a, b) => b - a)
  const name = building?.name ?? location?.name ?? t('home.model.network')
  const address = building ? [building.address, building.ward, building.district, t('areas.city')].filter(Boolean).join(', ')
    : location ? publicBuildingAddress(location) : undefined
  const fromPrice = vacantRooms.reduce<number | undefined>((min, room) => min === undefined ? room.price : Math.min(min, room.price), undefined)
  const floorLabel = (value: number) => value === 0 ? t('home.model.basement')
    : value === 1 ? t(buildingId === 'DD01' ? 'home.model.groundParking' : 'home.model.ground')
      : t('home.model.floor', { floor: value })
  const chooseBuilding = (id: ModelBuildingId | null, code?: string | null) => {
    const target = code === undefined ? publicBuildingLocations.find(item => item.modelId === id)?.code ?? null : code
    if (id && !target) return
    setSelectedCode(target)
    setFocus(null)
    setFloor(null)
    setRoomId(null)
    setSide('iso')
    setShowLofts(false)
    setFailedPhoto(null)
    setResetKey(key => key + 1)
  }
  const chooseRoom = (id: string) => {
    const room = model?.rooms.find(item => item.id === id)
    if (room && (isIllustration || roomStatuses.has(id))) {
      if (isIllustration && floor === null) setSide('iso')
      setFocus(null)
      setFloor(room.floor)
      setRoomId(room.id)
      const publicRoom = rooms.find(item => item.floor === room.floor && item.code === room.code)
      if (publicRoom) openRoom(publicRoom)
    }
  }
  const chooseFloor = (value: number | null) => {
    setFocus(null)
    setFloor(value)
    setRoomId(isThanhXuan ? model?.rooms.find(room => room.floor === value)?.id ?? null : null)
    if (isIllustration) setSide(value === null ? 'iso' : 'top')
    setResetKey(key => key + 1)
  }
  const chooseView = (view: ModelSide) => {
    if (!isThanhXuan && !haDongCutaway && !legacy && floor !== 0) chooseFloor(null)
    else setResetKey(key => key + 1)
    setSide(view)
  }
  const chooseFocus = (value: 'core' | 'exit') => {
    if (floor === null || floor === 0) setFloor(2)
    setRoomId(null)
    setFocus(value)
    setResetKey(key => key + 1)
  }

  const haDongNote = selected && haDongRoomNotes[selected.assetSlot as keyof typeof haDongRoomNotes]

  return <section id="mo-hinh-3d" className="home-model-explorer" aria-label={t('home.model.title')}>
    <header className="home-model-heading">
      <SectionHeading eyebrow={t('home.model.eyebrow')} description={t('home.model.intro')}>{t('home.model.title')}</SectionHeading>
      {!model && <ul className="home-model-legend" aria-label={t('home.model.legend')}>
        <li data-kind="available">{t('home.model.available')}</li>
        <li data-kind="rented">{t('home.model.rented')}</li>
      </ul>}
    </header>
    <div className="home-model-grid">
      <div className={noModel ? 'home-model-stage home-model-stage--unmodeled' : 'home-model-stage'}>
        <div className="home-model-toolbar">
          <label className="home-model-picker">{t('areas.chooseBuilding')}
            <select value={location?.code ?? ''} onChange={event => chooseBuilding(null, event.target.value || null)}>
              <option value="">{t('home.model.network')}</option>
              {publicBuildingLocations.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
            </select>
          </label>
          {!noModel && <button type="button" className="home-model-perspective" onClick={() => chooseView('iso')}>↺ {t('home.model.iso')}</button>}
        </div>
        {noModel && location ? <div className="home-model-fallback">
          <div className="home-model-fallback-notice">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M12 2.75 20 7.3v9.4L12 21.25 4 16.7V7.3L12 2.75Z" /><path d="m4 7.3 8 4.55 8-4.55M12 11.85v9.4" />
            </svg>
            <div><strong>{t('home.model.noModel')}</strong><p>{t('home.model.noModelHelp')}</p></div>
          </div>
          <figure className="home-model-fallback-photo">
            <img src={showRealPhoto ? location.photoUrl! : '/images/rooms-hanoi-exterior.webp'}
              onError={() => { if (showRealPhoto) setFailedPhoto(location.photoUrl) }}
              alt={t(showRealPhoto ? 'home.model.exteriorCaption' : 'home.model.placeholderCaption', { code: location.code, name: location.name })} />
            {showRealPhoto ? <figcaption>{t('home.model.exteriorCaption', { code: location.code, name: location.name })}</figcaption>
              : <IllustrationLabel className="home-model-photo-placeholder">{t('home.model.placeholderCaption', { code: location.code, name: location.name })}</IllustrationLabel>}
          </figure>
        </div> : <div className="home-model-canvas">
          <HomeModelCanvas buildingId={location ? buildingId : null} floor={floor} roomId={roomId} side={side} resetKey={resetKey}
            legacy={legacy} focus={focus} onPickFloor={chooseFloor} showLofts={showLofts}
            roomStatuses={roomStatuses} onPickRoom={chooseRoom} onPickBuilding={chooseBuilding} />
        </div>}
        {model && <div className="home-model-controls">
          <div className="home-model-levels" role="group" aria-label={t('room.floor')}>
            <button type="button" aria-pressed={floor === null} onClick={() => chooseFloor(null)}>{t('home.model.exterior')}</button>
            {isHaDong ? <button type="button" aria-pressed={haDongCutaway} onClick={() => chooseFloor(1)}>{t('home.model.cutaway')}</button>
              : Array.from({ length: model.floors + (isThanhXuan ? 0 : 1) }, (_, index) => model.floors - index).map(value =>
                <button type="button" key={value} aria-pressed={floor === value} onClick={() => chooseFloor(value)}>{isThanhXuan ? t('home.model.floor', { floor: value }) : floorLabel(value)}</button>)}
          </div>
          <div className="home-model-views" role="group" aria-label={t('home.model.angle')}>
            {isIllustration ? <>
              {(haDongCutaway || (isThanhXuan && floor !== null))
                ? <button type="button" aria-pressed={side === 'iso'} onClick={() => chooseView('iso')}>{t('home.model.iso')}</button>
                : <>
                  <button type="button" aria-pressed={side === 'front'} onClick={() => chooseView('front')}>{t('home.model.front')}</button>
                  <button type="button" aria-pressed={side === 'back'} onClick={() => chooseView('back')}>{t('home.model.rear')}</button>
                </>}
              <button type="button" aria-pressed={side === 'top'} onClick={() => chooseView('top')}>{t('home.model.top')}</button>
              {haDongCutaway && <button type="button" aria-pressed={showLofts} onClick={() => setShowLofts(visible => !visible)}>{t('home.model.lofts')}</button>}
            </> : <>
              <button type="button" aria-pressed={side === 'front' && (legacy || floor === null)} onClick={() => chooseView('front')}>{t('home.model.front')}</button>
              <button type="button" aria-pressed={side === 'right' && (legacy || floor === null)} onClick={() => chooseView('right')}>{t('home.model.side')}</button>
              {!legacy && <>
                <button type="button" aria-pressed={side === 'back' && floor === null} onClick={() => chooseView('back')}>{t('home.model.rear')}</button>
                <button type="button" aria-pressed={focus === 'core'} onClick={() => chooseFocus('core')}>{t('home.model.core')}</button>
                <button type="button" aria-pressed={focus === 'exit'} onClick={() => chooseFocus('exit')}>{t('home.model.exit')}</button>
              </>}
            </>}
          </div>
        </div>}
      </div>
      <aside className="home-model-info" aria-label={t('home.model.details')}>
        <div className="home-model-meta">
          <span className="home-model-code">{buildingLabel ? t('home.model.code', { code: buildingLabel.code, district: buildingLabel.district })
            : t('home.model.eyebrow')}</span>
          {isIllustration && <small>{t('home.model.illustration')}</small>}
          {location && building && <span className="home-model-badge">{t('home.district.availableCount', { count: vacantRooms.length })}</span>}
        </div>
        <h3>{name}</h3>
        {address && <p className="home-model-address">{address}</p>}
        {locations.isPending && <p role="status">{t('buildings.directory.loading')}</p>}
        {locations.isError && <div role="alert"><p>{t('buildings.directory.error')}</p>
          <RoomsButton variant="outline" onClick={() => void locations.refetch()}>{t('common.retry')}</RoomsButton></div>}
        {(model || noModel) && <dl className="home-model-facts">
          {model && <div><dt>{t('home.model.scale')}</dt><dd>{isThanhXuan ? t('home.model.thanhXuanScale') : isHaDong ? t('home.model.haDongScale') : t('home.model.floors', { count: model.floors })}</dd></div>}
          {noModel && building?.floorCount != null && <div><dt>{t('home.model.buildingScale')}</dt><dd>{t('home.model.buildingFloors', { count: building.floorCount })}</dd></div>}
          {building?.description && <div><dt>{t('home.model.description')}</dt><dd>{building.description}</dd></div>}
          {!isIllustration && building && <div><dt>{t('home.model.available')}</dt><dd>{t('home.district.availableCount', { count: vacantRooms.length })}</dd></div>}
          {fromPrice !== undefined && <div><dt>{t('home.model.price')}</dt><dd>{t('home.showcase.from', { price: formatMoney(fromPrice) })}</dd></div>}
          {building && building.amenities.length > 0 && catalog.data && <div><dt>{t('building.amenities.title')}</dt>
            <dd>{building.amenities.map(code => labelOf(code, catalog.data.amenities, lang)).join(', ')}</dd></div>}
        </dl>}
        {location && directory.isFetching && <p role="status">{t('rooms.list.loading')}</p>}
        {location && directory.isError && <div role="alert"><p>{t('home.model.loadError')}</p>
          <RoomsButton variant="outline" onClick={() => void directory.refetch()}>{t('common.retry')}</RoomsButton></div>}
        {noModel && !directory.isFetching && directory.isSuccess && !building && <div role="alert"><p>{t('home.model.buildingUnavailable')}</p>
          <RoomsButton variant="outline" onClick={() => { void locations.refetch(); void directory.refetch() }}>{t('common.retry')}</RoomsButton></div>}
        <p className="home-model-note" aria-live="polite">{isThanhXuan
          ? selected ? [t('home.model.floor', { floor: selected.floor }), t('room.name', { code: selected.code }), selected.floor <= 2 ? t('home.model.studio') : null].filter(Boolean).join(' · ') : t('home.model.thanhXuanHint')
          : isHaDong
          ? haDongNote && selected ? t('room.name', { code: selected.code }) + ' · ' + t(haDongNote) : t('home.model.haDongHint')
          : selected
          ? [floorLabel(selected.floor), t('room.name', { code: selected.code }), listing ? statusText(listing.modelStatus) : t('home.model.noStatus')].join(' · ')
          : noModel ? t('home.model.chooseRoomList') : buildingId === 'DD01' && floor === 1 ? t('home.model.groundParking') : t(model ? 'home.model.hint' : 'home.model.choose')}</p>
        {roomFloors.length > 0 && <section className="home-model-plan" aria-label={t('home.model.plan')}>
          <header><h4>{t('home.model.plan')}</h4>
            {(!isIllustration || rooms.length > 0) && <ul className="home-model-legend" aria-label={t('home.model.legend')}>
              <li data-kind="available">{t('home.model.planVacant')}</li>
              <li data-kind="rented">{t('home.model.rented')}</li>
            </ul>}
          </header>
          {roomFloors.map(level => <div className="home-model-plan-floor" key={level} role="group" aria-label={t('home.model.floor', { floor: level })}>
            <span className="home-model-plan-label">{t('home.model.floor', { floor: level })}</span>
            <div className="home-model-room-options">
              {roomOptions.filter(room => room.floor === level).sort((a, b) => a.code.localeCompare(b.code, lang, { numeric: true })).map(room => {
                const status = roomStatuses.get(room.id)
                const label = t('room.name', { code: room.code })
                return <button type="button" key={room.id} aria-pressed={room.id === roomId}
                  data-state={status} aria-label={status ? label + ' · ' + statusText(status) : label}
                  onClick={() => chooseRoom(room.id)}><span className="rooms-visually-hidden">{t('room.name', { code: '' })}</span>{room.code}</button>
              })}
            </div>
          </div>)}
        </section>}
        {isThanhXuan && selected?.assetSlot && <div className="home-model-room-photos">
          {Object.entries(thanhXuanPhotos).filter(([path]) => path.includes('/' + selected.assetSlot + '-')).map(([path, url], index) =>
            <a key={path} href={url} target="_blank" rel="noreferrer">
              <img loading="lazy" src={url} alt={t('home.model.roomPhoto', { code: selected.code, count: index + 1 })} />
            </a>)}
        </div>}
        {noModel && unmodeledRooms.length > 0 && <div className="home-model-unmodeled-rooms" role="group" aria-label={t('home.model.rooms')}>
          {unmodeledRooms.map(room => <button key={room.id} type="button" data-state={room.modelStatus}
            aria-label={`${t('room.name', { code: room.code })} · ${statusText(room.modelStatus)}`} onClick={() => openRoom(room)}>{t('room.name', { code: room.code })}</button>)}
        </div>}
        {noModel && building && unmodeledRooms.length === 0 && <p className="home-model-empty">{t('home.model.noViewableRooms')}</p>}
        {!noModel && offPlan.length > 0 && <div className="home-model-off-plan"><p>{t('home.model.offPlan')}</p>
          <div>{offPlan.map(room => <button key={room.id} type="button" data-state={room.modelStatus} onClick={() => openRoom(room)}>{t('room.name', { code: room.code })} · {statusText(room.modelStatus)} ↗</button>)}</div>
        </div>}
        {noModel && otherUnavailableRooms(building).map(room => <p key={room.id} className="home-model-note">
          {t('room.name', { code: room.code })} · {t(unavailableRoomLabel(room.status))}
        </p>)}
        {(!isIllustration || building) && <div className="home-model-links">
          {listing && <button type="button" className="home-model-primary" onClick={() => openRoom(listing)}>{t(listing.modelStatus === 'rented' ? 'home.model.openRentedRoom' : 'home.model.openRoom', { code: listing.code })}</button>}
          {building ? <Link to={noModel ? `/toa/${building.id}` : `/phong?buildingId=${building.id}`} className={listing ? undefined : 'home-model-primary'}>{t('home.model.list')}</Link>
            : location && noModel ? <Link to={`/toa/${location.id}`} className="home-model-primary">{t('home.model.list')}</Link>
            : <Link to={location ? `/phong?buildingId=${location.id}` : '/phong'} className="home-model-primary">{t('home.findVacant')}</Link>}
          {location && mapDirections(location) ? <a href={mapDirections(location) ?? undefined} target="_blank" rel="noopener noreferrer">{t('areas.directions')} ↗</a>
            : <Link to="/khu-vuc">{t('home.showcase.map')} ↗</Link>}
        </div>}
      </aside>
    </div>
    {preview && <RoomPreviewDialog key={`${preview.id ?? 'model'}-${preview.code}`} selection={preview} onClose={() => setPreview(null)} />}
  </section>
}
