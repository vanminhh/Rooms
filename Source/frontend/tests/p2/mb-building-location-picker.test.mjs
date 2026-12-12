import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { draftFirst, runTestModule } from '../draft-root.mjs'
import { React, source, mountContractPage, until, wait, buttonByText, dispatch, isDisabled } from '../p3/contracts-dom.mjs'

const require = createRequire(import.meta.url)

class Events {
  handlers = new Map()
  on(name, callback) { this.handlers.set(name, callback); return this }
  emit(name, event = {}) { this.handlers.get(name)?.(event) }
}

// Leaflet and Nominatim are external edges; the picker itself runs unchanged.
function leafletFixture() {
  const maps = []; const layers = []; const markers = []
  const fake = {
    map(_container, options) {
      const map = new Events()
      map.options = options
      map.setView = () => map
      map.getZoom = () => map.zoom ?? 16
      map.project = (point, zoom) => { map.projectedZoom = zoom; return { unscaleBy: () => ({ floor: () => ({ x: Math.floor(point.lng), y: Math.floor(point.lat) }) }) } }
      map.getBounds = () => ({ contains: () => map.visible !== false })
      map.panTo = () => { map.emit('movestart'); map.emit('moveend'); return map }
      map.invalidateSize = () => map
      map.remove = () => { map.removed = true }
      maps.push(map); return map
    },
    tileLayer(url, options) {
      const layer = new Events()
      layer.url = url; layer.options = options
      layer.addTo = () => layer
      layer.getTileSize = () => ({ x: 256, y: 256 })
      layers.push(layer); return layer
    },
    marker(initial) {
      const marker = new Events()
      marker.position = { lat: initial[0], lng: initial[1] }
      marker.addTo = () => marker
      marker.setLatLng = ([lat, lng]) => { marker.position = { lat, lng }; return marker }
      marker.getLatLng = () => marker.position
      markers.push(marker); return marker
    },
    divIcon: () => ({}),
  }
  return { fake, maps, layers, markers }
}

function picker(fixture, search) {
  const mod = { exports: {} }
  runTestModule(draftFirst('src/features/buildings/BuildingLocationPicker.tsx'), mod, id => {
    if (id === 'leaflet') return fixture.fake
    if (id === '../../components') return source('components/index.ts')
    if (id === '../../shared/i18n/staff') return source('shared/i18n/staff.ts')
    if (id === './building-location') return { findBuildingPoint: search }
    return require(id)
  })
  return mod.exports.BuildingLocationPicker
}

const target = { z: 16, x: 105, y: 21 }
const event = (coords, tile = {}) => ({ coords, tile })
const click = (app, label) => dispatch(app.container, buttonByText(app.container, label), 'click')

test('BLD-12: a failed OSM tile switches to the fallback map and confirms only a loaded pin tile', async () => {
  const fixture = leafletFixture(); const chosen = []
  const app = await mountContractPage(picker(fixture, async () => null), { props: { address: 'Hà Nội', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.layers.length === 1, 'primary map created')
    assert.equal(fixture.maps[0].options.zoomAnimation, false, 'the map can be safely replaced during zoom')
    assert.match(fixture.layers[0].url, /tile\.openstreetmap\.org/)
    const failed = event(target)
    fixture.layers[0].emit('tileloadstart', failed); fixture.layers[0].emit('tileerror', failed)
    await until(() => fixture.layers.length === 2, 'fallback map created')
    assert.match(fixture.layers[1].url, /tile\.opentopomap\.org/)
    assert.match(fixture.layers[1].options.attribution, /OpenTopoMap/)
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')))
    fixture.maps[1].zoom = 19
    const fallbackTile = event({ ...target, z: 17 })
    fixture.layers[1].emit('tileloadstart', fallbackTile); fixture.layers[1].emit('tileload', fallbackTile)
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'fallback tile under the pin loaded')
    assert.equal(fixture.maps[1].projectedZoom, 17, 'fallback native zoom is used for tile readiness')
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.028511, longitude: 105.804817 }])
  } finally { await app.stop() }
})

test('BLD-12: only a loaded tile covering the pin permits confirmation; cached tiles survive map movement', async () => {
  const fixture = leafletFixture(); const chosen = []
  const app = await mountContractPage(picker(fixture, async () => null), { props: { address: 'Hà Nội', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.layers.length === 1, 'map created')
    const layer = fixture.layers[0]; const map = fixture.maps[0]
    const pinTile = event(target); const neighbor = event({ z: 16, x: 106, y: 21 })
    layer.emit('tileloadstart', pinTile); layer.emit('tileloadstart', neighbor)
    layer.emit('tileload', neighbor)
    await wait(20)
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'a loaded neighboring tile is insufficient')
    layer.emit('tileload', pinTile); layer.emit('tileerror', neighbor)
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'pin tile loaded')
    map.emit('movestart')
    await until(() => isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'moving locks confirmation')
    map.emit('moveend')
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'cached pin tile still valid')
    map.visible = false; map.emit('moveend')
    await until(() => isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'off-screen pin cannot be confirmed')
    assert.deepEqual(chosen, [])
  } finally { await app.stop() }
})

