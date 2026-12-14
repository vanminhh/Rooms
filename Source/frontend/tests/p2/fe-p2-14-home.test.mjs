// CP-2 (FE-P2-14): src/pages/public/PublicHomePage.tsx (+ PlaceholderPage.tsx wrapper, A-2).
// Spec/PLAN: PUB-01 (/public/rooms), BLD-05 + ROOM-05 (/public/locations), UI-01/03/08; D-2, D-4.
// (PublicLayout's "Tìm phòng" menu, D-5, is already covered by tests/auth-login-flow.test.mjs; not repeated here.)
//
// Outside edges faked: `fetch` (fakeFetch, outside edge) and the fake DOM (public-dom.mjs; Node has no real
// DOM, no jsdom installed). public-dom.mjs's FakeFormData shim is also an outside-edge fake: Node's own
// FormData only supports the no-argument constructor, not the HTML-spec `new FormData(form)` overload that
// RoomSearch (kit, out of scope here) uses on submit — without the shim, dispatching 'submit' on it throws
// asynchronously and kills the process. Everything else — PublicHomePage, ListState, HomeVacantRooms, the kit
// (RoomSearch, SectionHeading, Spinner, FormError, RoomsButton), @tanstack/react-query and react-router — runs
// unmodified via `loadModule`/`draftFirst` (draft-root.mjs's draft-first/main-fallback resolution).
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import { PUBLIC_BUILDINGS_FIXTURE as publicBuildingLocations } from './building-fixtures.mjs'
import {
  draftFirst, loadModule, mount, find, dispatch, until, byName, fakeWindow,
  fakeFetch, ok, fail,
} from './public-dom.mjs'

// loadModule (draft-root.mjs) resolves bare imports ('react', '@tanstack/react-query', 'react-router', ...)
// with `createRequire`, i.e. the CJS build. Providers created from the ESM build (`import(...)`) would be a
// second, separate module instance with its own React context, so useQuery's "No QueryClient set" fires even
// though a QueryClientProvider is mounted. Use the same CJS require here, matching
// tests/auth-login-flow.test.mjs's loader convention.
const nodeRequire = createRequire(import.meta.url)

// @tanstack/react-query's QueryClient keeps a gc timer alive (default gcTime 5 min) per client; one is created
// per mountHome() call below. End the process once the tests are done, same as tests/auth-login-flow.test.mjs.
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

const room = (overrides = {}) => ({
  id: 1, code: 'B203', floor: 2, areaM2: 18.5, price: 2_300_000, maxOccupants: 2,
  buildingId: 1, buildingCode: 'B', buildingName: 'Tòa B', district: 'Cầu Giấy', ward: 'Dịch Vọng',
  imageUrl: null, roomType: null, hasBalcony: null, hasWindow: null, petsAllowed: null, buildingAmenities: [], ...overrides,
})
const location = (overrides = {}) => ({ district: 'Cầu Giấy', roomCount: 5, wards: [], ...overrides })
const vacancySection = container => find(container, n => n.getAttribute('id') === 'phong-trong')[0]
const roomCards = container => find(vacancySection(container), n => n.tagName === 'ARTICLE' &&
  n.parentNode.getAttribute('aria-hidden') !== 'true')
const searchForm = container => find(container, n => n.tagName === 'FORM' && n.attributes.class === 'home-room-search')[0]
const sectionByLabel = (container, label) => find(container, n => n.tagName === 'SECTION' && n.getAttribute('aria-label') === label)[0]
const alertsOf = container => find(container, n => n.attributes.role === 'alert')
const buttonByText = (container, label) => find(container, n => n.tagName === 'BUTTON' && n.textContent.trim() === label)[0]

// Mounts the real PublicHomePage at "/" behind its own QueryClient (retry disabled so a 500 settles into the
// error state immediately instead of after react-query's default 3 retries — this is react-query's own cross-
// cutting retry policy, not the unit under test) and a tiny two-route memory router so Link/useNavigate to
// /phong are real and observable.
async function mountHome(rules) {
  const defaults = [
    { prefix: '/public/student-promo', method: 'GET', handler: () => ok({ enabled: false }) },
    { prefix: '/public/buildings/featured', method: 'GET', handler: () => ok(featuredBuildings) },
    { prefix: '/public/contact', method: 'GET', handler: () => ok(null) },
    { prefix: '/public/filters', method: 'GET', handler: () => ok({ amenities: [], roomTypes: [] }) },
    { prefix: '/public/rooms?', method: 'GET', handler: () => ok([], { page: 1, limit: 1, total: 0 }) },
  ]
  const calls = fakeFetch([...rules, ...defaults.filter(item => !rules.some(rule => rule.prefix === item.prefix))])
  const React = nodeRequire('react')
  const { QueryClient, QueryClientProvider } = nodeRequire('@tanstack/react-query')
  const { createMemoryRouter, RouterProvider } = nodeRequire('react-router')
  const { PublicHomePage } = loadModule(draftFirst('src/pages/public/PublicHomePage.tsx'))
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([
    { path: '/', element: React.createElement(PublicHomePage) },
    { path: '/phong', element: React.createElement('p', null, 'PHONG MARKER') },
  ], { initialEntries: ['/'] })
  const app = await mount(React.createElement(QueryClientProvider, { client: queryClient },
    React.createElement(RouterProvider, { router })))
  return { ...app, calls, queryClient, path: () => router.state.location.pathname + router.state.location.search }
}

