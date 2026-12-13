import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, fail, until, find, selectOption, dispatch, buttonByText } from '../p3/contracts-dom.mjs'

const { mapEmbed, mapDirections } = source('features/public/usePublicBuildings.ts')
const { rankedBuildings } = source('features/public/nearby-search.ts')
const { findBuildingPoint } = source('features/buildings/building-location.ts')
const { normalizeGeoapifyKey } = source('features/buildings/geoapify-key-config.ts')
const canvasModule = source('features/public/HomeModelCanvas.tsx')
canvasModule.HomeModelCanvas = () => React.createElement('div', { 'data-test-model': 'canvas' })
const { HomeModelExplorer } = source('features/public/HomeModelExplorer.tsx')
const { PublicAreasPage } = source('pages/public/PublicAreasPage.tsx')
const { PublicBuildingPage } = source('pages/public/PublicBuildingPage.tsx')
const isBuildingDirectory = url => ['/api/v1/public/buildings', '/api/v1/public/buildings/live-directory'].includes(new URL(url, 'http://local').pathname)

const building = { id: 42, code: 'NEW01', name: 'Tòa mới', address: '1 Phố Mới', ward: 'Phường A', district: 'Quận B',
  latitude: 21.01, longitude: 105.82, photoUrl: '/images/new-building.jpg' }
const unlocated = { ...building, id: 43, code: 'NEW02', name: 'Chưa có vị trí', latitude: null, longitude: null }
const room = { id: 99, code: '201', floor: 2, areaM2: 25, price: 3000000, maxOccupants: 2, buildingId: 42,
  buildingCode: 'NEW01', buildingName: 'Tòa mới', district: 'Quận B', ward: 'Phường A', imageUrl: null,
  roomTypes: [], roomType: null, hasBalcony: null, hasWindow: null, petsAllowed: null, buildingAmenities: [] }

test('BLD-12: Geoapify configuration accepts a key or a provider URL without exposing the URL', () => {
  assert.equal(normalizeGeoapifyKey('  example-key  '), 'example-key')
  assert.equal(normalizeGeoapifyKey('https://api.geoapify.com/v1/geocode/search?text=example&apiKey=example-key&lang=vi'), 'example-key')
  assert.equal(normalizeGeoapifyKey('apiKey=example-key&lang=vi'), 'example-key')
  assert.equal(normalizeGeoapifyKey('https://example.com/?apiKey=example-key'), '')
  assert.equal(normalizeGeoapifyKey('http://api.geoapify.com/?apiKey=example-key'), '')
  assert.equal(normalizeGeoapifyKey('https://api.geoapify.com/?text=example'), '')
})

test('PUB-08/UI-41: map URLs and nearby results use API coordinates, excluding a building without coordinates', () => {
  assert.equal(mapEmbed(building, 'en'), 'https://www.google.com/maps?q=21.01,105.82&hl=en&z=16&output=embed')
  assert.equal(mapDirections(building), 'https://www.google.com/maps/dir/?api=1&destination=21.01,105.82')
  assert.equal(mapEmbed(unlocated, 'vi'), null)
  assert.deepEqual(rankedBuildings({ latitude: 21, longitude: 105.8 }, [unlocated, building]).map(item => item.code), ['NEW01'])
})

