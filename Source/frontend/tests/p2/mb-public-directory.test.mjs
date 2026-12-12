import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, until, find, selectOption } from '../p3/contracts-dom.mjs'

const { mapEmbed, mapDirections } = source('features/public/usePublicBuildings.ts')
const { rankedBuildings } = source('features/public/nearby-search.ts')
const { findBuildingPoint } = source('features/buildings/building-location.ts')
const canvasModule = source('features/public/HomeModelCanvas.tsx')
canvasModule.HomeModelCanvas = () => React.createElement('div', { 'data-test-model': 'canvas' })
const { HomeModelExplorer } = source('features/public/HomeModelExplorer.tsx')

const building = { id: 42, code: 'NEW01', name: 'Tòa mới', address: '1 Phố Mới', ward: 'Phường A', district: 'Quận B',
  latitude: 21.01, longitude: 105.82, photoUrl: '/images/new-building.jpg' }
const unlocated = { ...building, id: 43, code: 'NEW02', name: 'Chưa có vị trí', latitude: null, longitude: null }
const room = { id: 99, code: '201', floor: 2, areaM2: 25, price: 3000000, maxOccupants: 2, buildingId: 42,
  buildingCode: 'NEW01', buildingName: 'Tòa mới', district: 'Quận B', ward: 'Phường A', imageUrl: null,
  roomTypes: [], roomType: null, hasBalcony: null, hasWindow: null, petsAllowed: null, buildingAmenities: [] }

test('PUB-08/UI-41: map URLs and nearby results use API coordinates, excluding a building without coordinates', () => {
  assert.equal(mapEmbed(building, 'en'), 'https://www.google.com/maps?q=21.01,105.82&hl=en&z=16&output=embed')
  assert.equal(mapDirections(building), 'https://www.google.com/maps/dir/?api=1&destination=21.01,105.82')
  assert.equal(mapEmbed(unlocated, 'vi'), null)
  assert.deepEqual(rankedBuildings({ latitude: 21, longitude: 105.8 }, [unlocated, building]).map(item => item.code), ['NEW01'])
})

test('BLD-12/A-67: Nominatim search uses one request with Vietnam parameters and handles no result', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async url => { calls.push(String(url)); return { ok: true, json: async () => [] } }
  try {
    assert.equal(await findBuildingPoint('Phố Mới, Hà Nội'), null)
    assert.equal(calls.length, 1)
    const url = new URL(calls[0])
    assert.equal(url.hostname, 'nominatim.openstreetmap.org')
    assert.equal(url.searchParams.get('countrycodes'), 'vn')
    assert.equal(url.searchParams.get('format'), 'jsonv2')
    assert.equal(url.searchParams.get('limit'), '1')
  } finally { globalThis.fetch = originalFetch }
})

test('BLD-12/A-67: a failed Nominatim request falls back to a Vietnam-only Photon result', async () => {
  const originalFetch = globalThis.fetch; const calls = []
  globalThis.fetch = async url => {
    calls.push(String(url))
    if (calls.length === 1) throw new TypeError('Failed to fetch')
    return { ok: true, json: async () => ({ features: [{ properties: { countrycode: 'VN' }, geometry: { type: 'Point', coordinates: [105.82, 21.01] } }] }) }
  }
  try {
    assert.deepEqual(await findBuildingPoint('Phố Mới, Hà Nội'), { latitude: 21.01, longitude: 105.82 })
    assert.equal(calls.length, 2)
    const fallback = new URL(calls[1])
    assert.equal(fallback.hostname, 'photon.komoot.io')
    assert.equal(fallback.searchParams.get('countrycode'), 'VN')
    assert.equal(fallback.searchParams.get('q'), 'Phố Mới, Hà Nội')
  } finally { globalThis.fetch = originalFetch }
})

test('BLD-12/A-67: the fallback cannot select a point outside Vietnam or invalid coordinates', async () => {
  const originalFetch = globalThis.fetch
  try {
    for (const feature of [
      { properties: { countrycode: 'US' }, geometry: { type: 'Point', coordinates: [-73.9, 40.7] } },
      { properties: { countrycode: 'VN' }, geometry: { type: 'Point', coordinates: [105.8, 91] } },
    ]) {
      let calls = 0
      globalThis.fetch = async () => ++calls === 1 ? { ok: false } : { ok: true, json: async () => ({ features: [feature] }) }
      assert.equal(await findBuildingPoint('Phố Mới, Hà Nội'), null)
    }
  } finally { globalThis.fetch = originalFetch }
})

test('PUB-08/UI-21: a new active building without a model shows its exterior and available rooms', async () => {
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/buildings', handler: call => call.url.endsWith('/public/buildings') ? ok([building, unlocated])
      : ok({ ...building, waterMode: 'PER_M3', amenities: [], description: null, rooms: [room], unavailableRooms: [], rates: {}, upcomingRates: [] }) },
  ] })
  try {
    await until(() => find(app.container, node => node.tagName === 'SELECT')[0]?.options?.some(option => option.value === 'NEW01'), 'new building option')
    const selector = find(app.container, node => node.tagName === 'SELECT')[0]
    selectOption(app.container, selector, 'NEW01')
    await until(() => app.container.textContent.includes('Tòa này hiện chưa có mô hình 3D'), 'fallback notice')
    await until(() => app.container.textContent.includes('201'), 'available room')
    assert.ok(find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === building.photoUrl).length)
    assert.equal(find(app.container, node => node.getAttribute('data-test-model') === 'canvas').length, 0)
    assert.equal(find(app.container, node => node.getAttribute('class')?.includes('home-model-controls')).length, 0)
  } finally { await app.stop() }
})