async function searchAndSubmit(app, { district = '', maxPrice = '', roomType = '', area = '' } = {}) {
  await until(() => searchForm(app.container), 'search form')
  const form = searchForm(app.container)
  find(form, n => n.tagName === 'SELECT' && n.name === 'district')[0].value = district
  find(form, n => n.tagName === 'SELECT' && n.name === 'maxPrice')[0].value = maxPrice
  find(form, n => n.tagName === 'SELECT' && n.name === 'area')[0].value = area
  find(form, n => n.tagName === 'SELECT' && n.name === 'roomType')[0].value = roomType
  dispatch(app.container, form, 'submit')
}

const emptyRules = [
  { prefix: '/public/locations', method: 'GET', handler: () => ok([]) },
]

test('PUB-ADS-01 / UI-40: both fixed offers lead to the viewing form and close independently', async () => {
  const app = await mountHome([...emptyRules, { prefix: '/public/student-promo', handler: () => ok({ enabled: true }) }])
  const offers = () => find(app.container, n => n.attributes.class === 'home-student-promo')
  try {
    await until(() => offers().length === 2, 'student offers')
    assert.deepEqual(offers().map(n => n.getAttribute('data-side')), ['left', 'right'])
    for (const offer of offers()) {
      assert.match(offer.textContent, /500\.000 đ/)
      assert.match(offer.textContent, /6 tháng/)
      const book = find(offer, n => n.tagName === 'A')[0]
      assert.equal(book.getAttribute('href'), '#dat-lich')
      assert.equal(book.textContent, 'Đặt lịch ngay')
      assert.match(book.getAttribute('class') ?? '', /\bhome-promo-book\b/, 'PUB-ADS-01: keep the CTA out of the generic a:not([class]):hover color rule')
      assert.equal(find(offer, n => n.tagName === 'IMG')[0].getAttribute('src'), '/images/student-promo.png')
    }
    dispatch(app.container, buttonByText(offers()[0], '×'), 'click')
    await until(() => offers().length === 1, 'left offer dismissed')
    assert.equal(offers()[0].getAttribute('data-side'), 'right')
  } finally { await app.stop() }
})

test('PUB-ADS-01: disabled or unavailable promotion leaves the room search usable', async () => {
  for (const result of [ok({ enabled: false }), fail(500, 'INTERNAL', 'Unavailable')]) {
    const app = await mountHome([...emptyRules, { prefix: '/public/student-promo', handler: () => result }])
    try {
      const expected = result.status === 200 ? 'success' : 'error'
      await until(() => app.queryClient.getQueryState(['public', 'student-promo'])?.status === expected, 'promotion settled')
      await until(() => searchForm(app.container), 'room search')
      await new Promise(resolve => setTimeout(resolve, 30))
      assert.equal(find(app.container, n => n.attributes.class === 'home-student-promo').length, 0)
    } finally { await app.stop() }
  }
})

const featuredBuildings = [
  { id: 1, code: 'CG01', name: 'Tòa Cầu Giấy', district: 'Cầu Giấy', vacancyCount: 5, lowestPrice: 3000000 },
  { id: 5, code: 'TX01', name: 'Tòa Thanh Xuân', district: 'Thanh Xuân', vacancyCount: 3, lowestPrice: 5000000 },
  { id: 3, code: 'HM01', name: 'Tòa Hoàng Mai', district: 'Hoàng Mai', vacancyCount: 0, lowestPrice: null },
].map(b => ({ ...b, address: '1 Xuân Thủy', ward: b.district, description: null }))

test('UI-20/PUB-01: the portrait card shows the hero photo without an overlay caption', async () => {
  const app = await mountHome([])
  try {
    const portrait = find(app.container, n => n.tagName === 'FIGURE' && n.attributes.class === 'public-hero-visual')[0]
    assert.ok(portrait)
    assert.equal(find(portrait, n => n.tagName === 'IMG')[0].getAttribute('src'), '/images/hero-building.webp')
    const label = find(portrait, n => n.tagName === 'FIGCAPTION')[0]
    assert.equal(label, undefined)
  } finally { await app.stop() }
})

// Public room responses for the preview and the separate directory / hero queries.
function publicRoomList(rooms) {
  return { prefix: '/public/rooms?', method: 'GET', handler: call => {
    const params = new URL(call.url, 'http://localhost').searchParams
    const limit = Number(params.get('limit'))
    const matches = rooms.filter(room =>
      (!params.has('district') || room.district === params.get('district')) &&
      (!params.has('ward') || room.ward === params.get('ward')) &&
      (!params.has('buildingId') || String(room.buildingId) === params.get('buildingId')))
    return ok(matches.slice(0, limit), { page: 1, limit, total: matches.length })
  } }
}

