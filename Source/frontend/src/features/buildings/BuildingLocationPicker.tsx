import { useEffect, useRef, useState } from 'react'
import type { Coords, Map as LeafletMap, TileEvent } from 'leaflet'
import { FormError, RoomsButton, Spinner } from '../../components'
import { useStaffText } from '../../shared/i18n/staff'
import { findBuildingPoint, type BuildingPoint } from './building-location'

const HANOI: BuildingPoint = { latitude: 21.028511, longitude: 105.804817 }

export function BuildingLocationPicker({ address, value, onChange, disabled }: {
  address: string; value: BuildingPoint | null; onChange(value: BuildingPoint): void; disabled?: boolean
}) {
  const tr = useStaffText()
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState<BuildingPoint>(value ?? HANOI)
  const [searching, setSearching] = useState(false)
  const [message, setMessage] = useState('')
  const [mapError, setMapError] = useState('')
  const [mapReady, setMapReady] = useState(false)
  const [mapVersion, setMapVersion] = useState(0)
  const [mapProvider, setMapProvider] = useState<'osm' | 'topo'>('osm')
  const canvas = useRef<HTMLDivElement>(null)
  const map = useRef<LeafletMap | null>(null)
  const movePin = useRef<((next: BuildingPoint) => void) | null>(null)
  const lastSearch = useRef(0)
  const searchVersion = useRef(0)
  const latestPoint = useRef(point)

  useEffect(() => { latestPoint.current = point }, [point])
  useEffect(() => () => { searchVersion.current++ }, [])

  useEffect(() => {
    if (!open || !canvas.current) return
    let cancelled = false
    let observer: ResizeObserver | undefined
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined
    void import('leaflet').then(L => {
      if (cancelled || !canvas.current) return
      const initial = latestPoint.current
      // Leaflet's animated zoom may finish after a failed layer has caused this map to be removed.
      const instance = L.map(canvas.current, { zoomAnimation: false }).setView([initial.latitude, initial.longitude], 16)
      map.current = instance
      const nativeZoom = mapProvider === 'osm' ? 19 : 17
      const tiles = L.tileLayer(mapProvider === 'osm' ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
        : 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, maxNativeZoom: nativeZoom,
        attribution: mapProvider === 'osm' ? '&copy; OpenStreetMap contributors'
          : 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
      })
      const pin = L.marker([initial.latitude, initial.longitude], { draggable: true,
        icon: L.divIcon({ className: 'building-location-pin', html: '<span></span>', iconSize: [28, 36], iconAnchor: [14, 35] }),
      }).addTo(instance)
      const states = new Map<string, { tile: HTMLElement; state: 'pending' | 'loaded' | 'failed' }>()
      const key = (coords: Pick<Coords, 'x' | 'y' | 'z'>) => `${coords.z}/${coords.x}/${coords.y}`
      let moving = false; let dragging = false; let loadedOnce = false
      const refresh = () => {
        if (cancelled) return
        const position = pin.getLatLng(); const zoom = Math.min(Math.round(instance.getZoom()), nativeZoom)
        const pixel = instance.project(position, zoom).unscaleBy(tiles.getTileSize()).floor()
        const state = states.get(key({ x: pixel.x, y: pixel.y, z: zoom }))?.state
        const visible = instance.getBounds().contains(position)
        if (!moving && !dragging && visible && state === 'loaded') loadedOnce = true
        if (mapProvider === 'osm' && !moving && !dragging && visible && state === 'failed') {
          setMapReady(false); setMapError(''); setMapProvider('topo'); return
        }
        setMapReady(!moving && !dragging && visible && state === 'loaded')
        setMapError(!moving && !dragging && visible && state === 'failed' ? tr('Không thể tải bản đồ. Vui lòng thử lại.') : '')
      }
      const track = (event: TileEvent, state: 'pending' | 'loaded' | 'failed' | 'removed') => {
        const tileKey = key(event.coords); const current = states.get(tileKey)
        if (state === 'pending') states.set(tileKey, { tile: event.tile, state })
        else if (current?.tile === event.tile) {
          if (state === 'removed') states.delete(tileKey)
          else states.set(tileKey, { tile: event.tile, state })
        }
        refresh()
      }
      tiles.on('tileloadstart', event => track(event, 'pending'))
      tiles.on('tileload', event => track(event, 'loaded'))
      tiles.on('tileerror', event => track(event, 'failed'))
      tiles.on('tileunload', event => track(event, 'removed'))
      const updatePoint = (next: BuildingPoint) => {
        latestPoint.current = next; pin.setLatLng([next.latitude, next.longitude]); setPoint(next)
        instance.panTo([next.latitude, next.longitude]); refresh()
      }
      movePin.current = updatePoint
      pin.on('dragstart', () => { dragging = true; refresh() })
      pin.on('dragend', () => { dragging = false; const next = pin.getLatLng(); updatePoint({ latitude: next.lat, longitude: next.lng }) })
      instance.on('movestart', () => { moving = true; refresh() })
      instance.on('moveend', () => { moving = false; refresh() })
      instance.on('click', event => updatePoint({ latitude: event.latlng.lat, longitude: event.latlng.lng }))
      if (mapProvider === 'osm') fallbackTimer = setTimeout(() => { if (!cancelled && !loadedOnce) setMapProvider('topo') }, 8000)
      tiles.addTo(instance)
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => { if (!cancelled) instance.invalidateSize() })
        observer.observe(canvas.current)
      }
      refresh()
    }).catch(() => { if (!cancelled) setMapError(tr('Không thể tải bản đồ. Vui lòng thử lại.')) })
    return () => { cancelled = true; clearTimeout(fallbackTimer); observer?.disconnect(); map.current?.remove(); map.current = null; movePin.current = null; setMapReady(false) }
    // The map is created only when opened; later changes are synchronized below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mapVersion, mapProvider])

  async function search() {
    if (searching || Date.now() - lastSearch.current < 1000) return
    const version = ++searchVersion.current
    lastSearch.current = Date.now(); setSearching(true); setMessage('')
    try {
      const found = await findBuildingPoint(address)
      if (version !== searchVersion.current) return
      const next = found ?? HANOI
      latestPoint.current = next
      if (movePin.current) movePin.current(next)
      else setPoint(next)
      if (!found) setMessage(tr('Không tìm thấy địa chỉ, hãy kéo ghim tới vị trí tòa.'))
    } catch { if (version === searchVersion.current) setMessage(tr('Không thể tìm địa chỉ trên bản đồ.')) }
    finally { if (version === searchVersion.current) setSearching(false) }
  }

  function close() { searchVersion.current++; setSearching(false); setMessage(''); setOpen(false) }

  return <div className="building-location-picker">
    <p className="rooms-field-label">{tr('Vị trí tòa nhà')}</p>
    {value && <p>{tr('Vị trí đã chọn')}: {value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}</p>}
    {!open && <RoomsButton type="button" variant="outline" disabled={disabled} onClick={() => { latestPoint.current = value ?? HANOI; setPoint(value ?? HANOI); setMapError(''); setOpen(true) }}>{tr('Chọn vị trí trên bản đồ')}</RoomsButton>}
    {open && <>
      <p>{tr('Tìm địa chỉ rồi kéo ghim tới đúng cổng tòa.')}</p>
      <RoomsButton type="button" variant="outline" disabled={disabled || searching || !address.trim()} onClick={() => void search()}>{tr('Tìm trên bản đồ')}{searching && <Spinner label={tr('Đang tìm')} />}</RoomsButton>
      {message && <p role="status">{message}</p>}
      {mapError && <FormError>{mapError}</FormError>}
      {!mapReady && <>
        <RoomsButton type="button" variant="outline" disabled={disabled} onClick={() => {
          setMapError(''); setMapReady(false); setMapProvider('osm'); setMapVersion(version => version + 1)
        }}>{tr('Thử lại')}</RoomsButton></>}
      <div ref={canvas} className="building-location-map" aria-label={tr('Bản đồ chọn vị trí')} />
      <div className="building-setup-actions"><RoomsButton type="button" disabled={disabled || searching || !mapReady || !!mapError} onClick={() => {
        onChange({ latitude: Number(point.latitude.toFixed(6)), longitude: Number(point.longitude.toFixed(6)) }); close()
      }}>{tr('Xác nhận vị trí')}</RoomsButton>
        <RoomsButton type="button" variant="outline" disabled={disabled} onClick={close}>{tr('Hủy')}</RoomsButton></div>
    </>}
  </div>
}