test('PUB-08/UI-41/D-66: a new ward without a district appears on the area map and directions use the saved pin', async () => {
  const current = { ...building, ward: 'Phường Thanh Xuân', district: '', latitude: 21.001, longitude: 105.802 }
  const legacy = { ...unlocated, ward: 'Dịch Vọng', district: 'Cầu Giấy' }
  const details = item => ({ ...item, waterMode: 'PER_M3', amenities: [], description: null, rooms: [], rates: {}, upcomingRates: [] })
  const app = await mountContractPage(PublicAreasPage, { path: '/khu-vuc', role: 'GUEST', rules: [
    { prefix: '/public/buildings/42', handler: () => ok(details(current)) },
    { prefix: '/public/buildings/43', handler: () => ok(details(legacy)) },
    { prefix: '/public/buildings', handler: () => ok([current, legacy]) },
  ] })
  try {
    await until(() => buttonByText(app.container, 'Phường Thanh Xuân'), 'current ward chip')
    assert.ok(buttonByText(app.container, 'Dịch Vọng'), 'the old ward remains selectable')
    assert.equal(find(app.container, node => node.tagName === 'BUTTON' && node.textContent.trim() === 'Tất cả').length, 1)
    const frame = find(app.container, node => node.tagName === 'IFRAME')[0]
    assert.equal(new URL(frame.getAttribute('src')).searchParams.get('q'), '21.001,105.802')
    dispatch(app.container, buttonByText(app.container, 'Phường Thanh Xuân'), 'click')
    await until(() => !app.container.textContent.includes('Chưa có vị trí'), 'filter by current ward')
    const open = find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('class')?.includes('area-card-open'))[0]
    dispatch(app.container, open, 'click')
    await until(() => find(app.container, node => node.tagName === 'A' && node.getAttribute('href')?.includes('maps/dir/')).length, 'directions link')
    const directions = find(app.container, node => node.tagName === 'A' && node.getAttribute('href')?.includes('maps/dir/'))[0]
    assert.equal(new URL(directions.getAttribute('href')).searchParams.get('destination'), '21.001,105.802')
  } finally { await app.stop() }
})

test('BLD-12/A-67: Geoapify search uses Vietnam parameters and handles no result', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.__GEOAPIFY_API_KEY__ = 'fake-test-key'
  globalThis.fetch = async url => { calls.push(String(url)); return { ok: true, json: async () => ({ results: [] }) } }
  try {
    assert.equal(await findBuildingPoint('Phố Mới, Hà Nội'), null)
    assert.equal(calls.length, 1)
    const url = new URL(calls[0])
    assert.equal(url.hostname, 'api.geoapify.com')
    assert.equal(url.searchParams.get('filter'), 'countrycode:vn')
    assert.equal(url.searchParams.get('text'), 'Phố Mới, Hà Nội')
    assert.equal(url.searchParams.get('format'), 'json')
    assert.equal(url.searchParams.get('lang'), 'vi')
    assert.equal(url.searchParams.get('limit'), '1')
  } finally { globalThis.fetch = originalFetch; delete globalThis.__GEOAPIFY_API_KEY__ }
})

test('BLD-12/A-67: Geoapify coordinates are read from the first Vietnamese result', async () => {
  const originalFetch = globalThis.fetch; const calls = []
  globalThis.__GEOAPIFY_API_KEY__ = 'fake-test-key'
  globalThis.fetch = async url => {
    calls.push(String(url))
    return { ok: true, json: async () => ({ results: [{ country_code: 'vn', lon: 105.82, lat: 21.01 }] }) }
  }
  try {
    assert.deepEqual(await findBuildingPoint('Phố Mới, Hà Nội'), { latitude: 21.01, longitude: 105.82 })
    assert.equal(calls.length, 1)
  } finally { globalThis.fetch = originalFetch; delete globalThis.__GEOAPIFY_API_KEY__ }
})

test('BLD-12/D-68: Geoapify supplies a formatted street and an explicitly identified ward', async () => {
  const originalFetch = globalThis.fetch
  globalThis.__GEOAPIFY_API_KEY__ = 'fake-test-key'
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ results: [{
      country_code: 'vn', lon: 105.82, lat: 21.01, housenumber: '185', street: 'Phố Trích Sài', suburb: 'Tây Hồ',
    }] }) })
    assert.deepEqual(await findBuildingPoint('185 trích sài tây hồ hà nội'), {
      latitude: 21.01, longitude: 105.82, normalizedAddress: '185 Phố Trích Sài',
    })
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ results: [{
      country_code: 'vn', lon: 105.82, lat: 21.01, street: 'Phố Trích Sài', suburb: 'Phường Tây Hồ',
    }] }) })
    assert.deepEqual(await findBuildingPoint('185 trích sài tây hồ hà nội'), {
      latitude: 21.01, longitude: 105.82, mapWard: 'Phường Tây Hồ',
    })
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ results: [{
      country_code: 'vn', lon: 105.82, lat: 21.01, district: 'Cầu Giấy',
    }] }) })
    assert.deepEqual(await findBuildingPoint('Cầu Giấy, Hà Nội'), { latitude: 21.01, longitude: 105.82 },
      'an old district name that matches a new ward must not be treated as a ward')
  } finally { globalThis.fetch = originalFetch; delete globalThis.__GEOAPIFY_API_KEY__ }
})