test('PUB-01/UI-21/D-66: page through vacancies, save and filter by ward', async () => {
  const rooms = Array.from({ length: 8 }, (_, i) => room({
    id: i + 1, code: `B${200 + i}`, price: 2_000_000 + i * 100_000,
    district: i < 2 ? 'Cầu Giấy' : 'Đống Đa', ward: i < 2 ? 'Dịch Vọng' : 'Ô Chợ Dừa', buildingId: i < 2 ? 1 : 2,
  }))
  const locations = [location({ district: 'Cầu Giấy', roomCount: 2, wards: [{ ward: 'Dịch Vọng', roomCount: 2 }] }),
    location({ district: 'Đống Đa', roomCount: 6, wards: [{ ward: 'Ô Chợ Dừa', roomCount: 6 }] })]
  const app = await mountHome([
    publicRoomList(rooms),
    { prefix: '/public/locations', method: 'GET', handler: () => ok(locations) },
  ])
  try {
    const section = vacancySection(app.container)
    await until(() => roomCards(app.container).length === 3, 'three available room cards')
    const cards = roomCards(app.container)
    cards.forEach((card, i) => {
      assert.ok(card.textContent.includes(rooms[i].code))
      assert.equal(find(card, n => n.tagName === 'A')[0].getAttribute('href'), `/phong/${rooms[i].id}`)
    })
    assert.match(cards[0].textContent, /2\.000\.000 đ/)
    assert.ok(find(section, n => n.tagName === 'A' && n.getAttribute('href') === '/phong').length)
    const bookmark = find(cards[0], n => n.tagName === 'BUTTON')[0]
    dispatch(app.container, bookmark, 'click')
    await until(() => bookmark.getAttribute('aria-pressed') === 'true', 'room saved')
    dispatch(app.container, bookmark, 'click')
    await until(() => bookmark.getAttribute('aria-pressed') === 'false', 'room removed from saved rooms')
    const turn = label => dispatch(app.container, find(section, n => n.getAttribute('aria-label') === label)[0], 'click')
    const firstHref = () => find(roomCards(app.container)[0], n => n.tagName === 'A')[0].getAttribute('href')
    turn('Nhóm phòng trước')
    await until(() => firstHref() === '/phong/6', 'previous wraps to the final three rooms')
    turn('Nhóm phòng tiếp theo')
    await until(() => firstHref() === '/phong/1', 'next wraps to the first three rooms')
    turn('Nhóm phòng tiếp theo')
    await until(() => firstHref() === '/phong/4', 'next group')
    const district = find(section, n => n.tagName === 'BUTTON' && n.textContent.includes('Ô Chợ Dừa'))[0]
    assert.match(district.textContent, /6/)
    dispatch(app.container, district, 'click')
    const districtUrl = '/phong?' + new URLSearchParams({ ward: 'Ô Chợ Dừa' })
    await until(() => find(section, n => n.tagName === 'A' && n.getAttribute('href') === districtUrl).length > 0, 'all six rooms link')
    assert.deepEqual(roomCards(app.container).map(card => find(card, n => n.tagName === 'A')[0].getAttribute('href')), ['/phong/3', '/phong/4', '/phong/5'])
    turn('Nhóm phòng tiếp theo')
    await until(() => firstHref() === '/phong/6', 'second district group')
    assert.ok(app.calls.some(call => new URL(call.url, 'http://localhost').searchParams.get('ward') === 'Ô Chợ Dừa'))
    assert.ok(!app.calls.some(call => call.url.includes('/public/featured-rooms')))
  } finally { await app.stop() }
})

test('UI-21: on a phone one visible card rotates through both rooms and the pause control stops rotation', async t => {
  t.mock.method(fakeWindow, 'matchMedia', query => ({
    matches: query.includes('max-width'), addEventListener() {}, removeEventListener() {},
  }))
  const originalObserver = globalThis.IntersectionObserver
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback }
    observe(element) {
      if (element.getAttribute('class') === 'home-vacancy-carousel') this.callback([{ isIntersecting: true }])
    }
    disconnect() {}
    unobserve() {}
  }
  t.after(() => { globalThis.IntersectionObserver = originalObserver })
  let tick
  const interval = t.mock.method(fakeWindow, 'setInterval', callback => { tick = callback; return 1 })
  t.mock.method(fakeWindow, 'clearInterval', () => { tick = undefined })
  const app = await mountHome([publicRoomList([room(), room({ id: 2, code: 'B204' })]), ...emptyRules])
  try {
    await until(() => tick && roomCards(app.container).length === 1, 'mobile auto rotation')
    assert.equal(interval.mock.calls.at(-1).arguments[1], 2646)
    const dots = find(vacancySection(app.container), n => n.getAttribute('class') === 'home-vacancy-dot')
    assert.equal(dots.length, 2)
    assert.equal(dots[0].getAttribute('aria-current'), 'page')
    tick()
    await until(() => roomCards(app.container)[0].textContent.includes('B204'), 'rotate to second room')
    await until(() => interval.mock.calls.at(-1).arguments[1] === 4646, '2000 ms transition plus 2646 ms hold')
    tick()
    await until(() => roomCards(app.container)[0].textContent.includes('B203'), 'wrap to first room')
    dispatch(app.container, buttonByText(vacancySection(app.container), 'Tạm dừng tự chuyển'), 'click')
    await until(() => !tick, 'rotation paused')
    dispatch(app.container, dots[1], 'click')
    await until(() => dots[1].getAttribute('aria-current') === 'page' &&
      roomCards(app.container)[0].textContent.includes('B204'), 'dot selects its room while paused')
    assert.ok(!tick)
  } finally { await app.stop() }
})

