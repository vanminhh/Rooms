import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import { alerts, buttonByText, byName, check, dispatch, draftFirst, fail, fakeFetch, fill, find, loadModule, mount, ok, queryOf, until } from '../p2/public-dom.mjs'

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })
const require = createRequire(import.meta.url)
const h = require('react').createElement
const { MemoryRouter, Route, Routes } = require('react-router')
const { QueryClient, QueryClientProvider, onlineManager } = require('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { StaffLayout } = mod('layouts/StaffLayout.tsx')
const { StaffChatInboxPage } = mod('pages/staff/StaffChatInboxPage.tsx')
const { AuthContext } = mod('app/auth-context.ts')
const { I18nProvider } = mod('shared/i18n/index.ts')
const { setAccessToken } = mod('shared/api.ts')

const PATH = '/staff/chat/conversations'
const TIME = new Date().toISOString()
const threads = [
  { id: 8, tenantName: 'Mai Vũ', buildingId: 5, buildingName: 'Tòa Cầu Giấy', roomCode: '201', lastBody: 'Khóa cửa tầng hai', lastExchangeAt: TIME, unread: 2, canChat: true },
  { id: 12, tenantName: 'An Trần', buildingId: 6, buildingName: 'Tòa Đống Đa', roomCode: '104', lastBody: null, lastHasImage: true, lastExchangeAt: TIME, unread: 0, canChat: false },
]
const staff = { id: 9, role: 'MANAGER', buildings: [{ id: 5, code: 'CG', name: 'Tòa Cầu Giấy' }] }
const message = (id, body, mine = false) => ({ id, body, mine, kind: 'TEXT', senderName: mine ? 'Quản lý' : 'Mai Vũ', hasImage: false, createdAt: TIME })
const composer = app => byName(app.container, 'managerMessage')
const anchor = (app, href) => find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === href)[0]
const text = app => app.container.textContent
const callsTo = (app, path, method = 'GET') => app.calls.filter(call => call.method === method && call.url.split('?')[0] === `/api/v1${path}`)

function socketEdge(t, joinFailures) {
  const sessions = []
  const io = t.mock.method(require('socket.io-client'), 'io', (_url, options) => {
    const listeners = new Map()
    const joined = []
    const socket = {
      active: false, connected: false,
      on(name, fn) { listeners.set(name, fn); return this },
      timeout: () => ({ emit: (name, payload, ack) => {
        joined.push({ name, payload })
        if (joinFailures > 0) { joinFailures--; ack(new Error('join timed out')) }
        else ack(null, { ok: true })
      } }),
      connect() { this.active = true; return this },
      disconnect() { this.active = false; this.connected = false; listeners.get('disconnect')?.(); return this },
      removeAllListeners: () => listeners.clear(),
    }
    sessions.push({
      socket, joined, auth: options.auth,
      emit: (name, payload) => listeners.get(name)?.(payload),
      online() { socket.connected = true; listeners.get('connect')?.() },
    })
    return socket
  })
  return { io, latest: () => sessions.at(-1) }
}

async function boot(t, { path = '/ql/tin-nhan', user = staff, rows = threads, rules = [], joinFailures = 0 } = {}) {
  const live = {
    rows: rows.map(row => ({ purgeAt: new Date(Date.now() + 10 ** 8).toISOString(), ...row })),
    messages: [message(9, 'Khóa cửa tầng hai')],
  }
  const edge = socketEdge(t, joinFailures)
  const calls = fakeFetch([
    ...rules,
    { prefix: `${PATH}/8/messages`, method: 'GET', handler: () => ok({ messages: live.messages, hasMore: false }) },
    { prefix: `${PATH}/8/messages`, method: 'POST', handler: call => {
      const sent = message(10, JSON.parse(call.body).body, true)
      live.messages = [sent, ...live.messages]
      return ok({ message: sent })
    } },
    { prefix: `${PATH}/8/read`, method: 'POST', handler: () => { live.rows[0].unread = 0; return ok({ ok: true }) } },
    { prefix: `${PATH}/12/messages`, method: 'GET', handler: () => ok({ messages: [message(11, 'Lịch sử hợp đồng đã kết thúc')], hasMore: false }) },
    { prefix: `${PATH}/99/messages`, method: 'GET', handler: () => fail(404, 'NOT_FOUND', 'Không tìm thấy hội thoại') },
    { prefix: PATH, method: 'GET', handler: call => {
      const params = queryOf(call.url)
      const filtered = live.rows.filter(row => !params.has('buildingId') || row.buildingId === Number(params.get('buildingId')))
      const visible = filtered.filter(row => params.get('unread') !== 'true' || row.unread > 0)
      const page = Number(params.get('page')), limit = Number(params.get('limit'))
      return ok(visible.slice((page - 1) * limit, page * limit), { page, limit, total: visible.length, unreadCount: filtered.filter(row => row.unread > 0).length })
    } },
    { prefix: '/me/notifications', handler: () => ok([], { page: 1, limit: 10, total: 0, unreadCount: 0 }) },
  ])
  setAccessToken('staff-token')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const page = h(Route, { path: 'tin-nhan', element: h(StaffChatInboxPage) })
  const layout = h(Route, { path: '/ql', element: h(StaffLayout) }, page, h(Route, { index: true, element: h('p', null, 'Staff home') }))
  const router = h(MemoryRouter, { initialEntries: [path] }, h(Routes, null, layout))
  const auth = h(AuthContext.Provider, { value: { status: 'ready', user } }, router)
  const app = await mount(h(QueryClientProvider, { client }, h(I18nProvider, { locale: 'en' }, auth)))
  return { ...app, live, calls, edge, stop: async () => { await app.stop(); client.clear(); setAccessToken(null) } }
}

