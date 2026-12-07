import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { createRequire } from 'node:module'
import { draftFirst, loadModule, fakeFetch, ok, fail, queryOf, mount, dispatch, find, until } from './public-dom.mjs'

const require = createRequire(import.meta.url)
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const { MemoryRouter } = require('react-router')
const { listAreaBuildings } = loadModule(draftFirst('src/features/public/area-buildings.ts'))
const court = { id: 17, name: 'Tòa Mộc', code: 'CG02', address: '8 Xuân Thủy', district: 'Cầu Giấy', ward: 'Dịch Vọng Hậu' }
const park = { id: 29, name: 'Tòa An', code: 'CG03', address: '14 Trần Thái Tông', district: 'Cầu Giấy', ward: 'Dịch Vọng' }

test('UI-11/BLD-05/PUB-02: reads every public room page, deduplicates buildings by id and omits a newly private building', async () => {
  const calls = fakeFetch([
    { prefix: '/public/rooms?', handler: ({ url }) => {
      const page = Number(queryOf(url).get('page'))
      return ok((page === 1 ? [17, 17] : [29, 41]).map(buildingId => ({ buildingId })), { page, limit: 2, total: 4 })
    } },
    { prefix: '/public/buildings/17', handler: () => ok(court) },
    { prefix: '/public/buildings/29', handler: () => ok(park) },
    { prefix: '/public/buildings/41', handler: () => fail(404, 'NOT_FOUND', 'Gone') },
  ])
  assert.deepEqual((await listAreaBuildings()).map(item => item.id), [29, 17])
  assert.equal(calls.filter(call => call.url.endsWith('/buildings/17')).length, 1)
})

const places = [
  ['Cầu Giấy', '0xd15bbad41df6bfab'],
  ['Đống Đa', '0x93dfe6e732ce156e'],
  ['Hoàng Mai', '0x74a16271b029dbca'],
  ['Hà Đông', '0x79cc9ee0bb4eb0e'],
  ['Thanh Xuân', '0x648fef196d014345'],
]

test('UI-11/LOC-01: all five building dialogs link to the building and rooms in both languages', async () => {
  const { AreaBuildingDialog } = loadModule(draftFirst('src/features/public/AreaBuildingDialog.tsx'))
  const { I18nProvider } = loadModule(draftFirst('src/shared/i18n'))
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } })
  for (const [index, [district]] of places.entries()) {
    const building = { ...court, id: index + 1, name: `Tòa ${district}`, district, amenities: [], rooms: [] }
    const view = locale => createElement(QueryClientProvider, { client },
      createElement(MemoryRouter, null, createElement(I18nProvider, { locale },
        createElement(AreaBuildingDialog, { building, onClose() {} }))))
    const app = await mount(view('vi'))
    try {
      const label = () => find(app.container, node => node.getAttribute('href') === `/toa/${building.id}`)[0]?.textContent
      assert.equal(label(), 'Xem tòa và phòng →')
      await app.rerender(view('en'))
      assert.equal(label(), 'View building and rooms →')
    } finally { await app.stop() }
  }
  client.clear()
})

test('UI-11/LOC-01: the selector opens the supplied Google Maps place for each building and keeps it when switching language', async () => {
  const { AreaMap } = loadModule(draftFirst('src/features/public/AreaMap.tsx'))
  const { I18nProvider } = loadModule(draftFirst('src/shared/i18n'))
  const map = locale => createElement(I18nProvider, { locale }, createElement(AreaMap))
  const app = await mount(map('vi'))
  try {
    const select = app.container.querySelector('select')
    const label = app.container.querySelector('label')
    assert.equal(label.getAttribute('for'), select.getAttribute('id'))
    assert.equal(label.textContent, 'Chọn tòa')
    assert.deepEqual(select.options.map(option => option.textContent), places.map(([name]) => name))
    assert.equal(select.options.find(option => option.selected).textContent, 'Cầu Giấy')

    for (const [name, placeId] of places) {
      if (name !== 'Cầu Giấy') {
        select.value = name
        dispatch(app.container, select, 'change')
      }
      await until(() => app.container.querySelector('iframe')?.getAttribute('src')?.includes(placeId), name)
      const [frame] = app.container.querySelectorAll('iframe')
      assert.equal(app.container.querySelectorAll('iframe').length, 1)
      const url = new URL(frame.getAttribute('src'))
      assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/embed')
      assert.equal(frame.getAttribute('title'), 'Google Maps · ' + name)
      assert.equal(frame.getAttribute('referrerpolicy'), 'strict-origin-when-cross-origin')
      assert.ok(frame.hasAttribute('allowfullscreen'))
    }

    const lastFrame = app.container.querySelector('iframe')
    await app.rerender(map('en'))
    assert.equal(label.textContent, 'Choose a building')
    assert.equal(app.container.querySelector('iframe'), lastFrame)
  } finally { await app.stop() }
})

test('UI-11/BLD-05: all five map locations remain available when the public room list is empty', async () => {
  fakeFetch([{ prefix: '/public/rooms?', handler: () => ok([], { page: 1, limit: 100, total: 0 }) }])
  const { PublicAreasPage } = loadModule(draftFirst('src/pages/public/PublicAreasPage.tsx'))
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } })
  const app = await mount(createElement(QueryClientProvider, { client },
    createElement(MemoryRouter, { initialEntries: ['/khu-vuc'] }, createElement(PublicAreasPage))))
  try {
    await until(() => app.container.textContent.includes('Hiện chưa có tòa có phòng cho thuê.'), 'empty directory')
    assert.equal(app.container.querySelector('select').options.length, 5)
    assert.equal(app.container.querySelectorAll('iframe').length, 1)
    assert.equal(app.container.querySelector('input'), null)
  } finally { await app.stop(); client.clear() }
})