test('UI-21: the five building previews and the new model slots link to their own live inventory', async () => {
  const districts = { CG01: 'Cầu Giấy', DD01: 'Đống Đa', HM01: 'Hoàng Mai', HD01: 'Hà Đông', TX01: 'Thanh Xuân' }
  const inventory = Object.entries(districts).map(([code, district], i) => {
    const item = room({ id: 50 + i, buildingId: 10 + i, buildingCode: code, buildingName: 'Tòa ' + district,
      district, code: '101', floor: 1 })
    return { id: item.buildingId, code, district, name: item.buildingName, amenities: [], rooms: [item] }
  })
  const app = await mountHome([
    publicRoomList(inventory.flatMap(b => b.rooms).reverse()),
    { prefix: '/public/buildings/live-directory', handler: () => ok(inventory.map(b => ({ ...b, legacyOriginCode: b.code }))) },
    ...inventory.map(b => ({ prefix: '/public/buildings/' + b.id, handler: () => ok(b) })),
    { prefix: '/public/buildings', handler: () => ok(inventory.map(b => ({ ...b, legacyOriginCode: b.code }))) },
    ...emptyRules,
  ])
  try {
    const cards = () => roomCards(app.container).map(card => find(card, n => n.tagName === 'A')[0].getAttribute('href'))
    await until(() => cards().length === 3, 'first three buildings')
    assert.deepEqual(cards(), ['/phong/50', '/phong/51', '/phong/52'])
    dispatch(app.container, find(vacancySection(app.container), n => n.getAttribute('aria-label') === 'Nhóm phòng tiếp theo')[0], 'click')
    await until(() => cards().includes('/phong/54'), 'remaining buildings represented')
    assert.deepEqual(cards(), ['/phong/52', '/phong/53', '/phong/54'])
    const model = find(app.container, n => n.getAttribute('id') === 'mo-hinh-3d')[0]
    const picker = find(model, n => n.tagName === 'SELECT')[0]
    for (const b of inventory.slice(-2)) {
      picker.value = find(picker, n => n.tagName === 'OPTION' && n.textContent.includes(b.district))[0].value
      dispatch(app.container, picker, 'change')
      await until(() => find(model, n => n.getAttribute('href') === '/phong?buildingId=' + b.id).length, 'catalog link for ' + b.code)
      assert.equal(buttonByText(model, 'Phòng 101').getAttribute('data-state'), 'available')
      assert.doesNotMatch(model.textContent, /Phòng chưa có vị trí/)
    }
  } finally { await app.stop() }
})

test('UI-20/PUB-01: nearby action ranks all vacancies including rooms beyond the preview', async t => {
  const rooms = ['CG01', 'HM01', 'DD01', 'HD01', 'TX01', 'TX01'].map((buildingCode, i) =>
    room({ id: i + 1, buildingCode, code: 'N' + i }))
  document.getElementById = () => ({ scrollIntoView() {} })
  t.after(() => { delete document.getElementById })
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition(resolve) { resolve({ coords: { latitude: 20.9741, longitude: 105.7762 } }) },
  } })
  const app = await mountHome([publicRoomList(rooms), ...emptyRules])
  try {
    const button = find(app.container, n => n.tagName === 'BUTTON' && n.textContent.includes('Tìm phòng gần tôi'))[0]
    dispatch(app.container, button, 'click')
    await until(() => roomCards(app.container)[0]?.textContent.includes('Cách bạn khoảng'), 'nearest vacancies')
    assert.equal(roomCards(app.container).length, 3)
    assert.match(roomCards(app.container)[0].textContent, /N3/)
    assert.match(roomCards(app.container)[0].textContent, /Cách bạn khoảng/)
  } finally { delete navigator.geolocation; await app.stop() }
})

test('UI-20/D-66: hero summarizes vacancies by ward from /public/locations', async () => {
  const locations = [
    location({ district: 'Cầu Giấy', roomCount: 5, wards: [{ ward: 'Dịch Vọng', roomCount: 5 }] }),
    location({ district: 'Đống Đa', roomCount: 2, wards: [{ ward: 'Láng Hạ', roomCount: 1 }, { ward: 'Ô Chợ Dừa', roomCount: 1 }] }),
  ]
  const app = await mountHome([
    { prefix: '/public/locations', method: 'GET', handler: () => ok(locations) },
  ])
  await until(() => app.container.textContent.includes('7 phòng trống tại Dịch Vọng, Láng Hạ và Ô Chợ Dừa'), 'hero totals')
  for (const needle of [
    'Phường / xã', 'Giá thuê / tháng', 'Loại phòng', 'Diện tích', 'Lọc phòng trống',
  ]) assert.ok(app.container.textContent.includes(needle), `missing "${needle}"`)
  const form = searchForm(app.container)
  assert.deepEqual(find(form, n => n.tagName === 'SELECT').map(n => n.name), ['roomType', 'maxPrice', 'area', 'district'])
  await app.stop()
})

// ======================================================================================
// #2 loading
// ======================================================================================
test('UI-03: while both requests are in flight, both lists show role="status" "Đang tải danh sách phòng" and no room cards', async () => {
  const app = await mountHome([
    { prefix: '/public/buildings/featured', handler: () => new Promise(() => {}) },
    { prefix: '/public/rooms?', method: 'GET', handler: () => new Promise(() => {}) }, // never resolves, no timer
    { prefix: '/public/locations', method: 'GET', handler: () => new Promise(() => {}) },
  ])
  for (const section of [vacancySection(app.container), sectionByLabel(app.container, 'Khu vực')]) {
    assert.ok(find(section, n => n.attributes.role === 'status' && n.textContent.includes('Đang tải danh sách phòng')).length)
  }
  assert.equal(roomCards(app.container).length, 0)
  await app.stop()
})