test('CHAT-53/57/61: the inbox shows visible rows, both unread badges, and Vietnamese copy', async t => {
  const app = await boot(t)
  try {
    await until(() => anchor(app, '/ql/tin-nhan?c=8') && anchor(app, '/ql/tin-nhan?c=12'), 'staff inbox rows')
    assert.equal(text(app).includes('Tòa Cầu Giấy · 201'), true)
    assert.equal(text(app).includes('Mai Vũ'), true)
    assert.equal(text(app).includes('Khóa cửa tầng hai'), true)
    assert.equal(text(app).includes('Tòa Đống Đa · 104'), true, 'a manager retains access to a thread the backend still includes')
    await until(() => {
      const inboxLink = anchor(app, '/ql/tin-nhan')
      return inboxLink && find(inboxLink, node => node.getAttribute('aria-label') === '1 hội thoại chưa đọc').length === 1
    }, 'unread conversation count on the sidebar link')
    assert.ok(find(app.container, node => node.getAttribute('aria-label') === '2 tin nhắn chưa đọc').length)
    assert.equal(text(app).includes('Chọn một hội thoại để xem tin nhắn.'), true)
    assert.equal(find(app.container, node => node.tagName === 'BUTTON' && /English|Tiếng Anh/.test(node.getAttribute('aria-label') ?? '')).length, 0)
    assert.equal(callsTo(app, PATH).some(call => queryOf(call.url).get('buildingId') !== null), false)
  } finally { await app.stop() }
})

test('CHAT-50/61: Boss sees a customer without a lease as Khách chưa thuê, with no empty building option', async t => {
  const direct = { id: 30, tenantName: 'Lan Phạm', buildingId: null, buildingName: null, roomCode: null, lastBody: 'Còn phòng không?', lastExchangeAt: TIME, unread: 1, canChat: true }
  const app = await boot(t, { user: { id: 1, role: 'BOSS', buildings: [] }, rows: [direct, ...threads] })
  try {
    await until(() => anchor(app, '/ql/tin-nhan?c=30'), 'Boss thread row')
    assert.equal(text(app).includes('Khách chưa thuê'), true)
    const options = find(app.container, node => node.tagName === 'OPTION').map(node => node.textContent)
    assert.deepEqual(options, ['Tất cả tòa', 'Tòa Cầu Giấy', 'Tòa Đống Đa'])
  } finally { await app.stop() }
})

test('CHAT-61: building and unread filters reach the list with the exact API query', async t => {
  const app = await boot(t)
  try {
    await until(() => anchor(app, '/ql/tin-nhan?c=12'), 'unfiltered rows')
    const select = byName(app.container, 'staffChatBuilding')
    select.value = '5'
    dispatch(app.container, select, 'change')
    await until(() => callsTo(app, PATH).some(call => queryOf(call.url).get('buildingId') === '5'), 'building request')
    const checkbox = byName(app.container, 'staffChatUnread')
    check(app.container, checkbox, true)
    await until(() => callsTo(app, PATH).some(call => queryOf(call.url).get('unread') === 'true'), 'unread request')
    const last = callsTo(app, PATH).findLast(call => queryOf(call.url).get('unread') === 'true')
    assert.deepEqual(Object.fromEntries(queryOf(last.url)), { page: '1', limit: '20', buildingId: '5', unread: 'true' })
    await until(() => anchor(app, '/ql/tin-nhan?c=8') && !anchor(app, '/ql/tin-nhan?c=12'), 'filtered rows')
  } finally { await app.stop() }
})

