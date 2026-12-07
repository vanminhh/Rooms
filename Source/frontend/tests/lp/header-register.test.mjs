import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import { mount, loadModule, draftFirst, find, dispatch, until, fakeFetch, ok } from '../p2/public-dom.mjs'

// KIT-17 (owner 01/12/2026): the corner account button opens a menu with "Đăng nhập" and "Đăng ký" for every visitor
// (replaces the UI-11 corner link of 21/11/2026); the sign-up page's existing-account link opens plain login (owner 30/11/2026).
// Outside edges faked: fetch, localStorage, the fake DOM. PublicLayout, RegisterPage, EntryScreen, react-router and the kit run unmodified.

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })
const require = createRequire(import.meta.url)
const React = require('react')
const h = React.createElement
const { MemoryRouter, Routes, Route, useLocation } = require('react-router')
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { PublicLayout } = mod('layouts/PublicLayout.tsx')
const { RegisterPage } = mod('pages/public/RegisterPage.tsx')
const { AuthContext } = mod('app/auth-context.ts')

const store = new Map()
globalThis.window.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const storage = (initial) => {
  store.clear()
  if (initial) store.set('rooms.entryChoice', initial)
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
}
const dialogs = app => find(app.container, n => n.attributes.role === 'dialog')
const button = (app, label) => find(dialogs(app)[0] ?? app.container, n => n.tagName === 'BUTTON' && n.textContent === label)[0]
const anchors = (app, label) => find(app.container, n => n.tagName === 'A' && n.textContent.trim() === label)
const Where = () => h('p', { 'data-path': true }, useLocation().pathname)

async function boot(path, user = null) {
  fakeFetch([{ prefix: '/public/contact', handler: () => ok(null) }])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const app = await mount(h(QueryClientProvider, { client },
    h(AuthContext.Provider, { value: { status: 'ready', user } },
      h(MemoryRouter, { initialEntries: [path] }, h(Routes, null,
        h(Route, { element: h(PublicLayout) },
          h(Route, { path: '/dang-ky', element: h(RegisterPage) }),
          h(Route, { path: '*', element: h(Where) })))))))
  return { ...app, stop: async () => { await app.stop(); client.clear() } }
}
const menuList = app => find(app.container, n => n.attributes.class === 'rooms-account-menu-list')[0]
const menuToggle = app => find(app.container, n => n.attributes.class === 'rooms-account-menu-toggle')[0]
const menuLinks = app => find(menuList(app), n => n.tagName === 'A').map(a => [a.textContent.trim(), a.attributes.href])
const cornerHrefs = (app, label) => find(menuList(app), n => n.tagName === 'A' && n.textContent.trim() === label).map(a => a.attributes.href)
const portalLinks = [['Người thuê', '/thue'], ['Quản lý tòa', '/ql']]

test('KIT-17: the account button opens on click (not before), closes on Escape with focus back on the button, and closes after a menu link', async () => {
  storage()
  const app = await boot('/phong')
  try {
    const toggle = menuToggle(app)
    assert.equal(toggle.attributes.type, 'button')
    assert.equal(toggle.textContent, 'Tài khoản', 'accessible name from the visually hidden label')
    assert.equal(toggle.attributes['aria-expanded'], 'false')
    assert.ok(menuList(app).hasAttribute('hidden'), 'closed until clicked')
    assert.equal(toggle.attributes['aria-controls'], menuList(app).attributes.id)
    dispatch(app.container, toggle, 'click')
    await until(() => toggle.attributes['aria-expanded'] === 'true', 'opens on click')
    assert.ok(!menuList(app).hasAttribute('hidden'))
    const [login] = find(menuList(app), n => n.tagName === 'A')
    dispatch(app.container, login, 'keydown', { key: 'Escape' })
    await until(() => toggle.attributes['aria-expanded'] === 'false', 'Escape closes')
    assert.equal(globalThis.document.activeElement, toggle, 'focus returns to the button')
    dispatch(app.container, toggle, 'click')
    await until(() => toggle.attributes['aria-expanded'] === 'true', 'opens again')
    dispatch(app.container, find(menuList(app), n => n.tagName === 'A')[1], 'click')
    await until(() => toggle.attributes['aria-expanded'] === 'false', 'a link click closes')
  } finally { await app.stop() }
})

test('UI-11: the button changes at once when the visitor picks "Tìm phòng" on the entry screen', async () => {
  storage()
  const app = await boot('/')
  try {
    assert.equal(dialogs(app).length, 1)
    dispatch(app.container, button(app, 'Tìm phòng'), 'click')
    await until(() => dialogs(app).length === 0, 'entry closes')
    assert.ok(cornerHrefs(app, 'Đăng ký').includes('/dang-ky'))
  } finally { await app.stop() }
})

test('KIT-17: signed out, the account menu offers "Đăng nhập" and "Đăng ký" whatever the entry choice', async () => {
  for (const choice of [undefined, '/', '/thue', '/ql']) {
    storage(choice)
    const app = await boot('/phong')
    try {
      assert.deepEqual(menuLinks(app), [['Đăng nhập', '/dang-nhap'], ['Đăng ký', '/dang-ky'], ...portalLinks], String(choice))
    } finally { await app.stop() }
  }
})

test('UI-11/KIT-17: a signed-in visitor sees "Trang của tôi", "Tài khoản của tôi" and "Đăng xuất", not "Đăng ký"', async () => {
  storage('/')
  const app = await boot('/phong', { id: 9, role: 'GUEST', mustChangePassword: false })
  try {
    assert.deepEqual(menuLinks(app), [['Trang của tôi', '/toi'], ['Tài khoản của tôi', '/toi/tai-khoan'], ...portalLinks])
    assert.ok(find(menuList(app), n => n.tagName === 'BUTTON' && n.textContent === 'Đăng xuất')[0])
    assert.equal(anchors(app, 'Đăng ký').length, 0)
  } finally { await app.stop() }
})

test('UI-11 (owner 29/11/2026): the entry screen has no "Khách đã có tài khoản? Đăng nhập" line', async () => {
  storage()
  const app = await boot('/')
  try {
    assert.equal(dialogs(app).length, 1)
    assert.equal(button(app, 'Khách đã có tài khoản? Đăng nhập'), undefined)
  } finally { await app.stop() }
})

test('UI-11: the entire existing-account prompt opens plain login from sign-up', async () => {
  storage('/')
  const app = await boot('/dang-ky')
  try {
    assert.equal(dialogs(app).length, 0)
    const [link] = anchors(app, 'Đã có tài khoản? Đăng nhập')
    assert.equal(link.attributes.href, '/dang-nhap')
    dispatch(app.container, link, 'click')
    await until(() => find(app.container, n => n.attributes['data-path'])[0]?.textContent === '/dang-nhap', 'plain login opens')
    assert.equal(dialogs(app).length, 0)
  } finally { await app.stop() }
})