// ======================================================================================
// #3 empty
// ======================================================================================
test('UI-03: empty available rooms and empty locations show "Chưa có phòng trống nào" with a link to /phong, no role="alert"', async () => {
  const app = await mountHome(emptyRules)
  const section = vacancySection(app.container)
  await until(() => section.textContent.includes('Chưa có phòng trống nào'), 'empty state')
  assert.equal(alertsOf(section).length, 0)
  assert.ok(find(section, n => n.tagName === 'A' && n.getAttribute('href') === '/phong').length > 0)
  await app.stop()
})

// ======================================================================================
// #4 error + retry
// ======================================================================================
test('UI-03/UI-05: a 500 on available rooms shows error.message in role="alert" with "Thử lại"; retry refetches and shows data', async () => {
  let fail500 = true
  const theRoom = room({ id: 9, code: 'C301' })
  const app = await mountHome([
    { prefix: '/public/rooms?', method: 'GET', handler: call => {
      const limit = Number(new URL(call.url, 'http://localhost').searchParams.get('limit'))
      if (limit !== 100) return ok([], { page: 1, limit, total: 0 })
      return fail500 ? fail(500, 'INTERNAL_ERROR', 'Có lỗi xảy ra, vui lòng thử lại sau') : ok([theRoom], { page: 1, limit, total: 1 })
    } },
    { prefix: '/public/locations', method: 'GET', handler: () => ok([]) },
  ])
  const section = vacancySection(app.container)
  await until(() => alertsOf(section).length === 1, 'error block')
  assert.equal(alertsOf(section)[0].textContent, 'Có lỗi xảy ra, vui lòng thử lại sau')
  const retryBtn = buttonByText(section, 'Thử lại')
  assert.ok(retryBtn, 'retry button')
  fail500 = false
  dispatch(app.container, retryBtn, 'click')
  await until(() => roomCards(app.container).length === 1, 'data after retry')
  assert.equal(alertsOf(vacancySection(app.container)).length, 0)
  await app.stop()
})

// ======================================================================================
// #5 image / no-image
// ======================================================================================
test('UI-08: an available room with imageUrl=null shows "Chưa có ảnh"; one with an imageUrl renders an <img> with non-empty alt', async () => {
  const rooms = [room({ id: 1, imageUrl: null }), room({ id: 2, imageUrl: 'https://x/img.jpg', code: 'B210' })]
  const app = await mountHome([
    publicRoomList(rooms),
    { prefix: '/public/locations', method: 'GET', handler: () => ok([]) },
  ])
  await until(() => roomCards(app.container).length === 2, 'cards')
  assert.ok(app.container.textContent.includes('Chưa có ảnh'))
  const imgs = find(vacancySection(app.container), n => n.tagName === 'IMG' && n.getAttribute('src') === 'https://x/img.jpg')
  assert.equal(imgs.length, 1)
  assert.ok((imgs[0].getAttribute('alt') ?? '').length > 0, 'card <img> must have a non-empty alt')
  await app.stop()
})

// ======================================================================================
// #6 clicking a district navigates to /phong?district=... (exactly one param, encoded)
// ======================================================================================
test('FE-P2-15/D-66: clicking a building card navigates to its ward filter', async () => {
  const locations = [location({ district: 'Cầu Giấy', roomCount: 5 })]
  const app = await mountHome([
    { prefix: '/public/locations', method: 'GET', handler: () => ok(locations) },
  ])
  const areas = sectionByLabel(app.container, 'Khu vực')
  await until(() => find(areas, n => n.tagName === 'A' && n.textContent.includes('Cầu Giấy')).length > 0, 'district link')
  const link = find(areas, n => n.tagName === 'A' && n.textContent.includes('Cầu Giấy'))[0]
  const expected = `/phong?${new URLSearchParams({ ward: 'Cầu Giấy' }).toString()}`
  assert.equal(link.getAttribute('href'), expected)
  dispatch(app.container, link, 'click')
  await until(() => app.path() === expected, 'navigated')
  await app.stop()
})

// ======================================================================================
// #7 budget select: exactly 5 ceilings + "Tất cả mức giá", in D-2 order
// ======================================================================================
test('D-2: the home-page budget select has exactly the 5 ceilings plus "Tất cả mức giá", in order', async () => {
  const app = await mountHome(emptyRules)
  await until(() => find(app.container, n => n.tagName === 'SELECT' && n.name === 'maxPrice').length === 1, 'budget select')
  const select = find(app.container, n => n.tagName === 'SELECT' && n.name === 'maxPrice')[0]
  const options = find(select, n => n.tagName === 'OPTION').map(o => o.textContent)
  assert.deepEqual(options, ['Tất cả mức giá', 'Đến 2.000.000 đ', 'Đến 3.000.000 đ', 'Đến 4.000.000 đ', 'Đến 5.000.000 đ', 'Từ 5.000.000 đ'])
  await app.stop()
})

// ======================================================================================
// #8/#9/#10 RoomSearch submit -> navigation
// ======================================================================================
test('D-2/D-66: submitting a ward and budget navigates with ward and maxPrice', async () => {
  const app = await mountHome(emptyRules)
  await searchAndSubmit(app, { district: 'Cầu Giấy', maxPrice: '3000000' })
  const expected = `/phong?${new URLSearchParams({ ward: 'Cầu Giấy', maxPrice: '3000000' }).toString()}`
  await until(() => app.path() === expected, `navigated (got ${app.path()})`)
  await app.stop()
})

