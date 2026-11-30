import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after, beforeEach } from 'node:test'
import {
  alerts, byName, dispatch, fail, fakeFetch, fill, find, loadModule, draftFirst, mount, ok, until, wait,
} from '../p2/public-dom.mjs'

// Google sign-in (D-50, AUTH-17..AUTH-20, KIT-14). Expected values come from docs/spec/10-auth.md and 30-frontend.md.
// Outside edges faked: fetch, sessionStorage, the fake DOM and Google's script (window.google.accounts.id records what
// the page asks it to draw and lets the test answer as Google would). Pages, guards, react-router, react-hook-form, zod
// and the kit run unmodified.

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

const nodeRequire = createRequire(import.meta.url)
const React = nodeRequire('react')
const h = React.createElement
const { MemoryRouter, Routes, Route, useLocation } = nodeRequire('react-router')
const { QueryClient, QueryClientProvider } = nodeRequire('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { AuthContext } = mod('app/auth-context.ts')
const guards = mod('app/guards.ts')
const { googleClientId } = mod('features/auth/googleClient.ts')
const { LoginPage } = mod('pages/public/LoginPage.tsx')
const { RegisterPage } = mod('pages/public/RegisterPage.tsx')
const { GoogleProfilePage } = mod('pages/public/GoogleProfilePage.tsx')
const { GoogleLinkCard } = mod('features/auth/GoogleLinkCard.tsx')

const store = new Map()
globalThis.window.sessionStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: k => { store.delete(k) },
}

let gis
beforeEach(() => {
  store.clear()
  globalThis.__GOOGLE_CLIENT_ID__ = 'test-client.apps.googleusercontent.com'
  gis = { config: null, rendered: [] }
  globalThis.window.google = { accounts: { id: {
    initialize: config => { gis.config = config },
    renderButton: (node, options) => { gis.rendered.push(options); node.appendChild(globalThis.document.createElement('span')) },
  } } }
})

const USER = (role, extra = {}) => ({ id: 7, role, phone: '0912345678', fullName: 'Khách Google', email: 'k@gmail.com', emailVerified: true,
  locale: 'vi', mustChangePassword: false, contactPhone: null, zaloUrl: null, facebookUrl: null, googleLinked: false, googleEmail: null, ...extra })

async function mountAt(url, page, { user = null, refreshMe = async () => null } = {}) {
  const accepted = []
  const value = {
    status: 'ready', user, logout: async () => {}, refreshMe, retry() {},
    login: async () => { throw new Error('password login not used here') },
    acceptSession: data => { accepted.push(data); return data.user },
  }
  const Where = ({ name }) => h('p', { 'data-where': name }, `${name}${useLocation().search}`)
  const app = await mount(h(QueryClientProvider, { client: new QueryClient() },
    h(AuthContext.Provider, { value },
      h(MemoryRouter, { initialEntries: [url] },
        h(Routes, null,
          h(Route, { path: '/dang-nhap', element: h(LoginPage) }),
          h(Route, { path: '/dang-ky', element: h(RegisterPage) }),
          h(Route, { path: '/hoan-tat-google', element: page === 'profile' ? h(GoogleProfilePage) : h(Where, { name: 'PROFILE' }) }),
          h(Route, { path: '/thue/tai-khoan', element: h(GoogleLinkCard) }),
          h(Route, { path: '/toi', element: h(Where, { name: 'GUEST-HOME' }) }),
          h(Route, { path: '/thue', element: h(Where, { name: 'TENANT-HOME' }) }),
          h(Route, { path: '/phong/:id', element: h(Where, { name: 'ROOM' }) }))))))
  return { ...app, accepted }
}
const where = (app, name) => find(app.container, n => n.attributes['data-where'] === name).length === 1
const text = c => find(c, () => true).map(n => n.textContent).join(' ')
const link = (c, label) => find(c, n => n.tagName === 'A' && n.textContent.trim() === label)[0]
const googleCall = calls => calls.filter(c => c.url.startsWith('/api/v1/auth/google'))
const body = call => JSON.parse(call.body)

test('D-50: the client ID comes from the build; without it there is none', () => {
  assert.equal(googleClientId(), 'test-client.apps.googleusercontent.com')
  delete globalThis.__GOOGLE_CLIENT_ID__
  assert.equal(googleClientId(), '')
})

test('AUTH-18: /hoan-tat-google is never a "next" target', () => {
  assert.equal(guards.safeNext('/hoan-tat-google'), null)
  assert.equal(guards.safeNext('/phong/4'), '/phong/4')
})