test('BLD-12/A-67: geocoding cannot select a point outside Vietnam or invalid coordinates', async () => {
  const originalFetch = globalThis.fetch
  globalThis.__GEOAPIFY_API_KEY__ = 'fake-test-key'
  try {
    for (const result of [
      { country_code: 'us', lon: -73.9, lat: 40.7 },
      { country_code: 'vn', lon: 105.8, lat: 91 },
      { country_code: 'vn', lon: null, lat: 21 },
    ]) {
      globalThis.fetch = async () => ({ ok: true, json: async () => ({ results: [result] }) })
      assert.equal(await findBuildingPoint('Phố Mới, Hà Nội'), null)
    }
  } finally { globalThis.fetch = originalFetch; delete globalThis.__GEOAPIFY_API_KEY__ }
})

test('BLD-12: a missing key or failed geocoding request is reported without using another provider', async () => {
  const originalFetch = globalThis.fetch; let calls = 0
  globalThis.fetch = async () => { calls++; return { ok: false } }
  try {
    delete globalThis.__GEOAPIFY_API_KEY__
    await assert.rejects(findBuildingPoint('Hà Nội'), /not configured/)
    assert.equal(calls, 0)
    globalThis.__GEOAPIFY_API_KEY__ = 'fake-test-key'
    await assert.rejects(findBuildingPoint('Hà Nội'), /unavailable/)
    assert.equal(calls, 1)
  } finally { globalThis.fetch = originalFetch; delete globalThis.__GEOAPIFY_API_KEY__ }
})

test('PUB-08/UI-21: a new active building without a model shows its exterior and available rooms', async () => {
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([building, unlocated])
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

test('PUB-08/UI-21: a building without 3D shows real details and sortable room buttons with accurate statuses', async () => {
  const rented = { ...room, id: 100, code: '202', price: 4000000, status: 'Đang thuê' }
  const reserved = { ...room, id: 101, code: '203', status: 'Đã cọc' }
  const detail = { ...building, floorCount: 4, waterMode: 'PER_M3', amenities: ['PARKING'], description: 'Yên tĩnh',
    rooms: [room], unavailableRooms: [rented, reserved], rates: {}, upcomingRates: [] }
  const roomDetail = { ...room, images: [], furniture: [], description: null, deposit: 3000000,
    building: detail, rates: {}, upcomingRates: [], contact: null }
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/rooms/99', handler: () => ok(roomDetail) },
    { prefix: '/public/rooms/100', handler: () => ok({ ...roomDetail, id: 100, code: '202', status: 'Đang thuê' }) },
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([building]) : ok(detail) },
  ] })
  try {
    await until(() => find(app.container, node => node.tagName === 'SELECT')[0]?.options?.some(option => option.value === 'NEW01'), 'building')
    selectOption(app.container, find(app.container, node => node.tagName === 'SELECT')[0], 'NEW01')
    await until(() => find(app.container, node => node.getAttribute('class') === 'home-model-unmodeled-rooms').length, 'room grid')
    const notice = find(app.container, node => node.getAttribute('class') === 'home-model-fallback-notice')[0]
    const photo = find(app.container, node => node.getAttribute('class') === 'home-model-fallback-photo')[0]
    assert.ok(notice.textContent.includes('Tòa này hiện chưa có mô hình 3D'))
    assert.ok(photo.textContent.includes('Ảnh thực tế'))
    assert.ok(app.container.textContent.includes('Yên tĩnh'))
    assert.ok(app.container.textContent.includes('Quy mô tòa nhà'))
    assert.ok(app.container.textContent.includes('4 tầng'))
    assert.ok(!app.container.textContent.includes('tầng hầm'), 'the floor count does not imply a basement')
    assert.ok(app.container.textContent.includes('3.000.000'))
    assert.ok(app.container.textContent.includes('Chỗ để xe'))
    assert.ok(find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/toa/42').length,
      'the building page includes viewable inventory, not only vacancies')
    const grid = find(app.container, node => node.getAttribute('class') === 'home-model-unmodeled-rooms')[0]
    const buttons = find(grid, node => node.tagName === 'BUTTON')
    assert.deepEqual(buttons.map(button => button.textContent), ['Phòng 201', 'Phòng 202'])
    assert.deepEqual(buttons.map(button => button.getAttribute('data-state')), ['available', 'rented'])
    assert.match(buttons[0].getAttribute('aria-label'), /Phòng trống/)
    assert.match(buttons[1].getAttribute('aria-label'), /Phòng đã có người thuê/)
    assert.ok(app.container.textContent.includes('Phòng 203 · Đã cọc'), 'reserved rooms are not painted as rented')
    dispatch(app.container, buttons[0], 'click')
    await until(() => app.calls.some(call => call.url.includes('/public/rooms/99?includeInventory=true')), 'vacant preview requested')
    await until(() => find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/phong/99#dat-lich-xem').length, 'vacant viewing link')
    dispatch(app.container, find(app.container, node => node.getAttribute('aria-label') === 'Đóng')[0], 'click')
    dispatch(app.container, buttons[1], 'click')
    await until(() => app.calls.some(call => call.url.includes('/public/rooms/100?includeInventory=true')), 'rented preview requested')
    await until(() => app.container.textContent.includes('Đã thuê'), 'rented status')
    assert.equal(find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/phong/100#dat-lich-xem').length, 0)
  } finally { await app.stop() }
})