test('D-2/A-8: submitting "Từ 5.000.000 đ" navigates to /phong?minPrice=5000000, with no maxPrice param', async () => {
  const app = await mountHome(emptyRules)
  await searchAndSubmit(app, { maxPrice: '5000000+' })
  await until(() => app.path() === '/phong?minPrice=5000000', `navigated (got ${app.path()})`)
  assert.ok(!app.path().includes('maxPrice'))
  await app.stop()
})

test('PUB-01: home search submits the selected catalog room type by code', async () => {
  const app = await mountHome([
    ...emptyRules,
    { prefix: '/public/filters', method: 'GET', handler: () => ok({ amenities: [], roomTypes: [{ code: 'STUDIO', label: 'Studio khép kín', labelEn: 'Studio' }] }) },
  ])
  await until(() => app.container.textContent.includes('Studio khép kín'), 'room type loaded')
  const form = searchForm(app.container)
  const selects = find(form, n => n.tagName === 'SELECT')
  assert.deepEqual(selects.map(select => select.name), ['roomType', 'maxPrice', 'area', 'district'])
  await searchAndSubmit(app, { maxPrice: '3000000', area: '25', roomType: 'STUDIO' })
  await until(() => app.path() === '/phong?maxPrice=3000000&maxArea=25&roomType=STUDIO', 'navigated with the type code and budget')
  await app.stop()
})

test('D-2: submitting with all optional fields empty navigates to /phong with no query', async () => {
  const app = await mountHome(emptyRules)
  await searchAndSubmit(app)
  await until(() => app.path() === '/phong', `navigated (got ${app.path()})`)
  await app.stop()
})

// ======================================================================================
// #12/#13/#14 hero text + link + image
// ======================================================================================
test('UI-20: hero contains the approved UI-02 strings', async () => {
  const app = await mountHome(emptyRules)
  await until(() => searchForm(app.container), 'loaded')
  for (const needle of [
    'Phòng thuê tại Hà Nội', 'Một nơi ở', 'vừa vặn', 'giữa phố.',
    'Trải nghiệm mô hình 3D', 'Tìm phòng trống',
  ]) assert.ok(app.container.textContent.includes(needle), `missing "${needle}"`)
  await app.stop()
})

test('UI-20/FE-P2-15: when location is unavailable the visitor can open the ordinary room search', async () => {
  const app = await mountHome(emptyRules)
  const button = find(app.container, n => n.tagName === 'BUTTON' && n.textContent.includes('Tìm phòng gần tôi'))[0]
  dispatch(app.container, button, 'click')
  await until(() => app.container.textContent.includes('Chưa lấy được vị trí'), 'location unavailable')
  const link = find(app.container, n => n.tagName === 'A' && n.textContent.includes('Tìm phòng trống'))[0]
  assert.ok(link, 'hero link not found')
  assert.equal(link.getAttribute('href'), '/phong')
  dispatch(app.container, link, 'click')
  await until(() => app.path() === '/phong', 'navigated')
  await app.stop()
})

test('UI-20/KIT-11: hero uses hero-building.webp, a meaningful alt without an image overlay', async () => {
  const app = await mountHome(emptyRules)
  const heroImgs = find(app.container, n => n.tagName === 'IMG' && n.getAttribute('src') === '/images/hero-building.webp')
  assert.equal(heroImgs.length, 1)
  assert.ok((heroImgs[0].getAttribute('alt') ?? '').length > 0)
  assert.ok(!app.container.textContent.includes('Ảnh minh họa'))
  await app.stop()
})

// ======================================================================================
// #15/#16 block strings + aria-label
// ======================================================================================
test('UI-21: vacancies precede the linked 3D section', async () => {
  const app = await mountHome(emptyRules)
  try {
    const model = find(app.container, n => n.getAttribute('id') === 'mo-hinh-3d')[0]
    const vacancies = vacancySection(app.container)
    const sections = find(app.container, n => n.tagName === 'SECTION')
    assert.ok(model && vacancies)
    assert.ok(sections.indexOf(vacancies) < sections.indexOf(model))
    const heroLink = find(app.container, n => n.tagName === 'A' && n.textContent.includes('Trải nghiệm mô hình 3D'))[0]
    assert.equal(new URL(heroLink.getAttribute('href'), 'http://localhost/timphong').hash, '#mo-hinh-3d')
    assert.match(vacancies.textContent, /Danh sách phòng trống hôm nay/)
    assert.doesNotMatch(app.container.textContent, /Phòng nổi bật/)
  } finally { await app.stop() }
})

