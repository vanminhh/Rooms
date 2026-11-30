import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after, beforeEach } from 'node:test'
import {
  buttonByText, byName, dispatch, fail, fakeFetch, fill, find, loadModule, draftFirst, mount, ok, until, wait,
} from '../p2/public-dom.mjs'

// D-51, AUTH-21, AUTH-20 (owner 28/11/2026). Expected values come from docs/spec/10-auth.md (AUTH-21), 30-frontend.md
// (/dang-nhap-ma, /dang-nhap, /toi/tai-khoan, /thue/tai-khoan) and the GG-2 plan §3 i18n table.
// Outside edges faked: fetch and the fake DOM. Pages, guards, react-router, react-hook-form, zod and the kit run unmodified.

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

const nodeRequire = createRequire(import.meta.url)
const React = nodeRequire('react')
const h = React.createElement
const { MemoryRouter, Routes, Route, useLocation } = nodeRequire('react-router')
const { QueryClient, QueryClientProvider } = nodeRequire('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { AuthContext } = mod('app/auth-context.ts')
const guards = mod('app/guards.ts')
const { I18nProvider } = mod('shared/i18n/index.ts')
const { LoginPage } = mod('pages/public/LoginPage.tsx')
const { LoginCodePage } = mod('pages/public/LoginCodePage.tsx')
const { GuestAccountPage } = mod('pages/guest/GuestAccountPage.tsx')
const { TenantAccountPage } = mod('pages/tenant/TenantAccountPage.tsx')

// The fake window has no timers; the resend countdown needs them.
globalThis.window.setInterval = globalThis.setInterval
globalThis.window.clearInterval = globalThis.clearInterval

beforeEach(() => { delete globalThis.__GOOGLE_CLIENT_ID__ })

const PHONE = '0912345678'
const USER = (role, extra = {}) => ({ id: 7, role, phone: PHONE, fullName: 'Khách Google', email: 'k@gmail.com', emailVerified: true,
  locale: 'vi', mustChangePassword: false, contactPhone: null, zaloUrl: null, facebookUrl: null, googleLinked: true,
  googleEmail: 'k@gmail.com', hasPassword: false, ...extra })
const SENT = 'Nếu số điện thoại này đăng nhập bằng Google, mã 6 số đã được gửi tới Gmail của tài khoản.'

async function mountAt(url, { user = null, state, lang } = {}) {
  const accepted = []
  const value = {
    status: 'ready', user, logout: async () => {}, refreshMe: async () => null, retry() {},
    login: async () => { throw new Error('password login not used here') },
    acceptSession: data => { accepted.push(data); return data.user },
  }
  const Where = ({ name }) => {
    const location = useLocation()
    return h('p', { 'data-where': name, 'data-state': JSON.stringify(location.state ?? null) }, `${name}${location.search}`)
  }
  const tree = h(QueryClientProvider, { client: new QueryClient() },
    h(AuthContext.Provider, { value },
      h(MemoryRouter, { initialEntries: [state ? { pathname: url.split('?')[0], search: url.includes('?') ? '?' + url.split('?')[1] : '', state } : url] },
        h(Routes, null,
          h(Route, { path: '/dang-nhap', element: h(LoginPage) }),
          h(Route, { path: '/dang-nhap-ma', element: url.startsWith('/dang-nhap-ma') ? h(LoginCodePage) : h(Where, { name: 'CODE' }) }),
          h(Route, { path: '/toi/tai-khoan', element: h(GuestAccountPage) }),
          h(Route, { path: '/thue/tai-khoan', element: h(TenantAccountPage) }),
          h(Route, { path: '/toi', element: h(Where, { name: 'GUEST-HOME' }) }),
          h(Route, { path: '/thue', element: h(Where, { name: 'TENANT-HOME' }) }),
          h(Route, { path: '/phong/:id', element: h(Where, { name: 'ROOM' }) })))))
  const app = await mount(lang ? h(I18nProvider, { locale: lang }, tree) : tree)
  return { ...app, accepted }
}
const text = c => find(c, () => true).map(n => n.textContent).join(' ')
const where = (app, name) => find(app.container, n => n.attributes['data-where'] === name)[0]
const link = (c, label) => find(c, n => n.tagName === 'A' && n.textContent.trim() === label)[0]
const submit = app => dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
const calls = (fetches, path) => fetches.filter(c => c.url === `/api/v1${path}`)
const body = call => JSON.parse(call.body)

async function askCode(app) {
  fill(app.container, byName(app.container, 'phone'), `  ${PHONE} `)
  submit(app)
  await until(() => text(app.container).includes(SENT), 'neutral reply')
}

test('AUTH-21: /dang-nhap-ma is never a "next" target', () => {
  assert.equal(guards.safeNext('/dang-nhap-ma'), null)
  assert.equal(guards.safeNext('/dang-nhap-ma?next=%2Fphong%2F4'), null)
})

test('AUTH-21: /dang-nhap links to /dang-nhap-ma keeping next and the tenant entry, with the typed phone; the staff entry has no link', async () => {
  for (const [url, shown] of [['/dang-nhap', true], ['/dang-nhap?loi-vao=thue&next=%2Fphong%2F4', true], ['/dang-nhap?loi-vao=quan-ly', false]]) {
    fakeFetch([{ prefix: '/public/contact', handler: () => ok(null) }])
    const app = await mountAt(url)
    await wait(20)
    const a = link(app.container, 'Đăng nhập bằng mã qua email')
    assert.equal(!!a, shown, url)
    if (shown) assert.equal(a.attributes.href, url.replace('/dang-nhap', '/dang-nhap-ma'))
    if (url.includes('thue')) {
      fill(app.container, byName(app.container, 'phone'), PHONE)
      dispatch(app.container, a, 'click')
      await until(() => where(app, 'CODE'), 'moved to the code page')
      assert.equal(where(app, 'CODE').textContent, 'CODE?loi-vao=thue&next=%2Fphong%2F4')
      assert.deepEqual(JSON.parse(where(app, 'CODE').attributes['data-state']), { phone: PHONE })
    }
    await app.stop()
  }
})

test('D-51: /dang-nhap fills the phone handed over by another page', async () => {
  fakeFetch([{ prefix: '/public/contact', handler: () => ok(null) }])
  const app = await mountAt('/dang-nhap', { state: { phone: '0900000004' } })
  assert.equal(byName(app.container, 'phone').value, '0900000004')
  await app.stop()
})

test('AUTH-21: step 1 sends the trimmed phone and the entry, then always shows the same neutral reply', async () => {
  const fetches = fakeFetch([{ prefix: '/auth/login-code', handler: () => ok(null) }])
  const app = await mountAt('/dang-nhap-ma?loi-vao=thue')
  assert.ok(text(app.container).includes('Đăng nhập bằng mã'))
  assert.ok(text(app.container).includes('Nhập số điện thoại của tài khoản, mã 6 số sẽ được gửi tới Gmail của tài khoản đó.'))
  await askCode(app)
  assert.deepEqual(body(calls(fetches, '/auth/login-code')[0]), { phone: PHONE, portal: 'TENANT' })
  assert.ok(byName(app.container, 'code'))
  assert.ok(buttonByText(app.container, 'Gửi lại mã (60s)') || buttonByText(app.container, 'Gửi lại mã (59s)'))
  await app.stop()
})

test('AUTH-21: a bad phone is refused on the page and nothing is sent', async () => {
  const fetches = fakeFetch([])
  const app = await mountAt('/dang-nhap-ma')
  fill(app.container, byName(app.container, 'phone'), '09123')
  submit(app)
  await until(() => text(app.container).includes('Số điện thoại không hợp lệ'), 'phone error')
  assert.equal(calls(fetches, '/auth/login-code').length, 0)
  await app.stop()
})

test('AUTH-21: a wrong code shows the API words under the code field and stays on the page', async () => {
  fakeFetch([
    { prefix: '/auth/login-code/verify', handler: () => fail(400, 'OTP_INVALID', 'Mã xác minh không đúng hoặc đã hết hạn') },
    { prefix: '/auth/login-code', handler: () => ok(null) },
  ])
  const app = await mountAt('/dang-nhap-ma')
  await askCode(app)
  fill(app.container, byName(app.container, 'code'), '123456')
  submit(app)
  await until(() => text(app.container).includes('Mã xác minh không đúng hoặc đã hết hạn'), 'code error')
  assert.equal(byName(app.container, 'code').attributes['aria-invalid'], 'true')
  assert.equal(app.accepted.length, 0)
  await app.stop()
})

test('AUTH-16, AUTH-21: a verified code refused at the tenant entry offers plain login', async () => {
  fakeFetch([
    { prefix: '/auth/login-code/verify', handler: () => fail(403, 'WRONG_PORTAL', 'Wrong entry') },
    { prefix: '/auth/login-code', handler: () => ok(null) },
  ])
  const app = await mountAt('/dang-nhap-ma?loi-vao=thue')
  try {
    await askCode(app)
    fill(app.container, byName(app.container, 'code'), '123456')
    submit(app)
    await until(() => text(app.container).includes('Tài khoản này chưa phải là tài khoản người thuê.'), 'tenant notice')
    assert.equal(link(app.container, 'Dùng trang đăng nhập chung').attributes.href, '/dang-nhap')
    assert.equal(app.accepted.length, 0)
  } finally { await app.stop() }
})

test('AUTH-21: the right code opens the session and goes to the safe next, or to the role home', async () => {
  for (const [url, role, target, portal] of [['/dang-nhap-ma?next=%2Fphong%2F4', 'GUEST', 'ROOM', undefined], ['/dang-nhap-ma?loi-vao=thue', 'TENANT', 'TENANT-HOME', 'TENANT']]) {
    const fetches = fakeFetch([
      { prefix: '/auth/login-code/verify', handler: () => ok({ accessToken: 'at', user: USER(role) }) },
      { prefix: '/auth/login-code', handler: () => ok(null) },
    ])
    const app = await mountAt(url)
    await askCode(app)
    fill(app.container, byName(app.container, 'code'), '654321')
    submit(app)
    await until(() => where(app, target), `went to ${target}`)
    assert.deepEqual(body(calls(fetches, '/auth/login-code/verify')[0]), { phone: PHONE, code: '654321', remember: false, ...(portal ? { portal } : {}) })
    assert.equal(app.accepted.length, 1)
    await app.stop()
  }
})

test('AUTH-21: "Đổi số điện thoại" goes back to step 1', async () => {
  fakeFetch([{ prefix: '/auth/login-code', handler: () => ok(null) }])
  const app = await mountAt('/dang-nhap-ma')
  await askCode(app)
  dispatch(app.container, buttonByText(app.container, 'Đổi số điện thoại'), 'click')
  await until(() => byName(app.container, 'phone'), 'phone step')
  assert.equal(byName(app.container, 'code'), undefined)
  await app.stop()
})

test('LOC-01: /dang-nhap-ma speaks English', async () => {
  fakeFetch([{ prefix: '/auth/login-code', handler: () => ok(null) }])
  const app = await mountAt('/dang-nhap-ma', { lang: 'en' })
  assert.ok(text(app.container).includes('Sign in with a code'))
  fill(app.container, byName(app.container, 'phone'), PHONE)
  submit(app)
  await until(() => text(app.container).includes("If this phone number signs in with Google, a 6-digit code has been sent to the account's Gmail."), 'english reply')
  await app.stop()
})

test('D-51: no "Đổi mật khẩu" card without a password, on both account pages; with a password it is there', async () => {
  for (const [url, role] of [['/toi/tai-khoan', 'GUEST'], ['/thue/tai-khoan', 'TENANT']]) {
    for (const hasPassword of [false, true]) {
      fakeFetch([])
      const app = await mountAt(url, { user: USER(role, { hasPassword }) })
      assert.equal(find(app.container, n => n.attributes.id === 'account-password-title').length, hasPassword ? 1 : 0, `${url} ${hasPassword}`)
      await app.stop()
    }
  }
})
