import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test, { after } from 'node:test'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const harnessPath = existsSync(join(here, 'public-dom.mjs')) ? join(here, 'public-dom.mjs') : resolve(here, '../../../../tests/p2/public-dom.mjs')
const { mount, find, until, fakeFetch, ok, fail } = await import(pathToFileURL(harnessPath).href)
const nodeRequire = createRequire(import.meta.url)

function findAncestor(start, predicate) {
  let dir = start
  for (;;) {
    if (predicate(dir)) return dir
    const parent = dirname(dir)
    if (parent === dir) throw new Error(`Không tìm thấy thư mục gốc từ ${start}`)
    dir = parent
  }
}

const draftRoot = findAncestor(here, dir => existsSync(join(dir, 'src')))
const mainRoot = findAncestor(here, dir => existsSync(join(dir, 'src', 'components', 'index.ts')))
const draftSrc = join(draftRoot, 'src')
const mainSrc = join(mainRoot, 'src')
const cache = new Map()

function resolveFile(candidate) {
  for (const ext of ['.ts', '.tsx']) if (existsSync(candidate + ext)) return candidate + ext
  for (const suffix of ['/index.ts', '/index.tsx']) if (existsSync(candidate + suffix)) return candidate + suffix
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  return null
}

function resolveRelative(fromDir, id) {
  const candidate = resolve(fromDir, id)
  const draftCandidate = candidate.startsWith(mainSrc) ? candidate.replace(mainSrc, draftSrc) : candidate
  const draftFile = resolveFile(draftCandidate)
  if (draftFile) return draftFile
  const mainCandidate = candidate.startsWith(draftSrc) ? candidate.replace(draftSrc, mainSrc) : candidate
  const mainFile = resolveFile(mainCandidate)
  if (mainFile) return mainFile
  throw new Error(`Không thể resolve ${id} từ ${fromDir}`)
}

function compile(absPath) {
  if (cache.has(absPath)) return cache.get(absPath)
  const code = ts.transpileModule(readFileSync(absPath, 'utf8'), { fileName: absPath, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
  const mod = { exports: {} }
  cache.set(absPath, mod.exports)
  Function('require', 'exports', 'module', code)(id => id.startsWith('.') ? (id.endsWith('.css') ? {} : compile(resolveRelative(dirname(absPath), id))) : nodeRequire(id), mod.exports, mod)
  return mod.exports
}

const pagePath = join(draftRoot, 'src', 'pages', 'public', 'PublicBuildingPage.tsx')
const cssPath = join(draftRoot, 'src', 'features', 'public', 'public-building.css')
const { PublicBuildingPage } = compile(pagePath)

const baseBuilding = overrides => ({
  id: 7, code: 'AL1', name: 'An Lâm 1', address: '12 Láng Hạ', district: 'Đống Đa', ward: 'Láng Hạ', waterMode: 'PER_M3',
  amenities: ['Thang máy', 'Camera'], description: 'Mô tả tòa từ API.',
  contact: { phone: '0900000002', zaloUrl: 'https://zalo.me/0900000002', facebookUrl: null },
  rates: {
    electric: { kind: 'ELECTRIC', serviceId: null, serviceName: null, unit: null, effectiveFrom: '2026-01-01', tiers: [{ tierNo: 1, upTo: null, unitPrice: 3000 }] },
    water: { kind: 'WATER', serviceId: null, serviceName: null, unit: null, effectiveFrom: '2026-01-01', tiers: [{ tierNo: 1, upTo: null, unitPrice: 15000 }] },
    services: [],
  },
  upcomingRates: [],
  rooms: [{ id: 1, code: '201', floor: 2, areaM2: 22, price: 4200000, maxOccupants: 2, buildingId: 7, buildingCode: 'AL1', buildingName: 'An Lâm 1', district: 'Đống Đa', ward: 'Láng Hạ', imageUrl: null }],
  ...overrides,
})

async function mountPage(result, id = 7, extraRoutes = []) {
  const calls = fakeFetch([{
    prefix: '/public/buildings/' + id + '?includeInventory=true', method: 'GET',
    handler: () => typeof result === 'function' ? result() : result,
  }, ...extraRoutes])
  const React = nodeRequire('react')
  const { QueryClient, QueryClientProvider } = nodeRequire('@tanstack/react-query')
  const { createMemoryRouter, RouterProvider } = nodeRequire('react-router')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/toa/:id', element: React.createElement(PublicBuildingPage) }], { initialEntries: ['/toa/' + id] })
  const app = await mount(React.createElement(QueryClientProvider, { client }, React.createElement(RouterProvider, { router })))
  return { ...app, calls, client }
}

test('UI-22/UI-25: a visible room upgrades its cover to at most four distinct public photos', async context => {
  const observers = []
  const initial = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver')
  context.after(() => {
    if (initial) Object.defineProperty(globalThis, 'IntersectionObserver', initial)
    else delete globalThis.IntersectionObserver
  })
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback }
    observe() { observers.push(this) }
    disconnect() {}
  }
  const building = baseBuilding()
  building.rooms[0].imageUrl = '/cover.jpg'
  const images = ['a', 'a', 'b', 'c', 'd', 'e'].map(url => ({ url }))
  const app = await mountPage(ok(building), 7, [{
    prefix: '/public/rooms/1', method: 'GET',
    handler: () => ok({ ...building.rooms[0], building, images }),
  }])
  try {
    const frame = () => find(app.container, n => n.getAttribute('class') === 'catalog-photos')[0]
    await until(() => observers.length > 0, 'cover observed')
    assert.equal(frame().querySelector('img').getAttribute('src'), '/cover.jpg')
    assert.ok(!app.calls.some(call => call.url.includes('/public/rooms/1')))
    observers[0].callback([{ isIntersecting: true }])
    await until(() => frame().getAttribute('data-count') === '4', 'gallery loaded')
    assert.deepEqual(find(frame(), n => n.tagName === 'IMG').map(n => n.getAttribute('src')), ['a', 'b', 'c', 'd'])
  } finally { await app.stop() }
})