test('PUB-02/UI-21: matching room codes in two 3D buildings open their own public room; unlisted slots have no booking link', async () => {
  const buildings = [
    { id: 10, code: 'DD01', name: 'Tòa Đống Đa', district: 'Đống Đa', address: '2 Tây Sơn' },
    { id: 20, code: 'CG01', name: 'Tòa Cầu Giấy', district: 'Cầu Giấy', address: '1 Xuân Thủy' },
  ]
  const rooms = buildings.map((building, i) => room({
    id: 41 + i, code: '201', floor: 2, buildingId: building.id, buildingCode: building.code,
    buildingName: building.name, district: building.district,
  }))
  const app = await mountHome([
    ...emptyRules, publicRoomList(rooms),
    { prefix: '/public/buildings/live-directory', handler: () => ok(buildings.map(b => ({ ...b, legacyOriginCode: b.code }))) },
    ...rooms.map((room, i) => ({ prefix: "/public/rooms/" + room.id, handler: () => ok({ ...room, images: [], furniture: [], deposit: room.price, building: { ...buildings[i], amenities: [] } }) })),
    ...buildings.map((building, i) => ({
      prefix: '/public/buildings/' + building.id,
      handler: () => ok({ ...building, amenities: [], rooms: [rooms[i]],
        unavailableRooms: [{ ...rooms[i], id: 61 + i, code: '202', status: 'Chưa mở thuê' }] }),
    })),
  ])
  try {
    const model = find(app.container, n => n.getAttribute('id') === 'mo-hinh-3d')[0]
    const roomLink = id => find(app.container, n => n.tagName === 'A' && n.getAttribute('href') === '/phong/' + id + '#dat-lich-xem')[0]
    for (const [i, building] of buildings.entries()) {
      if (i > 0) {
        const picker = find(model, n => n.tagName === 'SELECT')[0]
        picker.value = find(picker, n => n.tagName === 'OPTION' && n.textContent.includes(building.district))[0].value
        dispatch(app.container, picker, 'change')
      }
      await until(() => buttonByText(model, 'Phòng 201'), 'public room in ' + building.district)
      dispatch(app.container, buttonByText(model, 'Phòng 201'), 'click')
      await until(() => roomLink(rooms[i].id), 'booking link scoped to ' + building.code)
      assert.equal(roomLink(rooms[1 - i].id), undefined)
      assert.equal(buttonByText(model, 'Phòng 202'), undefined)
      assert.equal(roomLink(61 + i), undefined)
      const close = find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === 'Đóng')[0]
      dispatch(app.container, close, 'click')
      await until(() => !roomLink(rooms[i].id), 'room preview closed')
    }
  } finally { await app.stop() }
})

test('UI-21: Đống Đa ground floor is labeled as parking and has no room slots', async () => {
  const app = await mountHome(emptyRules)
  try {
    const model = find(app.container, n => n.getAttribute('id') === 'mo-hinh-3d')[0]
    await until(() => buttonByText(model, 'Tầng trệt · Khu để xe'), 'ground-floor parking')
    dispatch(app.container, buttonByText(model, 'Tầng trệt · Khu để xe'), 'click')
    await until(() => buttonByText(model, 'Tầng trệt · Khu để xe')?.getAttribute('aria-pressed') === 'true', 'parking floor selected')
    assert.equal(buttonByText(model, 'Phòng 101'), undefined)
    assert.equal(buttonByText(model, 'Phòng 102'), undefined)
  } finally { await app.stop() }
})

test('UI-21: Hà Đông opens the three illustrative cutaways without publishing room inventory', async () => {
  const app = await mountHome(emptyRules)
  try {
    const model = find(app.container, node => node.getAttribute('id') === 'mo-hinh-3d')[0]
    const picker = find(model, node => node.tagName === 'SELECT')[0]
    await until(() => find(picker, node => node.tagName === 'OPTION' && node.textContent === 'TX01 · Thanh Xuân').length, 'active building directory')
    picker.value = find(picker, node => node.tagName === 'OPTION' && node.textContent === 'HD01 · Hà Đông')[0].value
    dispatch(app.container, picker, 'change')
    await until(() => buttonByText(model, 'Phòng 101'), 'Hà Đông rooms')
    assert.match(model.textContent, /Mô hình minh họa/)
    assert.equal(buttonByText(model, 'Tầng hầm'), undefined)
    assert.equal(buttonByText(model, 'Cụm thang'), undefined)
    for (const code of ['101', '102', '103']) {
      const button = buttonByText(model, 'Phòng ' + code)
      assert.equal(button.getAttribute('data-state'), null)
      dispatch(app.container, button, 'click')
      await until(() => buttonByText(model, 'Phòng ' + code)?.getAttribute('aria-pressed') === 'true', 'cutaway ' + code)
    }
    assert.match(model.textContent, /Bàn ăn gỗ/)
    const lofts = buttonByText(model, 'Hiện gác lửng')
    dispatch(app.container, lofts, 'click')
    await until(() => lofts.getAttribute('aria-pressed') === 'true', 'lofts enabled')
    assert.equal(find(app.container, node => node.tagName === 'DIALOG').length, 0)
    assert.ok(!app.calls.some(call => call.url.includes('/public/buildings/by-code/ha-dong')))
  } finally { await app.stop() }
})

test('UI-21: building areas have the approved heading, description and a link to the map', async () => {
  const app = await mountHome(emptyRules)
  await until(() => sectionByLabel(app.container, 'Khu vực') !== undefined, 'districts section')
  const areas = sectionByLabel(app.container, 'Khu vực')
  assert.ok(areas.textContent.includes('Khu vực tòa nhà tiêu biểu'))
  assert.ok(areas.textContent.includes('giá thuê'))
  const map = find(areas, n => n.tagName === 'A' && n.textContent.includes('Xem tất cả tòa nhà trên bản đồ'))[0]
  assert.equal(map?.getAttribute('href'), '/khu-vuc')
  await app.stop()
})

