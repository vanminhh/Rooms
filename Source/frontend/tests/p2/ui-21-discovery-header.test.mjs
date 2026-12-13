import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { createRequire } from 'node:module'
import test from 'node:test'
import { byName, dispatch, draftFirst, fail, fakeFetch, fill, find, loadModule, mount, ok, queryOf, until } from './public-dom.mjs'

const { PublicLayout } = loadModule(draftFirst('src/layouts/PublicLayout.tsx'))
const { AuthContext } = loadModule(draftFirst('src/app/auth-context.ts'))
const { I18nProvider } = loadModule(draftFirst('src/shared/i18n/index.ts'))
const require = createRequire(import.meta.url)
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const { createMemoryRouter, RouterProvider, useLocation } = require('react-router')
const sampleRoom = { id: 603, code: '603', district: 'Hoàng Mai', buildingCode: 'HM01', buildingName: 'Tòa Hoàng Mai', price: 3_700_000 }
const headerOf = app => find(app.container, node => node.getAttribute('class') === 'public-discovery-header')[0]
const linkByHref = (root, href) => find(root, node => node.tagName === 'A' && node.getAttribute('href') === href)[0]
const control = (root, label) => find(root, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === label)[0]
const heading = (root, title) => find(root, node => node.tagName === 'H2' && node.textContent === title)[0]
const hasClass = (node, name) => node.getAttribute('class')?.split(' ').includes(name)
function RouteProbe() {
  return h('div', { 'data-rendered-search': useLocation().search })
}

async function boot(path = '/timphong', { user = null, locale = 'vi', rooms } = {}) {
  const calls = fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/public/rooms?', handler: rooms ?? (() => ok([sampleRoom], { page: 1, limit: 4, total: 1 })) },
    { prefix: '/me/notifications?', handler: () => ok([{ id: 1, title: 'Thông báo mẫu', createdAt: '2026-12-07T06:00:00Z' }],
      { page: 1, limit: 10, total: 1, unreadCount: 1 }) },
  ])
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  const router = createMemoryRouter([{ element: h(PublicLayout), children: [{ path: '*', element: h(RouteProbe) }] }], { initialEntries: [path] })
  const app = await mount(h(QueryClientProvider, { client },
    h(AuthContext.Provider, { value: { status: 'ready', user } },
      h(I18nProvider, { locale }, h(RouterProvider, { router })))))
  return { ...app, calls, router, stop: async () => { await app.stop(); client.clear(); router.dispose() } }
}

test('UI-21/KIT-15: categories close on Escape and only search opens room suggestions', async () => {
  const app = await boot()
  try {
    const header = headerOf(app)
    const menu = control(header, 'Danh mục')
    assert.equal(menu.getAttribute('aria-expanded'), 'false')
    const brand = linkByHref(header, '/timphong')
    assert.equal(brand.textContent, 'ROOMSAPARTMENTS HANOI')
    assert.equal(find(brand, node => node.tagName === 'IMG')[0].getAttribute('src'), '/images/rooms-logo.webp')
    assert.equal(app.calls.some(call => call.url.includes('/public/rooms?')), false)
    dispatch(app.container, menu, 'click')
    await until(() => menu.getAttribute('aria-expanded') === 'true', 'categories opened')
    assert.equal(app.calls.some(call => call.url.includes('/public/rooms?')), false)
    const categories = find(header, node => node.getAttribute('aria-label') === 'Danh mục' && node.tagName === 'NAV')[0]
    assert.deepEqual(find(categories, node => node.tagName === 'A').map(link => link.getAttribute('href')),
      ['/phong', '/khu-vuc', '/dich-vu', '/timphong#mo-hinh-3d', '/lien-he'])
    dispatch(app.container, menu, 'keydown', { key: 'Escape' })
    await until(() => menu.getAttribute('aria-expanded') === 'false', 'categories closed')
    assert.equal(globalThis.document.activeElement, menu)
    assert.equal(heading(header, 'Gợi ý cho bạn'), undefined)
    dispatch(app.container, byName(header, 'q'), 'click')
    await until(() => linkByHref(header, '/phong/603'), 'actual public room')
    assert.match(linkByHref(header, '/phong/603').textContent, /603.*3.700.000/)
    assert.equal(queryOf(app.calls.find(call => call.url.includes('/public/rooms?')).url).get('sort'), 'newest')
    assert.ok(linkByHref(header, '/phong?saved=1'))
    assert.equal(linkByHref(header, '/timphong#dat-lich').textContent, 'Đặt lịch xem')
    assert.ok(linkByHref(header, '/dang-nhap'))
    assert.equal(app.calls.some(call => call.url.includes('/me/notifications')), false)

  } finally { await app.stop() }
})