test('PUB-08/UI-21: a building without a photo uses an explicitly illustrative image and an empty state', async () => {
  const noPhoto = { ...building, photoUrl: null }
  const detail = { ...noPhoto, waterMode: 'PER_M3', amenities: [], description: null, rooms: [], unavailableRooms: [], rates: {}, upcomingRates: [] }
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([noPhoto]) : ok(detail) },
  ] })
  try {
    await until(() => find(app.container, node => node.tagName === 'SELECT')[0]?.options?.some(option => option.value === 'NEW01'), 'building')
    selectOption(app.container, find(app.container, node => node.tagName === 'SELECT')[0], 'NEW01')
    await until(() => app.container.textContent.includes('Chưa có phòng nào để xem.'), 'empty inventory')
    const photo = find(app.container, node => node.getAttribute('class') === 'home-model-fallback-photo')[0]
    assert.ok(photo.textContent.includes('Ảnh minh họa'))
    assert.ok(!app.container.textContent.includes('Quy mô tòa nhà'), 'missing floor count is not guessed from rooms')
    assert.ok(find(photo, node => node.tagName === 'IMG' && node.getAttribute('src') === '/images/rooms-hanoi-exterior.webp').length)
  } finally { await app.stop() }
})

test('PUB-08/UI-21: a broken exterior photo uses the illustrative fallback', async () => {
  const detail = { ...building, waterMode: 'PER_M3', amenities: [], description: null, rooms: [], unavailableRooms: [], rates: {}, upcomingRates: [] }
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([building]) : ok(detail) },
  ] })
  try {
    await until(() => find(app.container, node => node.tagName === 'SELECT')[0]?.options?.some(option => option.value === 'NEW01'), 'building')
    selectOption(app.container, find(app.container, node => node.tagName === 'SELECT')[0], 'NEW01')
    await until(() => find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === building.photoUrl).length, 'exterior photo')
    const img = find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === building.photoUrl)[0]
    const handlers = img.listeners.filter(listener => listener.type === 'error')
    assert.ok(handlers.length, 'image errors are handled')
    handlers.forEach(handler => handler.listener({ type: 'error', target: img, currentTarget: img, bubbles: false, timeStamp: Date.now() }))
    await until(() => find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === '/images/rooms-hanoi-exterior.webp').length, 'fallback photo')
    assert.ok(app.container.textContent.includes('Ảnh minh họa'))
  } finally { await app.stop() }
})