test('CHAT-52/54/57/61: Boss opens an email deep link, marks read, receives new history and replies through REST', async t => {
  const app = await boot(t, { path: '/ql/tin-nhan?c=8', user: { ...staff, role: 'BOSS' } })
  try {
    await until(() => composer(app) && callsTo(app, `${PATH}/8/read`, 'POST').length > 0, 'thread and read receipt')
    assert.deepEqual(JSON.parse(callsTo(app, `${PATH}/8/read`, 'POST')[0].body), { upToId: 9 })
    await until(() => !find(app.container, node => node.getAttribute('aria-label') === '1 hội thoại chưa đọc').length, 'navigation badge cleared')
    const edge = app.edge.latest()
    edge.auth(payload => assert.deepEqual(payload, { token: 'staff-token' }))
    edge.online()
    assert.deepEqual(edge.joined, [{ name: 'join', payload: { conversationId: 8 } }])
    fill(app.container, composer(app), '  Đã kiểm tra khóa  ')
    let form = composer(app).parentNode
    while (form.tagName !== 'FORM') form = form.parentNode
    dispatch(app.container, form, 'submit')
    await until(() => callsTo(app, `${PATH}/8/messages`, 'POST').length === 1, 'staff REST reply')
    assert.deepEqual(JSON.parse(callsTo(app, `${PATH}/8/messages`, 'POST')[0].body), { body: 'Đã kiểm tra khóa' })
    app.live.messages.unshift(message(13, 'Cảm ơn quản lý'))
    edge.emit('message', { conversationId: 8 })
    await until(() => text(app).includes('Cảm ơn quản lý'), 'new message in thread')
  } finally { await app.stop() }
})

test('CHAT-53/56: an unauthorized deep link never loads history or a composer', async t => {
  const blocked = await boot(t, { path: '/ql/tin-nhan?c=99' })
  try {
    await until(() => alerts(blocked.container).includes('Không tìm thấy hội thoại'), 'scope rejection')
    assert.equal(Boolean(composer(blocked)), false)
    assert.equal(callsTo(blocked, `${PATH}/99/messages`).length, 0)
  } finally { await blocked.stop() }
})

test('CHAT-50/52/61: staff can open a read-only thread after the lease ends', async t => {
  const app = await boot(t, { path: '/ql/tin-nhan?c=12' })
  try {
    await until(() => text(app).includes('Lịch sử hợp đồng đã kết thúc') && text(app).includes('Bạn vẫn có thể xem lịch sử'), 'read-only staff thread')
    assert.equal(Boolean(composer(app)), false)
  } finally { await app.stop() }
})

test('CHAT-54/57: the inbox event refreshes the navigation badge on another staff page', async t => {
  const app = await boot(t, { path: '/ql' })
  try {
    await until(() => text(app).includes('Staff home') && callsTo(app, PATH).length > 0, 'staff home and badge query')
    const edge = app.edge.latest()
    edge.online()
    assert.deepEqual(edge.joined, [])
    app.live.rows[1].unread = 1
    edge.emit('conversation', { id: 12 })
    await until(() => find(app.container, node => node.getAttribute('aria-label') === '2 hội thoại chưa đọc').length, 'updated badge off inbox route')
    assert.equal(callsTo(app, PATH).every(call => queryOf(call.url).get('limit') === '1'), true)
  } finally { await app.stop() }
})

test('CHAT-53/61: an email link outside the first page keeps its read-only state and building filter option', async t => {
  const firstBuilding = Array.from({ length: 100 }, (_, index) => ({ ...threads[0], id: index + 20, unread: 0 }))
  const app = await boot(t, { path: '/ql/tin-nhan?c=12', rows: [...firstBuilding, threads[1]] })
  try {
    await until(() => text(app).includes('Lịch sử hợp đồng đã kết thúc'), 'thread from directory page two')
    assert.equal(Boolean(composer(app)), false)
    assert.equal(Boolean(anchor(app, '/ql/tin-nhan?c=12')), false)
    assert.ok(callsTo(app, PATH).some(call => queryOf(call.url).get('page') === '2'))
    const select = byName(app.container, 'staffChatBuilding')
    assert.ok(find(select, node => node.tagName === 'OPTION' && node.value === '6').length)
    select.value = '6'
    dispatch(app.container, select, 'change')
    await until(() => anchor(app, '/ql/tin-nhan?c=12'), 'old building is filterable')
  } finally { await app.stop() }
})