test('UI-25/UI-22: all three building pages use the catalog layout and link to their own available rooms', async () => {
  for (const [id, code, name, directory] of [
    [1, 'CG01', 'Tòa Cầu Giấy', 'cau-giay'],
    [2, 'DD01', 'Tòa Đống Đa', 'dong-da'],
    [3, 'HM01', 'Tòa Hoàng Mai', 'hoang-mai'],
  ]) {
    const building = baseBuilding({ id, code, name, photoUrl: '/images/' + directory + '/exterior.jpg' })
    const app = await mountPage(ok(building), id)
    try {
      const page = () => find(app.container, n => n.tagName === 'ARTICLE' && n.getAttribute('class')?.split(' ').includes('public-building'))[0]
      await until(page, 'building loaded')
      assert.ok(page().getAttribute('class').split(' ').includes('room-catalog'), 'catalog styles must reach the page root')
      assert.equal(page().querySelector('h1')?.textContent, name)
      assert.equal(page().querySelector('img')?.getAttribute('src'), '/images/' + directory + '/exterior.jpg')
      const rooms = find(page(), n => n.getAttribute('aria-label') === 'Danh sách phòng')[0]
      assert.ok(find(rooms, n => n.getAttribute('href') === '/phong?buildingId=' + id).length)
      assert.ok(find(rooms, n => n.tagName === 'BUTTON' && n.getAttribute('aria-pressed') === 'false').length)
    } finally { await app.stop() }
  }
})

test('UI-25/PUB-02: unavailable rooms show their real status separately from the vacancy count and booking links', async () => {
  const building = baseBuilding()
  const unavailableRooms = ['Đang thuê', 'Đã cọc', 'Bảo trì', 'Chưa mở thuê'].map((status, i) => ({
    ...building.rooms[0], id: i + 20, code: String(202 + i), status, price: i === 3 ? null : 4000000,
  }))
  const app = await mountPage(ok({ ...building, unavailableRooms }))
  try {
    const cards = () => find(app.container, n => n.getAttribute('class') === 'catalog-card')
    await until(() => cards().length === 5, 'all building rooms')
    assert.ok(app.container.textContent.includes('Phòng đang trống1'))
    assert.ok(app.container.textContent.includes('5 phòng'))
    assert.ok(cards()[0].querySelector('a'))
    for (const [i, label] of ['Đã thuê', 'Đã cọc', 'Bảo trì', 'Chưa mở thuê'].entries()) {
      const card = cards()[i + 1]
      assert.ok(card.textContent.includes(label))
      if (label === 'Đã thuê') assert.equal(card.querySelector('a')?.getAttribute('href'), '/phong/20')
      else assert.equal(card.querySelector('a'), null)
      assert.equal(card.querySelector('button'), null)
    }
    assert.ok(cards()[4].textContent.includes('Chưa có giá'))
    assert.ok(!cards()[4].textContent.includes('/ tháng'))
  } finally { await app.stop() }
})