test('PUB-08/UI-21: a stale directory entry with missing details reports an error rather than zero rooms', async () => {
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([building]) : fail(404, 'NOT_FOUND', 'Không tìm thấy') },
  ] })
  try {
    await until(() => find(app.container, node => node.tagName === 'SELECT')[0]?.options?.some(option => option.value === 'NEW01'), 'building')
    selectOption(app.container, find(app.container, node => node.tagName === 'SELECT')[0], 'NEW01')
    await until(() => app.container.textContent.includes('Chưa tải được thông tin tòa.'), 'missing details')
    assert.ok(!app.container.textContent.includes('0 phòng trống'))
    assert.ok(!app.container.textContent.includes('Chưa có phòng nào để xem.'))
  } finally { await app.stop() }
})

test('PUB-08/D-70/LOC-01: no-model information is translated and floor counts use English plurals', async () => {
  const one = { ...building, photoUrl: null }
  const four = { ...unlocated, photoUrl: null }
  const details = item => ({ ...item, floorCount: item.id === 42 ? 1 : 4, waterMode: 'PER_M3', amenities: [], description: null,
    rooms: [], unavailableRooms: [], rates: {}, upcomingRates: [] })
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', language: 'en', rules: [
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([one, four])
      : ok(details(call.url.includes(`/public/buildings/${four.id}`) ? four : one)) },
  ] })
  try {
    const selector = () => find(app.container, node => node.tagName === 'SELECT')[0]
    await until(() => selector()?.options?.some(option => option.value === 'NEW01'), 'building list')
    selectOption(app.container, selector(), 'NEW01')
    await until(() => app.container.textContent.includes('This building has no 3D model yet'), 'English no-model notice')
    await until(() => app.container.textContent.includes('1 floor'), 'singular floor count')
    assert.ok(app.container.textContent.includes('Illustrative photo'))
    assert.ok(!app.container.textContent.includes('1 floors'))
    selectOption(app.container, selector(), 'NEW02')
    await until(() => app.container.textContent.includes('4 floors'), 'plural floor count')
  } finally { await app.stop() }
})

test('PUB-08/UI-25/KIT-12: the no-model building link opens the public inventory and labels an absent photo', async () => {
  const noPhoto = { ...building, photoUrl: null }
  const detail = { ...noPhoto, floorCount: 4, waterMode: 'PER_M3', amenities: [], description: null, rooms: [], unavailableRooms: [],
    rates: { electric: null, water: null, services: [] }, upcomingRates: [], contact: null }
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST',
    routes: [{ path: '/toa/:id', element: React.createElement(PublicBuildingPage) }], rules: [
      { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([noPhoto]) : ok(detail) },
    ] })
  try {
    const selector = () => find(app.container, node => node.tagName === 'SELECT')[0]
    await until(() => selector()?.options?.some(option => option.value === 'NEW01'), 'building option')
    selectOption(app.container, selector(), 'NEW01')
    await until(() => find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/toa/42').length, 'building link')
    dispatch(app.container, find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/toa/42')[0], 'click')
    await until(() => app.router.state.location.pathname === '/toa/42', 'building route')
    await until(() => find(app.container, node => node.getAttribute('class')?.includes('public-building-exterior')).length, 'public building page')
    const image = find(app.container, node => node.getAttribute('class')?.includes('public-building-exterior'))[0]
    assert.equal(image.getAttribute('src'), '/images/rooms-hanoi-exterior.webp')
    assert.match(image.getAttribute('alt'), /Ảnh minh họa/)
    assert.ok(find(app.container, node => node.getAttribute('class')?.includes('rooms-illustration-label') && node.textContent === 'Ảnh minh họa').length)
  } finally { await app.stop() }
})