test('KIT-14, AUTH-17: /dang-nhap and the tenant entry show "hoặc" and Google\'s button; the staff entry and an unconfigured build do not', async () => {
  for (const [url, shown] of [['/dang-nhap', true], ['/dang-nhap?loi-vao=thue', true], ['/dang-nhap?loi-vao=quan-ly', false]]) {
    gis.rendered = []
    fakeFetch([{ prefix: '/public/contact', handler: () => ok(null) }])
    const app = await mountAt(url)
    await wait(30)
    assert.equal(find(app.container, n => n.attributes.class === 'auth-google').length, shown ? 1 : 0, url)
    assert.equal(gis.rendered.length, shown ? 1 : 0, url)
    if (shown) assert.deepEqual(gis.rendered[0], { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'vi' })
    await app.stop()
  }
  delete globalThis.__GOOGLE_CLIENT_ID__
  fakeFetch([{ prefix: '/public/contact', handler: () => ok(null) }])
  const app = await mountAt('/dang-nhap')
  await wait(30)
  assert.equal(find(app.container, n => n.attributes.class === 'auth-google').length, 0)
  assert.ok(!text(app.container).includes('hoặc'))
  await app.stop()
})

test('AUTH-17: a linked account logs in from the tenant entry: portal sent, session accepted, safe next kept', async () => {
  const fetches = fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/auth/google', handler: () => ok({ status: 'LOGGED_IN', accessToken: 'at', user: USER('TENANT') }) },
  ])
  const app = await mountAt('/dang-nhap?loi-vao=thue&next=%2Fphong%2F4')
  await until(() => gis.config, 'Google initialised')
  gis.config.callback({ credential: 'id-token-1' })
  await until(() => where(app, 'ROOM'), 'navigated to next')
  assert.deepEqual(body(googleCall(fetches)[0]), { idToken: 'id-token-1', portal: 'TENANT', remember: false })
  assert.equal(app.accepted.length, 1)
  await app.stop()
})

test('AUTH-18: a new Google account goes to /hoan-tat-google with the sign-up kept for 15 minutes', async () => {
  fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/auth/google', handler: () => ok({ status: 'NEEDS_PROFILE', signupToken: 'st', email: 'moi@gmail.com', fullName: 'Khách Mới' }) },
  ])
  const app = await mountAt('/dang-ky')
  await until(() => gis.config, 'Google initialised')
  assert.equal(gis.rendered[0].text, 'signup_with')
  gis.config.callback({ credential: 'id-token-2' })
  await until(() => where(app, 'PROFILE'), 'went to /hoan-tat-google')
  const saved = JSON.parse(store.get('rooms.pendingGoogle'))
  assert.deepEqual({ ...saved, expiresAt: undefined }, { signupToken: 'st', email: 'moi@gmail.com', fullName: 'Khách Mới', next: null, expiresAt: undefined })
  assert.ok(saved.expiresAt - Date.now() > 14 * 60 * 1000 && saved.expiresAt - Date.now() <= 15 * 60 * 1000)
  assert.equal(app.accepted.length, 0)
  await app.stop()
})

test('AUTH-16, AUTH-17: a Google credential refused at the tenant entry offers plain login', async () => {
  fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/auth/google', handler: () => fail(403, 'WRONG_PORTAL', 'Wrong entry') },
  ])
  const app = await mountAt('/dang-nhap?loi-vao=thue')
  try {
    await until(() => gis.config, 'Google initialised')
    gis.config.callback({ credential: 'id-token-guest' })
    await until(() => alerts(app.container).some(msg => msg.includes('Tài khoản này chưa phải là tài khoản người thuê.')), 'tenant notice')
    assert.equal(link(app.container, 'Dùng trang đăng nhập chung').attributes.href, '/dang-nhap')
    assert.equal(app.accepted.length, 0)
  } finally { await app.stop() }
})

test('AUTH-17: a Google error is shown in the form alert and the visitor stays', async () => {
  const message = 'Tài khoản quản lý không dùng đăng nhập Google. Hãy đăng nhập bằng số điện thoại và mật khẩu.'
  fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/auth/google', handler: () => fail(403, 'GOOGLE_NOT_ALLOWED', message) },
  ])
  const app = await mountAt('/dang-nhap')
  await until(() => gis.config, 'Google initialised')
  gis.config.callback({ credential: 'id-token-3' })
  await until(() => alerts(app.container).includes(message), 'error shown')
  assert.equal(app.accepted.length, 0)
  await app.stop()
})