test('UI-21/PUB-02: renders the three ranked buildings in API order, including a fully occupied building', async () => {
  const app = await mountHome([
    ...emptyRules,
    { prefix: '/public/buildings/featured', handler: () => ok(featuredBuildings.map((b, i) => i === 0
      ? { ...b, name: 'Tòa B', vacancyCount: 2, lowestPrice: 2500000 } : b)) },
  ])
  try {
    const areas = sectionByLabel(app.container, 'Khu vực')
    await until(() => areas.textContent.includes('2.500.000 đ'), 'starting price')
    const cards = find(areas, n => n.tagName === 'A' && n.getAttribute('href')?.startsWith('/phong?'))
    assert.deepEqual(cards.map(card => find(card, n => n.tagName === 'H3')[0].textContent), ['Tòa B', 'Tòa Thanh Xuân', 'Tòa Hoàng Mai'])
    const available = cards.find(card => card.textContent.includes('Cầu Giấy'))
    assert.match(available.textContent, /2 phòng trống/)
    assert.match(available.textContent, /Tòa B/)
    assert.match(available.textContent, /Từ 2\.500\.000 đ/)
    assert.doesNotMatch(available.textContent, /4\.000\.000 đ/)
    const full = cards.find(card => card.textContent.includes('Hoàng Mai'))
    assert.match(full.textContent, /0 phòng trống/)
    assert.doesNotMatch(full.textContent, /đ\/tháng/)
  } finally { await app.stop() }
})

test('INQ-01: quick viewing sends the selected building code and acknowledges receipt', async () => {
  const app = await mountHome([...emptyRules, { prefix: '/public/inquiries', method: 'POST', handler: () => ok({ received: true }) }])
  try {
    const form = find(app.container, n => n.tagName === 'FORM' && n.textContent.includes('Đăng ký xem phòng nhanh'))[0]
    assert.match(form.textContent, /Gửi cho Rooms/)
    byName(form, 'fullName').value = 'Ngoc An'
    byName(form, 'phone').value = '0912345678'
    await until(() => byName(form, 'building').options.length > 1, 'building directory')
    byName(form, 'building').value = String(publicBuildingLocations.find(item => item.code === 'DD01').id)
    dispatch(app.container, byName(form, 'building'), 'change')
    dispatch(app.container, form, 'submit')
    dispatch(app.container, form, 'submit')
    const receipt = () => find(app.container, n => n.tagName === 'DIALOG' && n.textContent.includes('Đăng ký xem phòng thành công'))[0]
    await until(receipt, 'viewing confirmation dialog')
    assert.match(receipt().textContent, /Đống Đa/)
    assert.match(receipt().textContent, /0912345678/)
    assert.ok(find(receipt(), n => n.getAttribute('href') === '/phong').length)
    dispatch(app.container, find(receipt(), n => n.tagName === 'BUTTON' && n.textContent === 'Hoàn tất')[0], 'click')
    await until(() => !receipt(), 'dismissed')
    const calls = app.calls.filter(c => c.method === 'POST')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/api/v1/public/inquiries')
    const { submissionKey, ...fields } = JSON.parse(calls[0].body)
    assert.ok(submissionKey)
    assert.deepEqual(fields, { source: 'QUICK_VIEWING', customerName: 'Ngoc An', phone: '0912345678', buildingCode: 'DD01', buildingId: publicBuildingLocations.find(item => item.code === 'DD01').id })
  } finally { await app.stop() }
})

// ======================================================================================
// #17 "{n} phòng trống" exact, including 0, no padding
// ======================================================================================
test('D-4 (Q-6): district card shows "{n} phòng trống" exactly, including 0, with no zero-padding', async () => {
  const locations = [location({ district: 'Cầu Giấy', roomCount: 5 })]
  const app = await mountHome([
    { prefix: '/public/locations', method: 'GET', handler: () => ok(locations) },
  ])
  await until(() => sectionByLabel(app.container, 'Khu vực')?.textContent.includes('5 phòng trống'), 'district counts')
  assert.ok(app.container.textContent.includes('5 phòng trống'))
  assert.ok(app.container.textContent.includes('0 phòng trống'))
  assert.ok(!app.container.textContent.includes('05 phòng trống'))
  assert.ok(!app.container.textContent.includes('00 phòng trống'))
  await app.stop()
})

// ======================================================================================
// #18 no leftover placeholder text; the full D-4 string list is present
// ======================================================================================
test('D-4: all required home-page strings are present and no leftover placeholder text ("Đang làm" / "Trang đang được xây dựng")', async () => {
  const locations = [location({ district: 'Cầu Giấy', roomCount: 5 })]
  const app = await mountHome([
    { prefix: '/public/locations', method: 'GET', handler: () => ok(locations) },
  ])
  await until(() => sectionByLabel(app.container, 'Khu vực')?.textContent.includes('5 phòng trống'), 'loaded')
  const text = app.container.textContent
  const required = [
    'Phòng thuê tại Hà Nội', 'Một nơi ở', 'vừa vặn', 'giữa phố.',
    'Trải nghiệm mô hình 3D',
    'Tìm phòng trống', 'Danh sách phòng trống hôm nay',
    'Khu vực tòa nhà tiêu biểu', 'Xem tất cả tòa nhà trên bản đồ', '5 phòng trống',
    'Vì sao chọn ROOMS?', 'Quy trình thuê phòng 3 bước', 'Trải nghiệm sống an tĩnh giữa phố',
  ]
  for (const needle of required) assert.ok(text.includes(needle), `missing "${needle}"`)
  assert.equal(find(app.container, n => n.tagName === 'IMG' && n.getAttribute('src') === '/images/hero-building.webp').length, 1)
  assert.ok(!text.includes('Ảnh minh họa'))
  assert.ok(!text.includes('Đang làm'))
  assert.ok(!text.includes('Trang đang được xây dựng'))
  await app.stop()
})