test('PUB-08/UI-25/KIT-12: the building detail replaces a broken exterior photo and labels the replacement', async () => {
  const detail = { ...building, floorCount: 4, waterMode: 'PER_M3', amenities: [], description: null, rooms: [], unavailableRooms: [],
    rates: { electric: null, water: null, services: [] }, upcomingRates: [], contact: null }
  const app = await mountContractPage(PublicBuildingPage, { path: '/toa/42', routePath: '/toa/:id', role: 'GUEST', rules: [
    { prefix: '/public/buildings/42', handler: () => ok(detail) },
  ] })
  try {
    await until(() => find(app.container, node => node.getAttribute('class') === 'public-building-exterior').length, 'exterior')
    const img = find(app.container, node => node.getAttribute('class') === 'public-building-exterior')[0]
    assert.equal(img.getAttribute('src'), building.photoUrl)
    assert.equal(find(app.container, node => node.getAttribute('class')?.includes('rooms-illustration-label')).length, 0)
    img.listeners.filter(listener => listener.type === 'error').forEach(handler => handler.listener({ type: 'error', target: img, currentTarget: img, bubbles: false, timeStamp: Date.now() }))
    await until(() => img.getAttribute('src') === '/images/rooms-hanoi-exterior.webp', 'replacement photo')
    assert.match(img.getAttribute('alt'), /Ảnh minh họa/)
    assert.ok(find(app.container, node => node.getAttribute('class')?.includes('rooms-illustration-label')).length)
  } finally { await app.stop() }
})

test('PUB-05/ROOM-05: explorer hides cached price and availability while refresh is pending or fails, then restores fresh data', async () => {
  for (const selected of [building, { ...building, id: 55, code: 'DD01' }]) {
    let mode = 'success', release
    const detail = { ...selected, floorCount: 4, waterMode: 'PER_M3', amenities: [], description: null,
      rooms: [{ ...room, buildingId: selected.id, buildingCode: selected.code }], unavailableRooms: [], rates: {}, upcomingRates: [] }
    const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
      { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([selected])
        : mode === 'pending' ? new Promise(resolve => { release = resolve }) : ok(detail) },
    ] })
    try {
      const selector = () => find(app.container, node => node.tagName === 'SELECT')[0]
      await until(() => selector()?.options?.some(option => option.value === selected.code), 'building option')
      selectOption(app.container, selector(), selected.code)
      await until(() => app.container.textContent.includes('3.000.000'), 'current price')
      assert.ok(app.calls.some(call => call.url === '/api/v1/public/buildings/live-directory'))
      assert.ok(app.client.getQueryCache().find({ queryKey: ['public', 'buildings', 'fresh-inventory'], exact: true }))
      assert.equal(app.client.getQueryCache().find({ queryKey: ['public', 'buildings'], exact: false }).options.refetchInterval, 60_000)
      assert.equal(app.client.getQueryCache().find({ queryKey: ['public', 'model-buildings'], exact: false }).options.refetchInterval, 60_000)
      mode = 'pending'
      void app.client.refetchQueries({ queryKey: ['public', 'model-buildings'] })
      await until(() => release && !app.container.textContent.includes('3.000.000'), 'price hidden during refresh')
      assert.equal(find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('data-state') === 'available').length, 0)
      assert.equal(find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/phong').length, 0,
        'a selected building must not link to all buildings while refreshing')
      release(fail(503, 'INTERNAL_ERROR', 'Không thể tải'))
      await until(() => app.container.textContent.includes('Chưa tải được danh sách phòng trống.'), 'refresh error')
      assert.ok(!app.container.textContent.includes('3.000.000'))
      mode = 'success'
      dispatch(app.container, buttonByText(app.container, 'Thử lại'), 'click')
      await until(() => app.container.textContent.includes('3.000.000'), 'fresh price restored')
    } finally { release?.(fail(503, 'INTERNAL_ERROR', 'Không thể tải')); await app.stop() }
  }
})

