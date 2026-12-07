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
const { createMemoryRouter, RouterProvider } = require('react-router')
const sampleRoom = { id: 603, code: '603', district: 'Hoàng Mai', buildingCode: 'HM01', buildingName: 'Tòa Hoàng Mai', price: 3_700_000 }
const headerOf = app => find(app.container, node => node.getAttribute('class') === 'public-discovery-header')[0]
const linkByHref = (root, href) => find(root, node => node.tagName === 'A' && node.getAttribute('href') === href)[0]
const control = (root, label) => find(root, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === label)[0]
const heading = (root, title) => find(root, node => node.tagName === 'H2' && node.textContent === title)[0]
const hasClass = (node, name) => node.getAttribute('class')?.split(' ').includes(name)

async function boot(path = '/timphong', { user = null, locale = 'vi', rooms } = {}) {
  const calls = fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/public/rooms?', handler: rooms ?? (() => ok([sampleRoom], { page: 1, limit: 4, total: 1 })) },
    { prefix: '/me/notifications?', handler: () => ok([{ id: 1, title: 'Thông báo mẫu', createdAt: '2026-12-07T06:00:00Z' }],
      { page: 1, limit: 10, total: 1, unreadCount: 1 }) },
  ])
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  const router = createMemoryRouter([{ element: h(PublicLayout), children: [{ path: '*', element: h('div', null) }] }], { initialEntries: [path] })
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
      ['/phong', '/khu-vuc', '/dich-vu', '/timphong#mo-hinh-3d', '/timphong#quy-trinh-thue', '/lien-he'])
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

test('UI-21/PUB-07: district and keyword submissions open the catalog, and suggestions use both filters', async () => {
  const app = await boot()
  const originalScroll = window.scrollTo
  window.scrollTo = () => {}
  try {
    const hanoi = find(headerOf(app), node => node.tagName === 'BUTTON' && node.textContent === 'Hà Nội')[0]
    dispatch(app.container, hanoi, 'click')
    const districtHref = '/phong?' + new URLSearchParams({ district: 'Hoàng Mai' })
    await until(() => !find(headerOf(app), node => hasClass(node, 'public-discovery-locations'))[0].hasAttribute('hidden'), 'districts opened')
    dispatch(app.container, linkByHref(headerOf(app), districtHref), 'click')
    await until(() => app.router.state.location.pathname === '/phong', 'catalog opened')
    assert.equal(queryOf(app.router.state.location.search).get('district'), 'Hoàng Mai')
    await until(() => find(headerOf(app), node => hasClass(node, 'public-discovery-location-toggle'))[0].textContent === 'Hoàng Mai', 'district displayed')

    const input = byName(headerOf(app), 'q')
    fill(app.container, input, '  tòa Hoàng Mai  ')
    await until(() => app.calls.some(call => queryOf(call.url).get('q') === 'tòa Hoàng Mai'), 'keyword suggestion')
    const request = app.calls.find(call => queryOf(call.url).get('q') === 'tòa Hoàng Mai')
    assert.equal(queryOf(request.url).get('district'), 'Hoàng Mai')
    assert.equal(queryOf(request.url).get('limit'), '4')

    const form = find(headerOf(app), node => node.getAttribute('role') === 'search')[0]
    dispatch(app.container, form, 'submit')
    await until(() => queryOf(app.router.state.location.search).get('q') === 'tòa Hoàng Mai', 'catalog keyword')
    assert.equal(queryOf(app.router.state.location.search).get('district'), 'Hoàng Mai')
    await until(() => byName(headerOf(app), 'q').value === 'tòa Hoàng Mai', 'catalog keyword displayed')
    assert.equal(heading(headerOf(app), 'Kết quả tìm kiếm'), undefined)
    dispatch(app.container, linkByHref(headerOf(app), '/phong?saved=1'), 'click')
    await until(() => app.router.state.location.search === '?saved=1', 'saved rooms')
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