test('UI-25/PUB-05: renting the last room keeps its detail link, updates its badge and clears the vacancy count', async () => {
  const building = baseBuilding()
  let response = building
  const app = await mountPage(() => ok(response))
  try {
    const card = () => find(app.container, n => n.getAttribute('class') === 'catalog-card')[0]
    await until(() => card()?.querySelector('a'), 'vacant room link')
    const query = app.client.getQueryCache().find({ queryKey: ['public', 'building', building.id, 'inventory', 'vi'] })
    const interval = query.options.refetchInterval
    assert.equal(typeof interval === 'function' ? interval(query) : interval, 60_000)
    response = { ...building, rooms: [], unavailableRooms: [{ ...building.rooms[0], status: 'Đang thuê' }] }
    await app.client.refetchQueries({ queryKey: ['public', 'building', building.id] })
    await until(() => card()?.textContent.includes('Đã thuê'), 'updated room status')
    assert.equal(card().querySelector('a')?.getAttribute('href'), '/phong/1')
    assert.equal(card().querySelector('button'), null)
    assert.ok(app.container.textContent.includes('Phòng đang trống0'))
    assert.ok(!app.container.textContent.includes('Xem phòng trống của tòa này'))
  } finally { await app.stop() }
})

test('UI-25: building cards display each floor in ascending room order', async () => {
  const building = baseBuilding()
  const rooms = [201, 301, 401, 210, 203, 202].map(id => ({
    ...building.rooms[0], id, code: String(id), floor: Math.floor(id / 100),
  }))
  const app = await mountPage(ok({ ...building, rooms }))
  try {
    const links = () => find(app.container, node => node.tagName === 'A' &&
      /^\/phong\/\d+$/.test(node.getAttribute('href') ?? ''))
    await until(() => links().length === rooms.length, 'room cards loaded')
    assert.deepEqual(links().map(node => node.getAttribute('href')),
      [201, 202, 203, 210, 301, 401].map(id => '/phong/' + id))
  } finally {
    await app.stop()
  }
})

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

test('UI-25 · BLD-04/PUB-03: trang tòa dùng dữ liệu API cho thông tin, đơn giá, liên hệ và phòng', async () => {
  const app = await mountPage(ok(baseBuilding()))
  await until(() => app.container.textContent.includes('An Lâm 1'), 'tòa tải xong')
  // EX-5: the amenity list waits for the labels (GET /public/filters) so a raw code never flashes
  await until(() => app.container.textContent.includes('Camera'), 'tiện ích sau khi có danh sách nhãn')
  const text = app.container.textContent
  assert.ok(text.includes('Tòa AL1'))
  assert.ok(text.includes('12 Láng Hạ, Láng Hạ, Đống Đa'))
  assert.ok(text.includes('Theo đồng hồ từng phòng'))
  assert.ok(text.includes('Mô tả tòa từ API.'))
  assert.ok(text.includes('Thang máy') && text.includes('Camera'))
  assert.ok(text.includes('Điện · từ 1 kWh') && text.includes('3.000 đ / kWh'))
  assert.ok(find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === 'tel:0900000002').length === 1)
  assert.ok(find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === '/phong/1').length === 1)
  assert.equal(app.calls.length, 1)
  await app.stop()
})

test('UI-25 · BLD-04: không có contact thì không dựng thẻ liên hệ rỗng', async () => {
  const app = await mountPage(ok(baseBuilding({ contact: null })))
  await until(() => app.container.textContent.includes('Danh sách phòng'), 'tòa tải xong')
  assert.equal(find(app.container, node => node.getAttribute('aria-label') === 'Liên hệ tòa nhà').length, 0)
  assert.equal(find(app.container, node => node.tagName === 'A' && (node.getAttribute('href') ?? '').startsWith('tel:')).length, 0)
  await app.stop()
})

test('UI-25 · PUB-02: tòa không công khai trả 404 và giữ đúng trang không tìm thấy', async () => {
  const app = await mountPage(fail(404, 'NOT_FOUND', 'Không tìm thấy'))
  await until(() => app.container.textContent.includes('Không tìm thấy trang'), '404')
  assert.equal(app.calls.length, 1)
  await app.stop()
})

test('UI-25 · KIT-05: CSS có lưới desktop, thu một cột và tránh tràn ở 360 px', () => {
  const css = readFileSync(cssPath, 'utf8')
  assert.match(css, /\.public-building-panels\s*\{[^}]*display:\s*grid/)
  assert.match(css, /@media \(min-width: 880px\)/)
  assert.match(css, /@media \(max-width: 480px\)/)
  assert.match(css, /min-width:\s*0/)
  assert.match(css, /overflow-wrap:\s*anywhere/)
  assert.match(css, /:focus-visible/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
})