test('PUB-05/D-63: an open room preview refreshes without displaying old availability', async () => {
  let mode = 'available', release
  const detail = { ...building, waterMode: 'PER_M3', amenities: [], description: null, rooms: [room], unavailableRooms: [], rates: {}, upcomingRates: [] }
  const roomDetail = { ...room, images: [], furniture: [], description: null, deposit: 3000000,
    building: detail, rates: {}, upcomingRates: [], contact: null }
  const app = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules: [
    { prefix: '/public/rooms/99', handler: () => mode === 'pending' ? new Promise(resolve => { release = resolve }) : ok(roomDetail) },
    { prefix: '/public/buildings', handler: call => isBuildingDirectory(call.url) ? ok([building]) : ok(detail) },
  ] })
  try {
    const selector = () => find(app.container, node => node.tagName === 'SELECT')[0]
    await until(() => selector()?.options?.some(option => option.value === 'NEW01'), 'building')
    selectOption(app.container, selector(), 'NEW01')
    await until(() => buttonByText(app.container, 'Phòng 201'), 'room')
    dispatch(app.container, buttonByText(app.container, 'Phòng 201'), 'click')
    const dialog = () => find(app.container, node => node.tagName === 'DIALOG')[0]
    await until(() => dialog() && find(dialog(), node => node.tagName === 'A' && node.getAttribute('href') === '/phong/99#dat-lich-xem').length, 'booking link')
    assert.equal(app.client.getQueryCache().find({ queryKey: ['public', 'room', 99], exact: false }).options.refetchInterval, 60_000)
    mode = 'pending'
    void app.client.refetchQueries({ queryKey: ['public', 'room', 99] })
    await until(() => release && !find(dialog(), node => node.tagName === 'A' && node.getAttribute('href') === '/phong/99#dat-lich-xem').length, 'old booking hidden')
    assert.ok(!dialog().textContent.includes('3.000.000'))
    release(ok({ ...roomDetail, status: 'Đang thuê' }))
    await until(() => dialog().textContent.includes('Đã thuê'), 'new rented status')
    assert.equal(find(dialog(), node => node.tagName === 'A' && node.getAttribute('href') === '/phong/99#dat-lich-xem').length, 0)
    release = undefined
    void app.client.refetchQueries({ queryKey: ['public', 'room', 99] })
    await until(() => release, 'revalidation pending')
    release(fail(404, 'NOT_FOUND', 'Không tìm thấy'))
    await until(() => dialog().textContent.includes('chưa có thông tin cho thuê công khai'), 'room no longer viewable')
    assert.equal(find(dialog(), node => node.tagName === 'A' && node.getAttribute('href')?.includes('/phong/99')).length, 0)
  } finally { release?.(fail(404, 'NOT_FOUND', 'Không tìm thấy')); await app.stop() }
})

test('PUB-05/UI-25: public building inventory is hidden while a refresh is pending', async () => {
  let pending = false, release
  const detail = { ...building, floorCount: 4, waterMode: 'PER_M3', amenities: [], description: null, rooms: [room], unavailableRooms: [],
    rates: { electric: null, water: null, services: [] }, upcomingRates: [], contact: null }
  const app = await mountContractPage(PublicBuildingPage, { path: '/toa/42', routePath: '/toa/:id', role: 'GUEST', rules: [
    { prefix: '/public/buildings/42', handler: () => pending ? new Promise(resolve => { release = resolve }) : ok(detail) },
  ] })
  try {
    await until(() => app.container.textContent.includes('Phòng 201'), 'building inventory')
    pending = true
    void app.client.refetchQueries({ queryKey: ['public', 'building', 42] })
    await until(() => release && !app.container.textContent.includes('Phòng 201'), 'old inventory hidden')
    assert.ok(!app.container.textContent.includes('3.000.000'))
    release(fail(404, 'NOT_FOUND', 'Không tìm thấy'))
    await until(() => app.container.textContent.includes('Không tìm thấy trang'), 'unavailable building')
  } finally { release?.(fail(404, 'NOT_FOUND', 'Không tìm thấy')); await app.stop() }
})