test('AUTH-17 (owner 28/11/2026): a Gmail that already has an account shows the advice at once and nothing is kept', async () => {
  const advice = 'Gmail này đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi vào Tài khoản → Liên kết Google.'
  fakeFetch([
    { prefix: '/public/contact', handler: () => ok(null) },
    { prefix: '/auth/google', handler: () => fail(409, 'EMAIL_TAKEN', 'Email đã được dùng cho tài khoản khác', { email: advice }) },
  ])
  const app = await mountAt('/dang-ky')
  await until(() => gis.config, 'Google initialised')
  gis.config.callback({ credential: 'id-token-5' })
  await until(() => alerts(app.container).includes(advice), 'advice shown')
  assert.equal(where(app, 'PROFILE'), false)
  assert.equal(store.has('rooms.pendingGoogle'), false)
  assert.equal(app.accepted.length, 0)
  await app.stop()
})

const pending = (extra = {}) => store.set('rooms.pendingGoogle', JSON.stringify({
  signupToken: 'st', email: 'moi@gmail.com', fullName: 'Khách Mới', next: null, expiresAt: Date.now() + 600_000, ...extra }))

test('AUTH-18: "Cập nhật thông tin" shows the Google email read only, the name prefilled and asks the phone', async () => {
  pending()
  fakeFetch([])
  const app = await mountAt('/hoan-tat-google', 'profile')
  assert.ok(find(app.container, n => n.tagName === 'H1' && n.textContent === 'Cập nhật thông tin').length === 1)
  const email = find(app.container, n => n.tagName === 'INPUT' && n.value === 'moi@gmail.com')[0]
  assert.ok(email && email.readOnly !== false && email.hasAttribute('readonly'))
  assert.equal(byName(app.container, 'fullName').value, 'Khách Mới')
  dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
  await until(() => text(app.container).includes('Số điện thoại không hợp lệ'), 'phone required')
  await app.stop()
})

test('AUTH-18: finishing logs in, clears the sign-up and goes to the guest home', async () => {
  pending()
  const fetches = fakeFetch([{ prefix: '/auth/google/complete', handler: () => ok({ accessToken: 'at', user: USER('GUEST') }) }])
  const app = await mountAt('/hoan-tat-google', 'profile')
  fill(app.container, byName(app.container, 'phone'), ' 0912345678 ')
  dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
  await until(() => where(app, 'GUEST-HOME'), 'guest home')
  assert.deepEqual(body(fetches.find(c => c.url.startsWith('/api/v1/auth/google/complete'))),
    { signupToken: 'st', phone: '0912345678', fullName: 'Khách Mới' })
  assert.equal(store.has('rooms.pendingGoogle'), false)
  await app.stop()
})

test('AUTH-18 / D-51: PHONE_TAKEN offers two ways; both drop the sign-up and open login for /toi/tai-khoan with the phone filled in', async () => {
  const hint = 'Số điện thoại đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi bấm "Liên kết Google"'
  for (const label of ['Đăng nhập tài khoản này để liên kết Google', 'Đăng nhập để xóa tài khoản này']) {
    store.clear(); pending()
    fakeFetch([
      { prefix: '/auth/google/complete', handler: () => fail(409, 'PHONE_TAKEN', 'Số điện thoại đã được sử dụng', { phone: hint }) },
      { prefix: '/public/contact', handler: () => ok(null) },
    ])
    const app = await mountAt('/hoan-tat-google', 'profile')
    fill(app.container, byName(app.container, 'phone'), '0900000004')
    dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
    await until(() => text(app.container).includes(hint), 'phone hint')
    assert.equal(link(app.container, 'Đăng nhập'), undefined)
    dispatch(app.container, find(app.container, n => n.tagName === 'BUTTON' && n.textContent.trim() === label)[0], 'click')
    await until(() => find(app.container, n => n.attributes.id === 'login-title').length === 1, 'login page')
    assert.equal(store.has('rooms.pendingGoogle'), false, label)
    assert.equal(byName(app.container, 'phone').value, '0900000004', label)
    assert.equal(link(app.container, 'Đăng ký').attributes.href, '/dang-ky?next=%2Ftoi%2Ftai-khoan', label) // next kept
    await app.stop()
  }
})