test('BLD-12/LOC-01: failed or stale pin tiles do not enable confirmation and retry is translated', async () => {
  const fixture = leafletFixture()
  const app = await mountContractPage(picker(fixture, async () => null), { language: 'en', props: { address: 'Hà Nội', value: null, onChange() {} } })
  try {
    click(app, 'Choose a location on the map')
    await until(() => fixture.layers.length === 1, 'map created')
    const layer = fixture.layers[0]; const oldTile = event(target); const currentTile = event(target)
    layer.emit('tileloadstart', oldTile); layer.emit('tileloadstart', currentTile)
    layer.emit('tileload', oldTile)
    await wait(20)
    assert.ok(isDisabled(buttonByText(app.container, 'Confirm location')), 'a late load for a replaced tile is ignored')
    layer.emit('tileerror', currentTile)
    await until(() => fixture.layers.length === 2, 'fallback map created')
    const fallbackTile = event(target)
    fixture.layers[1].emit('tileloadstart', fallbackTile); fixture.layers[1].emit('tileerror', fallbackTile)
    await until(() => app.container.textContent.includes('Could not load the map.'), 'tile failure displayed')
    assert.ok(buttonByText(app.container, 'Retry'))
    click(app, 'Retry')
    await until(() => fixture.layers.length === 3, 'map retry created a fresh layer')
    assert.ok(isDisabled(buttonByText(app.container, 'Confirm location')))
    const retried = event(target)
    fixture.layers[2].emit('tileloadstart', retried); fixture.layers[2].emit('tileload', retried)
    await until(() => !isDisabled(buttonByText(app.container, 'Confirm location')), 'retry loaded the pin tile')
  } finally { await app.stop() }
})

test('BLD-12/A-67: an in-flight address search cannot confirm or move a newly reopened picker', async () => {
  const fixture = leafletFixture(); const chosen = []; let resolveSearch
  const pending = new Promise(resolve => { resolveSearch = resolve })
  const app = await mountContractPage(picker(fixture, () => pending), { props: { address: 'Hà Nội', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.layers.length === 1, 'map created')
    const tile = event(target)
    fixture.layers[0].emit('tileloadstart', tile); fixture.layers[0].emit('tileload', tile)
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'pin tile loaded')
    click(app, 'Tìm trên bản đồ')
    await until(() => isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'search locks confirmation')
    click(app, 'Hủy')
    await until(() => buttonByText(app.container, 'Chọn vị trí trên bản đồ'), 'picker closed')
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.layers.length === 2, 'picker reopened')
    const nextTile = event(target)
    fixture.layers[1].emit('tileloadstart', nextTile); fixture.layers[1].emit('tileload', nextTile)
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'reopened map ready')
    resolveSearch({ latitude: 42, longitude: 100 })
    await wait(30)
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.028511, longitude: 105.804817 }])
  } finally { await app.stop() }
})

test('BLD-12/A-67: an address found before Leaflet loads places the pin at that same location', async () => {
  const fixture = leafletFixture(); const actualLeaflet = fixture.fake; const chosen = []; let resolveLeaflet
  fixture.fake = { __esModule: true, then: resolve => { resolveLeaflet = () => resolve(actualLeaflet) } }
  const app = await mountContractPage(picker(fixture, async () => ({ latitude: 22, longitude: 106 })), {
    props: { address: 'Hà Nội', value: null, onChange: value => chosen.push(value) },
  })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => resolveLeaflet, 'Leaflet import waiting')
    click(app, 'Tìm trên bản đồ')
    await until(() => !isDisabled(buttonByText(app.container, 'Tìm trên bản đồ')), 'search finished before import')
    resolveLeaflet()
    await until(() => fixture.layers.length === 1, 'map created after search')
    assert.deepEqual(fixture.markers[0].position, { lat: 22, lng: 106 })
    const tile = event({ z: 16, x: 106, y: 22 })
    fixture.layers[0].emit('tileloadstart', tile); fixture.layers[0].emit('tileload', tile)
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'found position tile loaded')
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 22, longitude: 106 }])
  } finally { await app.stop() }
})
