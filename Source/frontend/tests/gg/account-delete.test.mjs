import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import {
  buttonByText, byName, dispatch, fail, fakeFetch, fill, find, loadModule, draftFirst, mount, ok, until,
} from '../p2/public-dom.mjs'

// AUTH-22, D-51 (owner 28/11/2026). Expected values come from docs/spec/10-auth.md AUTH-22, 30-frontend.md (/toi/tai-khoan
// "Xóa tài khoản" card, logout to "/" with "Tài khoản đã được xóa") and the GG-2 plan §3 i18n table.
// Outside edges faked: fetch and the fake DOM. The card, the kit dialog, react-router and the home page wrapper run unmodified.

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

const nodeRequire = createRequire(import.meta.url)
const React = nodeRequire('react')
const h = React.createElement
const { MemoryRouter, Routes, Route } = nodeRequire('react-router')
const { QueryClient, QueryClientProvider } = nodeRequire('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { AuthContext } = mod('app/auth-context.ts')
const { I18nProvider } = mod('shared/i18n/index.ts')
const { DeleteAccountCard } = mod('features/auth/DeleteAccountCard.tsx')
const { PublicHomePage } = mod('pages/public/PublicHomePage.tsx')

const PHONE = '0912345678'
const USER = (role, extra = {}) => ({ id: 7, role, phone: PHONE, fullName: 'Khách Google', email: 'k@gmail.com', emailVerified: true,
  locale: 'vi', mustChangePassword: false, contactPhone: null, zaloUrl: null, facebookUrl: null, googleLinked: true,
  googleEmail: 'k@gmail.com', hasPassword: false, ...extra })

async function mountCard(user, lang) {
  let loggedOut = 0
  const value = {
    status: 'ready', user, logout: async () => { loggedOut++ }, refreshMe: async () => user, retry() {},
    login: async () => { throw new Error('not used') }, acceptSession: data => data.user,
  }
  const tree = h(QueryClientProvider, { client: new QueryClient() },
    h(AuthContext.Provider, { value },
      h(MemoryRouter, { initialEntries: ['/toi/tai-khoan'] },
        h(Routes, null,
          h(Route, { path: '/toi/tai-khoan', element: h(DeleteAccountCard) }),
          h(Route, { path: '/', element: h(PublicHomePage) })))))
  const app = await mount(lang ? h(I18nProvider, { locale: lang }, tree) : tree)
  return { ...app, loggedOut: () => loggedOut }
}
const text = c => find(c, () => true).map(n => n.textContent).join(' ')
const deletes = fetches => fetches.filter(c => c.url === '/api/v1/auth/me/delete')
async function openDialog(app, action = 'Xóa tài khoản') {
  dispatch(app.container, buttonByText(app.container, action), 'click')
  await until(() => find(app.container, n => n.attributes.role === 'dialog').length === 1, 'dialog')
}

test('AUTH-22: only a GUEST sees the "Xóa tài khoản" card', async () => {
  for (const [role, shown] of [['GUEST', true], ['TENANT', false], ['MANAGER', false], ['BOSS', false]]) {
    fakeFetch([])
    const app = await mountCard(USER(role))
    assert.equal(find(app.container, n => n.attributes.id === 'account-delete-title').length, shown ? 1 : 0, role)
    await app.stop()
  }
})

test('AUTH-22: the dialog names the phone; a wrong phone is refused on the page and nothing is sent', async () => {
  const fetches = fakeFetch([])
  const app = await mountCard(USER('GUEST'))
  await openDialog(app)
  assert.ok(text(app.container).includes('Xóa tài khoản vĩnh viễn?'))
  assert.ok(text(app.container).includes(`Gõ đúng số điện thoại ${PHONE} để xác nhận. Không thể hoàn tác.`))
  fill(app.container, byName(app.container, 'confirmPhone'), '0912345670')
  dispatch(app.container, buttonByText(app.container, 'Xóa vĩnh viễn'), 'click')
  await until(() => text(app.container).includes('Số điện thoại không đúng'), 'mismatch')
  assert.equal(deletes(fetches).length, 0)
  assert.equal(app.loggedOut(), 0)
  await app.stop()
})

test('AUTH-22: the right phone (trimmed) deletes once, signs out and lands on "/" with the notice', async () => {
  const fetches = fakeFetch([{ prefix: '/auth/me/delete', handler: () => ok(null) }])
  const app = await mountCard(USER('GUEST'))
  await openDialog(app)
  fill(app.container, byName(app.container, 'confirmPhone'), ` ${PHONE} `)
  dispatch(app.container, buttonByText(app.container, 'Xóa vĩnh viễn'), 'click')
  await until(() => app.loggedOut() === 1, 'signed out')
  assert.equal(deletes(fetches).length, 1)
  assert.equal(deletes(fetches)[0].method, 'POST')
  assert.deepEqual(JSON.parse(deletes(fetches)[0].body), { phone: PHONE })
  await until(() => text(app.container).includes('Tài khoản đã được xóa.'), 'notice on the home page')
  assert.ok(find(app.container, n => n.attributes.id === 'public-home-title').length === 1)
  await app.stop()
})

test('AUTH-22: an API refusal stays in the dialog (field words under the phone, others as a form error); no sign-out', async () => {
  for (const [reply, words] of [
    [() => fail(400, 'VALIDATION_FAILED', 'Dữ liệu không hợp lệ', { phone: 'Số điện thoại không đúng' }), 'Số điện thoại không đúng'],
    [() => fail(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'), 'Bạn không có quyền thực hiện thao tác này'],
  ]) {
    fakeFetch([{ prefix: '/auth/me/delete', handler: reply }])
    const app = await mountCard(USER('GUEST'))
    await openDialog(app)
    fill(app.container, byName(app.container, 'confirmPhone'), PHONE)
    dispatch(app.container, buttonByText(app.container, 'Xóa vĩnh viễn'), 'click')
    await until(() => text(app.container).includes(words), words)
    assert.equal(find(app.container, n => n.attributes.role === 'dialog').length, 1)
    assert.equal(app.loggedOut(), 0)
    await app.stop()
  }
})

test('AUTH-22: "Hủy" closes the dialog without a call', async () => {
  const fetches = fakeFetch([])
  const app = await mountCard(USER('GUEST'))
  await openDialog(app)
  dispatch(app.container, buttonByText(app.container, 'Hủy'), 'click')
  await until(() => find(app.container, n => n.attributes.role === 'dialog').length === 0, 'closed')
  assert.equal(deletes(fetches).length, 0)
  await app.stop()
})

test('LOC-01: the card and dialog speak English', async () => {
  fakeFetch([])
  const app = await mountCard(USER('GUEST'), 'en')
  assert.ok(text(app.container).includes('Deleting your account removes your personal details and cannot be undone.'))
  await openDialog(app, 'Delete account')
  assert.ok(text(app.container).includes(`Type the phone number ${PHONE} to confirm. This cannot be undone.`))
  fill(app.container, byName(app.container, 'confirmPhone'), '0000000000')
  dispatch(app.container, buttonByText(app.container, 'Delete permanently'), 'click')
  await until(() => text(app.container).includes('The phone number does not match'), 'english mismatch')
  await app.stop()
})
