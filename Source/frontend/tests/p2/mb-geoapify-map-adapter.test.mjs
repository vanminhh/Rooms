import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { draftFirst, runTestModule } from '../draft-root.mjs'
import { fakeDocument } from './public-dom.mjs'

const require = createRequire(import.meta.url)

function fakeLeaflet() {
  const maps = []; const layers = []; const markers = []
  class Evented {
    constructor() { this.listeners = new Map() }
    on(name, handler) { this.listeners.set(name, handler); return this }
    emit(name, event = {}) { this.listeners.get(name)?.(event) }
  }
  class FakeMap extends Evented {
    constructor(element, options) { super(); this.element = element; this.options = options; maps.push(this) }
    setView(point, zoom) { this.center = point; this.zoom = zoom; return this }
    getBounds() { return { contains: () => true } }
    getZoom() { return this.zoom }
    project() { return { unscaleBy: () => ({ floor: () => ({ x: 12, y: 34 }) }) } }
    panTo(point, options) { this.center = point; this.panOptions = options; this.emit('movestart'); this.emit('moveend') }
    invalidateSize() {}
    remove() { this.removed = true }
  }
  class FakeLayer extends Evented {
    constructor(url, options) { super(); this.url = url; this.options = options; layers.push(this) }
    addTo(map) { this.map = map; return this }
    getTileSize() { return { x: 256, y: 256 } }
  }
  class FakeMarker extends Evented {
    constructor(position, options) { super(); this.position = position; this.options = options; markers.push(this) }
    addTo(map) { this.map = map; return this }
    getLatLng() { return { lat: this.position[0], lng: this.position[1] } }
    setLatLng(position) { this.position = position; return this }
  }
  return { maps, layers, markers, map: (element, options) => new FakeMap(element, options),
    tileLayer: (url, options) => new FakeLayer(url, options), marker: (point, options) => new FakeMarker(point, options),
    divIcon: options => options }
}

function adapter(leaflet, key) {
  const mod = { exports: {} }
  runTestModule(draftFirst('src/features/buildings/geoapify-building-map.ts'), mod, id => {
    if (id === './building-location') return { geoapifyApiKey: () => key }
    if (id === 'leaflet') return leaflet
    return require(id)
  })
  return mod.exports
}

function callbacks() {
  const state = { statuses: [], moves: [], starts: 0 }
  return { state, markerTitle: 'Building location', onReady: () => state.statuses.push('ready'),
    onPending: () => state.statuses.push('pending'), onError: reason => state.statuses.push(reason),
    onMoveStart: () => { state.starts++ }, onMove: point => state.moves.push(point) }
}

test('BLD-12: a missing Geoapify key cannot create a map', async () => {
  const leaflet = fakeLeaflet(); const api = adapter(leaflet, '')
  await assert.rejects(api.createGeoapifyBuildingMap(fakeDocument.createElement('div'), { latitude: 21, longitude: 105 }, callbacks()), error => error.reason === 'CONFIG')
  assert.equal(leaflet.maps.length, 0)
})

test('BLD-12: map readiness follows the tile under the draggable pin and recovers after an error', async () => {
  const leaflet = fakeLeaflet(); const api = adapter(leaflet, 'test-public-key'); const handlers = callbacks()
  const controls = await api.createGeoapifyBuildingMap(fakeDocument.createElement('div'), { latitude: 21, longitude: 105 }, handlers)
  try {
    const map = leaflet.maps[0]; const tiles = leaflet.layers[0]; const marker = leaflet.markers[0]
    const url = new URL(tiles.url.replace('{z}', '17').replace('{x}', '12').replace('{y}', '34'))
    assert.equal(url.hostname, 'maps.geoapify.com')
    assert.equal(url.searchParams.get('apiKey'), 'test-public-key')
    assert.match(tiles.options.attribution, /Geoapify/)
    assert.match(tiles.options.attribution, /OpenStreetMap/)
    assert.match(tiles.options.attribution, /OpenMapTiles/)
    assert.equal(marker.options.draggable, true)
    assert.equal(marker.options.title, 'Building location')
    const event = { coords: { z: 17, x: 12, y: 34 }, tile: {} }
    tiles.emit('tileloadstart', event)
    assert.deepEqual(handlers.state.statuses, [])
    tiles.emit('tileload', event)
    assert.deepEqual(handlers.state.statuses, ['ready'])
    tiles.emit('tileerror', event)
    assert.deepEqual(handlers.state.statuses, ['ready', 'LOAD'])
    tiles.emit('tileload', event)
    assert.deepEqual(handlers.state.statuses, ['ready', 'LOAD', 'ready'])
    marker.emit('dragstart')
    marker.position = [21.03, 105.8]
    marker.emit('dragend')
    assert.equal(handlers.state.starts, 1)
    assert.deepEqual(handlers.state.moves, [{ latitude: 21.03, longitude: 105.8 }])
    assert.deepEqual(map.center, [21.03, 105.8])
    assert.equal(map.panOptions.animate, false)
    assert.deepEqual(handlers.state.statuses.slice(-2), ['pending', 'ready'])
    map.emit('click', { latlng: { lat: 21.04, lng: 105.81 } })
    assert.equal(handlers.state.starts, 2)
    assert.deepEqual(handlers.state.moves.at(-1), { latitude: 21.04, longitude: 105.81 })
    controls.setPoint({ latitude: 21.05, longitude: 105.82 })
    assert.deepEqual(marker.position, [21.05, 105.82])
  } finally { controls.destroy() }
  assert.equal(leaflet.maps[0].removed, true)
  leaflet.markers[0].emit('dragstart')
  assert.equal(handlers.state.starts, 2)
})

test('BLD-12: a tile that never arrives reports a load error', async () => {
  const originalSetTimeout = globalThis.setTimeout; const originalClearTimeout = globalThis.clearTimeout
  let timeout
  globalThis.setTimeout = (handler, delay) => { assert.equal(delay, 15000); timeout = handler; return 1 }
  globalThis.clearTimeout = () => {}
  let controls
  try {
    const leaflet = fakeLeaflet(); const api = adapter(leaflet, 'test-public-key'); const handlers = callbacks()
    controls = await api.createGeoapifyBuildingMap(fakeDocument.createElement('div'), { latitude: 21, longitude: 105 }, handlers)
    timeout()
    assert.deepEqual(handlers.state.statuses, ['LOAD'])
  } finally { controls?.destroy(); globalThis.setTimeout = originalSetTimeout; globalThis.clearTimeout = originalClearTimeout }
})