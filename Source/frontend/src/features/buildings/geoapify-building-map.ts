import type { Coords, TileEvent } from 'leaflet'
import { geoapifyApiKey, type BuildingPoint } from './building-location'

export type BuildingMapFailure = 'CONFIG' | 'LOAD'

export class BuildingMapError extends Error {
  readonly reason: BuildingMapFailure
  constructor(reason: BuildingMapFailure) { super(reason); this.reason = reason }
}

export interface BuildingMapControls {
  setPoint(point: BuildingPoint): void
  destroy(): void
}

export async function createGeoapifyBuildingMap(element: HTMLElement, initial: BuildingPoint, callbacks: {
  markerTitle: string; onReady(): void; onPending(): void; onError(reason: BuildingMapFailure): void
  onMoveStart(): void; onMove(point: BuildingPoint): void
}): Promise<BuildingMapControls> {
  const apiKey = geoapifyApiKey()
  if (!apiKey) throw new BuildingMapError('CONFIG')
  const L = await import('leaflet')
  const map = L.map(element, { zoomAnimation: false }).setView([initial.latitude, initial.longitude], 17)
  const tiles = L.tileLayer(`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(apiKey)}`, {
    maxZoom: 20,
    attribution: 'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | <a href="https://openmaptiles.org/">© OpenMapTiles</a> | <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
  })
  const marker = L.marker([initial.latitude, initial.longitude], {
    draggable: true, title: callbacks.markerTitle,
    icon: L.divIcon({ className: 'building-location-pin', html: '<span></span>', iconSize: [28, 36], iconAnchor: [14, 35] }),
  }).addTo(map)
  const tileStates = new Map<string, { tile: HTMLElement; state: 'pending' | 'loaded' | 'failed' }>()
  const tileKey = (coords: Pick<Coords, 'x' | 'y' | 'z'>) => `${coords.z}/${coords.x}/${coords.y}`
  let status: 'pending' | 'ready' | 'error' = 'pending'
  let disposed = false; let moving = false; let dragging = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let observer: ResizeObserver | undefined

  function scheduleTimeout() {
    clearTimeout(timer)
    timer = setTimeout(() => { if (!disposed && status === 'pending') setStatus('error') }, 15000)
  }
  function setStatus(next: typeof status) {
    if (disposed || status === next) return
    status = next; clearTimeout(timer)
    if (next === 'ready') callbacks.onReady()
    else if (next === 'error') callbacks.onError('LOAD')
    else { callbacks.onPending(); scheduleTimeout() }
  }
  function refresh() {
    if (disposed) return
    const position = marker.getLatLng()
    if (moving || dragging || !map.getBounds().contains(position)) { setStatus('pending'); return }
    const zoom = Math.round(map.getZoom())
    const pixel = map.project(position, zoom).unscaleBy(tiles.getTileSize()).floor()
    const state = tileStates.get(tileKey({ x: pixel.x, y: pixel.y, z: zoom }))?.state
    setStatus(state === 'loaded' ? 'ready' : state === 'failed' ? 'error' : 'pending')
  }
  function track(event: TileEvent, state: 'pending' | 'loaded' | 'failed' | 'removed') {
    const key = tileKey(event.coords); const current = tileStates.get(key)
    if (state === 'pending') tileStates.set(key, { tile: event.tile, state })
    else if (current?.tile === event.tile) {
      if (state === 'removed') tileStates.delete(key)
      else tileStates.set(key, { tile: event.tile, state })
    }
    refresh()
  }
  function setPoint(point: BuildingPoint) {
    if (disposed) return
    marker.setLatLng([point.latitude, point.longitude])
    map.panTo([point.latitude, point.longitude], { animate: false })
    refresh()
  }

  tiles.on('tileloadstart', event => track(event, 'pending'))
  tiles.on('tileload', event => track(event, 'loaded'))
  tiles.on('tileerror', event => track(event, 'failed'))
  tiles.on('tileunload', event => track(event, 'removed'))
  marker.on('dragstart', () => { if (!disposed) { dragging = true; callbacks.onMoveStart(); refresh() } })
  marker.on('dragend', () => {
    if (disposed) return
    dragging = false
    const position = marker.getLatLng(); const point = { latitude: position.lat, longitude: position.lng }
    callbacks.onMove(point); setPoint(point)
  })
  map.on('movestart', () => { moving = true; refresh() })
  map.on('moveend', () => { moving = false; refresh() })
  map.on('click', event => {
    if (disposed) return
    callbacks.onMoveStart()
    const point = { latitude: event.latlng.lat, longitude: event.latlng.lng }
    callbacks.onMove(point); setPoint(point)
  })
  scheduleTimeout()
  tiles.addTo(map)
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => { if (!disposed) map.invalidateSize() })
    observer.observe(element)
  }
  refresh()
  return {
    setPoint,
    destroy() { disposed = true; clearTimeout(timer); observer?.disconnect(); map.remove() },
  }
}