test('CHAT-57/61: marking read removes the row from Chưa đọc without closing the selected thread', async t => {
  const app = await boot(t)
  try {
    await until(() => anchor(app, '/ql/tin-nhan?c=8'), 'unread thread in list')
    check(app.container, byName(app.container, 'staffChatUnread'), true)
    await until(() => anchor(app, '/ql/tin-nhan?c=8') && !anchor(app, '/ql/tin-nhan?c=12'), 'unread filter applied')
    dispatch(app.container, anchor(app, '/ql/tin-nhan?c=8'), 'click')
    await until(() => composer(app) && !anchor(app, '/ql/tin-nhan?c=8'), 'read row removed from inbox')
    assert.equal(text(app).includes('Mai Vũ'), true)
    assert.equal(text(app).includes('Khóa cửa tầng hai'), true)
  } finally { await app.stop() }
})

test('CHAT-54: staff retries a timed-out room join while the namespace remains connected', async t => {
  let retry
  t.mock.method(window, 'setInterval', (callback, delay) => {
    assert.equal(delay, 15_000)
    retry = callback
    return 0
  })
  const app = await boot(t, { path: '/ql/tin-nhan?c=8', joinFailures: 1 })
  try {
    await until(() => composer(app) && retry, 'thread with retry interval')
    const edge = app.edge.latest()
    edge.online()
    await until(() => text(app).includes('cập nhật mỗi 15 giây'), 'offline thread fallback')
    assert.equal(edge.socket.connected, true)
    app.live.rows[1].unread = 1
    edge.emit('conversation', { id: 12 })
    await until(() => find(app.container, node => node.getAttribute('aria-label') === '1 hội thoại chưa đọc').length, 'inbox receives updates during join failure')
    retry()
    assert.deepEqual(edge.joined.map(call => call.payload.conversationId), [8, 8])
    await until(() => !text(app).includes('cập nhật mỗi 15 giây'), 'thread joins successfully on retry')
  } finally { await app.stop() }
})

test('CHAT-56/62: the inbox hides an expired cached preview while REST refetch is paused offline', async t => {
  const expiry = new Date(Date.now() + 1200).toISOString()
  const app = await boot(t, { rows: [{ ...threads[0], purgeAt: expiry }, threads[1]] })
  try {
    await until(() => text(app).includes('Khóa cửa tầng hai'), 'preview loaded before expiry')
    onlineManager.setOnline(false)
    await until(() => !text(app).includes('Khóa cửa tầng hai') && !anchor(app, '/ql/tin-nhan?c=8'), 'expired preview hidden')
    assert.ok(anchor(app, '/ql/tin-nhan?c=12'))
  } finally { await app.stop(); onlineManager.setOnline(true) }
})

test('CHAT-55/62: staff requests the signed image only on view and a late result never renders in another thread', async t => {
  let resolveImage
  const response = new Promise(resolve => { resolveImage = resolve })
  const app = await boot(t, { path: '/ql/tin-nhan?c=8', rules: [
    { prefix: `${PATH}/8/messages/9/image`, method: 'GET', handler: () => response },
    { prefix: `${PATH}/8/messages`, method: 'GET', handler: () => ok({ messages: [{ ...message(9, 'Ảnh cần xem'), hasImage: true }], hasMore: false }) },
  ] })
  try {
    await until(() => buttonByText(app.container, 'Xem ảnh'), 'staff image control')
    assert.equal(callsTo(app, `${PATH}/8/messages/9/image`).length, 0)
    dispatch(app.container, buttonByText(app.container, 'Xem ảnh'), 'click')
    await until(() => callsTo(app, `${PATH}/8/messages/9/image`).length === 1, 'staff signed image request')
    dispatch(app.container, anchor(app, '/ql/tin-nhan?c=12'), 'click')
    await until(() => text(app).includes('Lịch sử hợp đồng đã kết thúc') && !text(app).includes('Ảnh cần xem'), 'other thread selected')
    const url = 'https://res.cloudinary.com/test/authenticated/late.png'
    resolveImage(ok({ url, expiresAt: new Date(Date.now() + 300_000).toISOString() }))
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === url).length, 0)
  } finally { resolveImage(ok(null)); await app.stop() }
})