test('AUTH-18: EMAIL_TAKEN keeps the single "Đăng nhập" link and no D-51 buttons', async () => {
  pending()
  fakeFetch([{ prefix: '/auth/google/complete', handler: () => fail(409, 'EMAIL_TAKEN', 'Email đã được dùng cho tài khoản khác', { email: 'Email này đã có tài khoản.' }) }])
  const app = await mountAt('/hoan-tat-google', 'profile')
  fill(app.container, byName(app.container, 'phone'), '0912345678')
  dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
  await until(() => text(app.container).includes('Email này đã có tài khoản.'), 'email hint')
  assert.equal(link(app.container, 'Đăng nhập').attributes.href, '/dang-nhap')
  assert.equal(find(app.container, n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Đăng nhập để xóa tài khoản này').length, 0)
  await app.stop()
})

test('AUTH-18: no sign-up, an old one, or GOOGLE_TOKEN_INVALID -> "đã hết hạn" with a way back to log in', async () => {
  for (const setup of [() => {}, () => pending({ expiresAt: Date.now() - 1 })]) {
    store.clear(); setup()
    fakeFetch([])
    const app = await mountAt('/hoan-tat-google', 'profile')
    assert.ok(text(app.container).includes('Phiên đăng nhập Google đã hết hạn, vui lòng thử lại.'))
    assert.equal(link(app.container, 'Quay lại đăng nhập').attributes.href, '/dang-nhap')
    await app.stop()
  }
  pending()
  fakeFetch([{ prefix: '/auth/google/complete', handler: () => fail(401, 'GOOGLE_TOKEN_INVALID', 'Không xác minh được tài khoản Google. Vui lòng thử lại.') }])
  const app = await mountAt('/hoan-tat-google', 'profile')
  fill(app.container, byName(app.container, 'phone'), '0912345678')
  dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
  await until(() => text(app.container).includes('Phiên đăng nhập Google đã hết hạn'), 'expired after the API refused')
  assert.equal(store.has('rooms.pendingGoogle'), false)
  await app.stop()
})

test('AUTH-20: a tenant links Google from the account card, then the card refreshes', async () => {
  let refreshed = 0
  const fetches = fakeFetch([{ prefix: '/auth/me/google/link', handler: () => ok(USER('TENANT', { googleLinked: true, googleEmail: 'an@gmail.com' })) }])
  const app = await mountAt('/thue/tai-khoan', null, { user: USER('TENANT'), refreshMe: async () => { refreshed++; return null } })
  assert.ok(text(app.container).includes('Chưa liên kết. Liên kết để đăng nhập nhanh bằng Google.'))
  await until(() => gis.config, 'Google initialised')
  assert.equal(gis.rendered[0].text, 'continue_with')
  gis.config.callback({ credential: 'id-token-4' })
  await until(() => refreshed === 1, 'me refreshed')
  assert.deepEqual(body(fetches.find(c => c.url === '/api/v1/auth/me/google/link')), { idToken: 'id-token-4' })
  await app.stop()
})

test('AUTH-20 / D-51: a password account sees its Google email; unlinking needs no password and refreshes the account', async () => {
  const fetches = fakeFetch([{ prefix: '/auth/me/google/unlink', handler: () => ok(USER('TENANT')) }])
  let refreshed = 0
  const app = await mountAt('/thue/tai-khoan', null, { user: USER('TENANT', { googleLinked: true, googleEmail: 'an@gmail.com', hasPassword: true }), refreshMe: async () => { refreshed++ } })
  assert.ok(text(app.container).includes('Đã liên kết Google.'))
  assert.ok(text(app.container).includes('an@gmail.com'))
  dispatch(app.container, find(app.container, n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Bỏ liên kết')[0], 'click')
  await until(() => refreshed === 1, 'account refreshed')
  assert.equal(fetches.filter(c => c.url.endsWith('/auth/me/google/unlink')).length, 1)
  assert.ok(!text(app.container).includes('mật khẩu'))
  assert.equal(link(app.container, 'Quên mật khẩu?'), undefined)
  await app.stop()
})

test('D-51 (owner 28/11/2026): an account made through Google does not see the card while linked; once unlinked it can link again', async () => {
  for (const [linked, shown] of [[true, false], [false, true]]) {
    fakeFetch([])
    const app = await mountAt('/thue/tai-khoan', null, { user: USER('GUEST', { googleLinked: linked, googleEmail: linked ? 'k@gmail.com' : null, hasPassword: false }) })
    assert.equal(text(app.container).includes('Liên kết Google'), shown, `linked=${linked}`)
    await app.stop()
  }
})

test('AUTH-20: staff never see the card', async () => {
  fakeFetch([])
  const app = await mountAt('/thue/tai-khoan', null, { user: USER('MANAGER') })
  assert.ok(!text(app.container).includes('Liên kết Google'))
  await app.stop()
})