test('UI-21/PUB-07: landmark and radius replace the district menu and survive keyword submission', async () => {
  const app = await boot()
  const originalScroll = window.scrollTo
  window.scrollTo = () => {}
  const button = label => find(headerOf(app), node => node.tagName === 'BUTTON' && node.textContent === label)[0]
  try {
    dispatch(app.container, button('Tất cả'), 'click')
    await until(() => button('Dùng vị trí hiện tại'), 'nearby picker')
    const select = find(headerOf(app), node => node.tagName === 'SELECT')[0]
    select.value = 'W218625367'
    dispatch(app.container, select, 'change')
    dispatch(app.container, button('5 km'), 'click')
    await until(() => button('5 km').getAttribute('aria-pressed') === 'true', 'radius selected')
    dispatch(app.container, button('Áp dụng'), 'click')
    await until(() => queryOf(app.router.state.location.search).get('radius') === '5', 'radius applied')
    assert.equal(queryOf(app.router.state.location.search).get('near'), 'W218625367')
    await until(() => find(headerOf(app), node => hasClass(node, 'public-discovery-location-toggle'))[0]?.textContent === '5 km', 'catalog header mounted')
    fill(app.container, byName(headerOf(app), 'q'), 'studio')
    dispatch(app.container, find(headerOf(app), node => node.getAttribute('role') === 'search')[0], 'submit')
    await until(() => queryOf(app.router.state.location.search).get('q') === 'studio', 'keyword applied')
    assert.equal(queryOf(app.router.state.location.search).get('radius'), '5')
    await until(() => byName(headerOf(app), 'q').value === 'studio', 'keyword rendered')
    await until(() => {
      const rendered = find(app.container, node => node.getAttribute('data-rendered-search') !== null)[0]
      return rendered && queryOf(rendered.getAttribute('data-rendered-search')).get('q') === 'studio'
    }, 'keyword route rendered')
    dispatch(app.container, button('5 km'), 'click')
    await until(() => button('Đặt lại'), 'reset available')
    dispatch(app.container, button('Đặt lại'), 'click')
    await until(() => !queryOf(app.router.state.location.search).has('near'), 'nearby reset')
  } finally { window.scrollTo = originalScroll; await app.stop() }
})
test('NOTI-01/NOTI-11/LOC-01: the English header shows real unread notifications for an eligible account', async () => {
  const app = await boot('/timphong', { user: { id: 9, role: 'TENANT' }, locale: 'en' })
  try {
    const header = headerOf(app)
    assert.ok(control(header, 'Categories'))
    assert.equal(byName(header, 'q').getAttribute('placeholder'), 'Search rooms, buildings or districts in Hanoi…')
    assert.equal(linkByHref(header, '/timphong#dat-lich').textContent, 'Book a viewing')
    const bell = () => find(header, node => hasClass(node, 'notifications-toggle'))[0]
    await until(() => bell()?.getAttribute('aria-label')?.includes('1'), 'inbox count')
    dispatch(app.container, bell(), 'click')
    await until(() => header.textContent.includes('Thông báo mẫu'), 'notification showed')
    assert.ok(linkByHref(header, '/thue/thong-bao'))
  } finally { await app.stop() }
})

test('UI-21/PUB-07: an unavailable suggestions request leaves the main search and latest-room link usable', async () => {
  const app = await boot('/timphong', { rooms: () => fail(503, 'NETWORK_ERROR', 'Unavailable') })
  try {
    const header = headerOf(app)
    dispatch(app.container, byName(header, 'q'), 'click')
    await until(() => header.textContent.includes('Chưa tải được gợi ý.'), 'recoverable suggestion error')
    assert.ok(linkByHref(header, '/phong?sort=newest'))
    assert.ok(control(header, 'Tìm phòng'))
  } finally { await app.stop() }
})

test('UI-21: GPS denial keeps landmarks usable and a successful retry keeps coordinates out of the URL', async () => {
  const point = { latitude: 20.9741, longitude: 105.7762 }
  let denied = true
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition(ok, error) { if (denied) error(); else ok({ coords: point }) },
  } })
  const app = await boot()
  const button = label => find(headerOf(app), n => n.tagName === 'BUTTON' && n.textContent === label)[0]
  try {
    dispatch(app.container, button('Tất cả'), 'click')
    await until(() => button('Dùng vị trí hiện tại'), 'picker')
    dispatch(app.container, button('Dùng vị trí hiện tại'), 'click')
    await until(() => find(headerOf(app), n => n.getAttribute('role') === 'status').length, 'denial message')
    assert.ok(find(headerOf(app), n => n.tagName === 'SELECT')[0])
    denied = false
    dispatch(app.container, button('Dùng vị trí hiện tại'), 'click')
    await until(() => button('Dùng vị trí hiện tại').getAttribute('aria-pressed') === 'true', 'GPS selected')
    const ranked = find(headerOf(app), n => n.tagName === 'OL')[0]
    assert.match(ranked.textContent, /^Hà Đông/)
    dispatch(app.container, button('Áp dụng'), 'click')
    await until(() => queryOf(app.router.state.location.search).get('near') === 'gps', 'GPS filter applied')
    assert.deepEqual(app.router.state.location.state.nearbyPoint, point)
    assert.doesNotMatch(app.router.state.location.search, /20\.9741|105\.7762/)
  } finally { delete navigator.geolocation; await app.stop() }
})
