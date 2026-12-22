import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import {
  alerts, buttonByText, byName, dispatch, draftFirst, fail, fakeDocument, fakeFetch, fill, find, isDisabled,
  loadModule, mount, ok, queryOf, until,
} from '../p2/public-dom.mjs'

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })
Object.assign(window, { setTimeout, clearTimeout, setInterval, clearInterval })
const require = createRequire(import.meta.url)
const h = require('react').createElement
const { MemoryRouter, Routes, Route } = require('react-router')
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const { AppChatLayout } = loadModule(draftFirst('src/app/AppChatLayout.tsx'))
const { ChatPageMount } = loadModule(draftFirst('src/app/chat-host.ts'))
const { AuthContext } = loadModule(draftFirst('src/app/auth-context.ts'))
const { TenantHomePage } = loadModule(draftFirst('src/pages/tenant/TenantHomePage.tsx'))
const { I18nProvider } = loadModule(draftFirst('src/shared/i18n/index.ts'))
const { setAccessToken } = loadModule(draftFirst('src/shared/api.ts'))

const PATH = '/me/chat/manager'
const TIME = '2026-12-02T13:30:00.000Z'
const conversation = { id: 8, buildingId: 5, buildingName: 'Tòa Cầu Giấy', roomCode: '201', lastExchangeAt: TIME, purgeAt: new Date(Date.now() + 90 * 86_400_000).toISOString(), unread: 0 }
const message = (id, body, extra = {}) => ({ id, body, kind: 'TEXT', mine: false, senderName: 'An', hasImage: false, createdAt: TIME, ...extra })
const tenant = { id: 3, role: 'TENANT', buildings: [] }
const direct = 'Liên hệ trực tiếp với quản lý'
const retention = 'Lịch sử tư vấn sẽ tự xóa sau 90 ngày kể từ lần trao đổi cuối.'
const holder = app => byName(app.container, 'managerMessage')
const button = (app, text) => buttonByText(app.container, text)
const bubble = app => button(app, 'Hỏi trợ lý')
const requests = (app, path, method) => app.calls.filter(call => call.url.split('?')[0] === `/api/v1${path}` && call.method === method)
const text = app => app.container.textContent
const formOf = field => { while (field.tagName !== 'FORM') field = field.parentNode; return field }

// Fake only the network edges. The panel, route, chat API client and query hooks are real.
function socketEdge(t) {
  const listeners = new Map()
  const joins = []
  const emit = (event, body) => listeners.get(event)?.(body)
  const socket = {
    active: false, connected: false,
    connect: t.mock.fn(() => { socket.active = true; return socket }),
    disconnect: t.mock.fn(() => { socket.active = false; socket.connected = false; emit('disconnect'); return socket }),
    removeAllListeners: () => listeners.clear(),
    on(event, callback) { listeners.set(event, callback); return socket },
    timeout: () => ({ emit(event, input, ack) { joins.push({ event, input }); ack(null, { ok: true }) } }),
  }
  const io = t.mock.method(require('socket.io-client'), 'io', () => socket)
  return { socket, joins, io, emit, connect() { socket.connected = true; emit('connect') } }
}

async function boot(t, { path = '/thue', user = tenant, lang = 'vi', home = false, canChat = true, initial = null, messages = [], rules = [] } = {}) {
  const edge = socketEdge(t)
  const live = { conversation: initial, messages, canChat }
  const calls = fakeFetch([
    ...rules,
    { prefix: `${PATH}/8/messages`, method: 'GET', handler: () => ok({ messages: live.messages, hasMore: false }) },
    { prefix: `${PATH}/8/read`, method: 'POST', handler: () => ok({ ok: true }) },
    { prefix: PATH, method: 'GET', handler: () => ok({ conversation: live.conversation, manager: { name: 'An', isBoss: false }, canChat: live.canChat }) },
    { prefix: PATH, method: 'POST', handler: call => {
      live.conversation = conversation
      if (JSON.parse(call.body).source === 'BOT_HANDOFF') live.messages = [message(1, 'Đã chuyển từ trợ lý ảo', { kind: 'SYSTEM', senderName: null })]
      return ok({ conversation })
    } },
    { prefix: '/me/chat', method: 'POST', handler: () => ok({ reply: 'Câu trả lời chỉ thuộc trợ lý.' }) },
    { prefix: '/public/contact', handler: () => ok({}) },
    { prefix: '/me/contracts', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/me/notifications', handler: () => ok([], { page: 1, limit: 10, total: 0, unreadCount: 0 }) },
  ])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const page = h(Route, { path: '*', element: home ? h(TenantHomePage) : h('main') })
  const router = h(MemoryRouter, { initialEntries: [path] }, h(Routes, null, h(Route, { element: h(AppChatLayout) },
    h(Route, { path: '/tro-chuyen', element: h(ChatPageMount) }), page)))
  const auth = h(AuthContext.Provider, { value: { status: 'ready', user } }, router)
  const app = await mount(h(QueryClientProvider, { client }, h(I18nProvider, { locale: lang }, auth)))
  return { ...app, calls, client, live, edge, stop: async () => { await app.stop(); client.clear(); setAccessToken(null) } }
}

async function openDirect(app) {
  dispatch(app.container, bubble(app), 'click')
  await until(() => button(app, direct), 'contact manager action')
  dispatch(app.container, button(app, direct), 'click')
  await until(() => holder(app), 'manager composer')
}

test('CHAT-50/52/56/58, KIT-05: direct contact opens once, shows history and retention, and restores launcher focus', async t => {
  const app = await boot(t, { initial: conversation })
  try {
    app.live.messages = [message(9, 'Tin mới'), message(7, 'Tin cũ')]
    await openDirect(app)
    await until(() => text(app).includes('Tin mới'), 'history')
    assert.equal(text(app).includes(retention), true)
    assert.equal(text(app).indexOf('Tin cũ') < text(app).indexOf('Tin mới'), true)
    assert.deepEqual(requests(app, PATH, 'POST').map(call => JSON.parse(call.body)), [{ source: 'DIRECT' }])
    assert.equal(queryOf(requests(app, `${PATH}/8/messages`, 'GET')[0].url).get('limit'), '50')
    // The band under the head takes the visitor back to the assistant without closing the panel.
    dispatch(app.container, button(app, 'Quay lại trợ lý'), 'click')
    await until(() => !holder(app) && button(app, 'Liên hệ trực tiếp với quản lý'), 'assistant shown again')
    dispatch(app.container, button(app, direct), 'click')
    await until(() => holder(app), 'manager chat reopened')
    dispatch(app.container, holder(app), 'keydown', { key: 'Escape' })
    await until(() => !holder(app), 'panel closed')
    assert.equal(fakeDocument.activeElement === bubble(app), true)
  } finally { await app.stop() }
})

test('CHAT-58/60/62: handoff displays the system message and the latest question as an editable, unsent draft', async t => {
  const app = await boot(t)
  try {
    dispatch(app.container, bubble(app), 'click')
    const question = () => byName(app.container, 'chatQuestion')
    await until(question, 'bot composer')
    for (const [turn, content] of ['Câu hỏi đầu tiên', 'Câu hỏi mới nhất'].entries()) {
      fill(app.container, question(), content)
      dispatch(app.container, formOf(question()), 'submit')
      await until(() => find(app.container, node => node.tagName === 'BUTTON' && node.textContent === 'Chuyển cho quản lý').length === turn + 1, 'handoff below reply')
    }
    dispatch(app.container, button(app, 'Chuyển cho quản lý'), 'click')
    await until(() => holder(app) && text(app).includes('Đã chuyển từ trợ lý ảo'), 'handoff thread')
    assert.equal(holder(app).value, 'Câu hỏi mới nhất')
    assert.deepEqual(requests(app, PATH, 'POST').map(call => JSON.parse(call.body)), [{ source: 'BOT_HANDOFF' }])
    assert.equal(requests(app, `${PATH}/8/messages`, 'POST').length, 0)
    assert.equal(text(app).includes('Câu trả lời chỉ thuộc trợ lý.'), false)
    fill(app.container, holder(app), 'Câu hỏi đã sửa')
    assert.equal(holder(app).value, 'Câu hỏi đã sửa')
    const expand = find(app.container, n => n.attributes['aria-label'] === 'Phóng to')[0]
    dispatch(app.container, expand, 'click')
    await until(() => find(app.container, n => n.attributes.class === 'support-chat-host' && n.textContent.includes('Ban quản lý tòa nhà')).length, 'manager chat page')
    assert.equal(holder(app).value, 'Câu hỏi đã sửa')
    assert.equal(requests(app, PATH, 'POST').length, 1, 'expansion does not repeat the handoff')
  } finally { await app.stop() }
})

test('CHAT-52/59: blank text stays local, the limit is 2000 and the API message is displayed', async t => {
  const app = await boot(t, { rules: [{ prefix: `${PATH}/8/messages`, method: 'POST', handler: () => fail(429, 'TOO_MANY_REQUESTS', 'Bạn đã gửi 60 tin trong giờ này.') }] })
  try {
    await openDirect(app)
    for (const invalid of ['    ', 'a'.repeat(2001), 'a\0b']) {
      fill(app.container, holder(app), invalid)
      assert.equal(isDisabled(button(app, 'Gửi')), true)
      dispatch(app.container, formOf(holder(app)), 'submit')
    }
    assert.equal(requests(app, `${PATH}/8/messages`, 'POST').length, 0)
    const unicode = '🙂'.repeat(2000)
    fill(app.container, holder(app), `  ${unicode}  `)
    assert.equal(isDisabled(button(app, 'Gửi')), false)
    dispatch(app.container, formOf(holder(app)), 'submit')
    await until(() => alerts(app.container).includes('Bạn đã gửi 60 tin trong giờ này.'), 'API error')
    assert.deepEqual(JSON.parse(requests(app, `${PATH}/8/messages`, 'POST')[0].body), { body: unicode })
    assert.equal(holder(app).value, `  ${unicode}  `)
  } finally { await app.stop() }
})

test('CHAT-52/55: tenant can cancel a photo quote, retry it, and read the quote after its source leaves the page', async t => {
  const path = `${PATH}/8/messages`
  let attempts = 0
  const app = await boot(t, { initial: conversation, messages: [message(5, null, { hasImage: true })], rules: [
    { prefix: path, method: 'POST', handler: () => {
      if (++attempts === 1) return fail(429, 'TOO_MANY_REQUESTS', 'Thử lại sau')
      const sent = message(6, 'Ảnh phòng này?', { mine: true, quote: { messageId: 5, author: 'An', excerpt: null } })
      app.live.messages = [sent]
      return ok({ message: sent })
    } },
  ] })
  const action = label => find(app.container, node => node.getAttribute('aria-label') === label)[0]
  const quotes = () => find(app.container, node => node.tagName === 'BLOCKQUOTE')
  try {
    await openDirect(app)
    await until(() => action('Trả lời'), 'reply action')
    dispatch(app.container, action('Trả lời'), 'click')
    await until(() => quotes().length, 'selected quote')
    assert.equal(quotes()[0].textContent.includes('AnẢnh'), true)
    assert.equal(fakeDocument.activeElement, holder(app))
    dispatch(app.container, action('Hủy trả lời'), 'click')
    await until(() => !quotes().length, 'cancelled quote')
    dispatch(app.container, action('Trả lời'), 'click')
    fill(app.container, holder(app), 'Ảnh phòng này?')
    dispatch(app.container, formOf(holder(app)), 'submit')
    await until(() => alerts(app.container).includes('Thử lại sau'), 'failed send')
    assert.ok(action('Hủy trả lời'))
    dispatch(app.container, formOf(holder(app)), 'submit')
    await until(() => !action('Hủy trả lời') && holder(app)?.value === '' && quotes().length === 1, 'persisted photo quote')
    assert.equal(quotes()[0].textContent, 'AnẢnh')
    assert.deepEqual(requests(app, path, 'POST').map(call => JSON.parse(call.body)), Array(2).fill({ body: 'Ảnh phòng này?', replyToMessageId: 5 }))
  } finally { await app.stop() }
})

test('CHAT-52: fetching older history sends the oldest visible ID and prepends the next page', async t => {
  const app = await boot(t, { initial: conversation, rules: [{ prefix: `${PATH}/8/messages`, method: 'GET', handler: call => {
    const cursor = queryOf(call.url).get('beforeId')
    return cursor === '51' ? ok({ messages: [message(50, 'Tin trước đó')], hasMore: false })
      : ok({ messages: Array.from({ length: 50 }, (_, i) => message(100 - i, `Tin số ${100 - i}`)), hasMore: true })
  } }] })
  try {
    await openDirect(app)
    await until(() => button(app, 'Xem tin nhắn cũ hơn'), 'pagination button')
    dispatch(app.container, button(app, 'Xem tin nhắn cũ hơn'), 'click')
    await until(() => text(app).includes('Tin trước đó'), 'older page')
    assert.deepEqual(requests(app, `${PATH}/8/messages`, 'GET').map(call => [...queryOf(call.url)]), [
      [['limit', '50']], [['limit', '50'], ['beforeId', '51']],
    ])
    assert.equal(text(app).indexOf('Tin trước đó') < text(app).indexOf('Tin số 51'), true)
    assert.equal(text(app).indexOf('Tin số 51') < text(app).indexOf('Tin số 100'), true)
  } finally { await app.stop() }
})

test('CHAT-55/62: an image-only message uploads signed private fields and requests a signed image on view', async t => {
  const uploadUrl = 'https://api.cloudinary.com/v1_1/test-cloud/image/upload'
  const privateUrl = 'https://res.cloudinary.com/test-cloud/authenticated/signed-test.png'
  const asset = { assetId: 'photo-id', publicId: 'chat/8/photo-3', version: 123, format: 'png' }
  const signature = {
    uploadUrl, apiKey: 'cloud-key', timestamp: 123, folder: 'chat/8', folderParameter: 'asset_folder',
    allowedFormats: 'jpg,png,webp', type: 'authenticated', publicId: asset.publicId, overwrite: false, backup: false,
    tags: 'rooms-manager-chat-8', signature: 'signed',
  }
  let live
  let expiry
  t.mock.method(window, 'setTimeout', (callback, ms) => {
    if (ms === 5000 || ms > 300_000) return 0
    expiry = { callback, ms }
    return 0
  })
  const app = await boot(t, { rules: [
    { prefix: `${PATH}/8/photo-sign`, method: 'POST', handler: () => ok(signature) },
    { prefix: `${PATH}/8/messages/9/image`, method: 'GET', handler: () => ok({ url: privateUrl, expiresAt: new Date(Date.now() + 300_000).toISOString() }) },
    { prefix: `${PATH}/8/messages`, method: 'POST', handler: () => {
      const sent = message(9, null, { mine: true, hasImage: true })
      live.messages = [sent]
      return ok({ message: sent })
    } },
  ] })
  live = app.live
  let uploaded
  const fetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    if (url !== uploadUrl) return fetch(url, options)
    uploaded = options
    return Response.json({ asset_id: asset.assetId, public_id: asset.publicId, version: asset.version, format: asset.format })
  }
  try {
    await openDirect(app)
    const fileInput = find(app.container, node => node.tagName === 'INPUT' && node.type === 'file')[0]
    for (const invalid of [new File(['text'], 'wrong.gif', { type: 'image/gif' }), new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })]) {
      fileInput.files = [invalid]
      dispatch(app.container, fileInput, 'change')
      await until(() => alerts(app.container).length, 'photo validation')
      assert.equal(isDisabled(button(app, 'Gửi')), true)
    }
    assert.equal(requests(app, `${PATH}/8/photo-sign`, 'POST').length, 0)
    const photo = new File(['png'], 'photo.png', { type: 'image/png' })
    fileInput.files = [photo]
    dispatch(app.container, fileInput, 'change')
    await until(() => !isDisabled(button(app, 'Gửi')), 'valid attachment')
    dispatch(app.container, formOf(holder(app)), 'submit')
    await until(() => button(app, 'Xem ảnh'), 'image in history')
    assert.equal(uploaded.credentials, 'omit')
    assert.equal(uploaded.headers, undefined)
    assert.equal(uploaded.body.get('file').name, 'photo.png')
    assert.deepEqual(Object.fromEntries([...uploaded.body].filter(([name]) => name !== 'file')), {
      api_key: 'cloud-key', timestamp: '123', asset_folder: 'chat/8', allowed_formats: 'jpg,png,webp',
      type: 'authenticated', public_id: asset.publicId, overwrite: 'false', backup: 'false', tags: 'rooms-manager-chat-8', signature: 'signed',
    })
    assert.deepEqual(JSON.parse(requests(app, `${PATH}/8/messages`, 'POST')[0].body), { image: asset })
    assert.equal(requests(app, `${PATH}/8/messages/9/image`, 'GET').length, 0)
    dispatch(app.container, button(app, 'Xem ảnh'), 'click')
    await until(() => expiry && find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === privateUrl).length, 'authorized private photo')
    assert.equal(requests(app, `${PATH}/8/messages/9/image`, 'GET').length, 1)
    assert.ok(expiry.ms > 0 && expiry.ms <= 300_000)
    expiry.callback()
    await until(() => button(app, 'Xem ảnh'), 'expired image removed')
    assert.equal(find(app.container, node => node.tagName === 'IMG' && node.getAttribute('src') === privateUrl).length, 0)
  } finally { globalThis.fetch = fetch; await app.stop() }
})

test('CHAT-50/56, A-38: a read-only thread opens without a POST and a previous building link reveals no current history', async t => {
  const app = await boot(t, { initial: conversation, canChat: false, path: '/thue?chat=8', messages: [message(7, 'Lịch sử hiện tại')] })
  try {
    await until(() => text(app).includes('Hợp đồng đã kết thúc.') && text(app).includes('Lịch sử hiện tại'), 'read-only history')
    assert.equal(Boolean(holder(app)), false)
    assert.equal(requests(app, PATH, 'POST').length, 0)
    app.live.conversation = { ...conversation, id: 19 }
    await app.client.invalidateQueries({ queryKey: ['manager-chat'] })
    await until(() => text(app).includes('Cuộc trò chuyện này không còn khả dụng.'), 'retired link')
    assert.equal(text(app).includes('Lịch sử hiện tại'), false)
    assert.equal(requests(app, `${PATH}/19/messages`, 'GET').length, 0)
  } finally { await app.stop() }
})

test('CHAT-50/53/62: a permission denial on background state refresh hides already loaded history', async t => {
  let denied = false
  const app = await boot(t, { initial: conversation, path: '/thue?chat=8', rules: [
    { prefix: `${PATH}/8/messages`, method: 'GET', handler: () => ok({ messages: [message(9, 'Lịch sử riêng tư')], hasMore: false }) },
    { prefix: PATH, method: 'GET', handler: () => denied ? fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Bạn cần đổi mật khẩu.')
      : ok({ conversation, manager: { name: 'An', isBoss: false }, canChat: true }) },
  ] })
  try {
    await until(() => text(app).includes('Lịch sử riêng tư'), 'authorized history')
    denied = true
    await app.client.invalidateQueries({ queryKey: ['manager-chat', tenant.id, 'state'] })
    await until(() => alerts(app.container).includes('Bạn cần đổi mật khẩu.'), 'denial after refresh')
    assert.equal(text(app).includes('Lịch sử riêng tư'), false)
    assert.equal(Boolean(holder(app)), false)
  } finally { await app.stop() }
})

test('CHAT-56/62: already loaded history disappears when the retention deadline passes during a REST outage', async t => {
  let offline = false
  const expiring = { ...conversation, purgeAt: new Date(Date.now() + 1_200).toISOString() }
  const app = await boot(t, { initial: expiring, path: '/thue?chat=8', rules: [
    { prefix: `${PATH}/8/messages`, method: 'GET', handler: () => ok({ messages: [message(9, 'Tin sắp hết hạn')], hasMore: false }) },
    { prefix: PATH, method: 'GET', handler: () => {
      if (offline) throw new TypeError('network down')
      return ok({ conversation: expiring, manager: { name: 'An', isBoss: false }, canChat: true })
    } },
  ] })
  try {
    await until(() => text(app).includes('Tin sắp hết hạn'), 'history before its deadline')
    offline = true
    await until(() => !holder(app) && !text(app).includes('Tin sắp hết hạn'), 'purged local history')
    assert.ok(requests(app, PATH, 'GET').length > 1)
  } finally { await app.stop() }
})

test('CHAT-50: a GUEST keeps the public bot, ignores a tenant link, and can open the Boss chat directly', async t => {
  const boss = { ...conversation, buildingId: null, buildingName: null, roomCode: null }
  const app = await boot(t, { path: '/thue?chat=8', user: { ...tenant, role: 'GUEST' }, rules: [
    { prefix: PATH, method: 'POST', handler: call => {
      if (call.url.includes(`${PATH}/`)) return ok({ ok: true })
      app.live.conversation = boss
      return ok({ conversation: boss })
    } },
  ] })
  try {
    dispatch(app.container, bubble(app), 'click')
    await until(() => byName(app.container, 'chatQuestion'), 'bot')
    assert.equal(app.calls.some(call => call.url.includes(PATH)), false)
    await until(() => button(app, direct), 'contact manager action')
    dispatch(app.container, button(app, direct), 'click')
    await until(() => holder(app), 'manager composer')
    assert.deepEqual(requests(app, PATH, 'POST').map(call => JSON.parse(call.body)), [{ source: 'DIRECT' }])
    assert.equal(text(app).includes('Tòa Cầu Giấy'), false)
  } finally { await app.stop() }
})

test('CHAT-58: a GUEST hands the last question over to the Boss chat from the public bot reply', async t => {
  const boss = { ...conversation, buildingId: null, buildingName: null, roomCode: null }
  const app = await boot(t, { path: '/thue', user: { ...tenant, role: 'GUEST' }, rules: [
    { prefix: '/public/chat', method: 'POST', handler: () => ok({ reply: 'Bạn bấm nút bên dưới.' }) },
    { prefix: PATH, method: 'POST', handler: call => {
      if (call.url.includes(`${PATH}/`)) return ok({ ok: true })
      app.live.conversation = boss
      return ok({ conversation: boss })
    } },
  ] })
  try {
    dispatch(app.container, bubble(app), 'click')
    await until(() => byName(app.container, 'chatQuestion'), 'bot')
    const input = byName(app.container, 'chatQuestion')
    fill(app.container, input, 'Cho tôi gặp người thật')
    dispatch(app.container, formOf(input), 'submit')
    await until(() => button(app, 'Chuyển cho quản lý'), 'handoff below the public reply')
    dispatch(app.container, button(app, 'Chuyển cho quản lý'), 'click')
    await until(() => holder(app), 'manager composer')
    assert.deepEqual(requests(app, PATH, 'POST').map(call => JSON.parse(call.body)), [{ source: 'BOT_HANDOFF' }])
    await until(() => holder(app).value === 'Cho tôi gặp người thật', 'the question is the unsent draft')
    assert.equal(requests(app, `${PATH}/8/messages`, 'POST').length, 0)
  } finally { await app.stop() }
})

for (const role of ['MANAGER', 'BOSS', null]) {
  test(`CHAT-50: ${role ?? 'visitor'} keeps the bot and cannot reveal the tenant chat`, async t => {
    const app = await boot(t, { path: '/thue?chat=8', user: role ? { ...tenant, role } : null })
    try {
      dispatch(app.container, bubble(app), 'click')
      await until(() => byName(app.container, 'chatQuestion'), 'bot')
      assert.equal(Boolean(button(app, direct)), false)
      assert.equal(app.calls.some(call => call.url.includes(`${PATH}`)), false)
    } finally { await app.stop() }
  })
}

test('CHAT-50/56, LOC-01: the tenant overview opens the manager panel in English', async t => {
  const app = await boot(t, { home: true, lang: 'en' })
  try {
    const link = find(app.container, node => node.tagName === 'A' && node.textContent === 'Contact the manager directly')[0]
    assert.ok(link)
    dispatch(app.container, link, 'click')
    await until(() => holder(app), 'chat from tenant overview')
    assert.ok(text(app).includes('Your chat history is deleted 90 days after your last exchange.'))
    assert.equal(requests(app, PATH, 'POST').length, 1)
  } finally { await app.stop() }
})

test('CHAT-54/57: failed socket polls at 15 s, sending stays on REST, reconnect joins and catches up', async t => {
  let connectionTimeout
  let reconnect
  t.mock.method(window, 'setTimeout', (callback, ms) => { if (ms === 5000) connectionTimeout = callback; return 0 })
  t.mock.method(window, 'setInterval', (callback, ms) => { if (ms === 15_000) reconnect = callback; return 0 })
  const pollers = new Map()
  let timerId = 0
  t.mock.method(globalThis, 'setInterval', (callback, ms) => { const id = ++timerId; pollers.set(id, { callback, ms }); return id })
  t.mock.method(globalThis, 'clearInterval', id => pollers.delete(id))
  let live
  let expired = false
  const app = await boot(t, { initial: conversation, rules: [
    { prefix: '/auth/refresh', method: 'POST', handler: () => ok({ accessToken: 'renewed-access' }) },
    { prefix: `${PATH}/8/messages`, method: 'GET', handler: call => expired && call.headers.Authorization === 'Bearer test-access'
      ? fail(401, 'UNAUTHENTICATED', 'Phiên đã hết hạn.') : ok({ messages: live.messages, hasMore: false }) },
    { prefix: `${PATH}/8/messages`, method: 'POST', handler: () => {
      const sent = message(11, 'Tin nhắn qua REST', { mine: true })
      live.messages.unshift(sent)
      return ok({ message: sent })
    } },
  ] })
  live = app.live
  try {
    setAccessToken('test-access')
    await openDirect(app)
    await until(() => connectionTimeout && requests(app, `${PATH}/8/messages`, 'GET').length === 1, 'initial history and timer')
    assert.equal(app.edge.io.mock.calls[0].arguments[0], '/chat')
    const auth = app.edge.io.mock.calls[0].arguments[1].auth
    auth(value => assert.deepEqual(value, { token: 'test-access' }))
    connectionTimeout()
    await until(() => text(app).includes('cập nhật mỗi 15 giây'), 'offline hint')
    const before = requests(app, `${PATH}/8/messages`, 'GET').length
    live.messages = [message(10, 'Tin đến lúc mất socket')]
    await until(() => [...pollers.values()].filter(timer => timer.ms === 15_000).length >= 2, '15-second query timers')
    for (const timer of [...pollers.values()]) if (timer.ms === 15_000) timer.callback()
    await until(() => text(app).includes('Tin đến lúc mất socket'), 'fallback REST history')
    assert.ok(requests(app, `${PATH}/8/messages`, 'GET').length > before)
    fill(app.container, holder(app), 'Tin nhắn qua REST')
    dispatch(app.container, formOf(holder(app)), 'submit')
    await until(() => text(app).includes('Tin nhắn qua REST') && holder(app).value === '', 'sent while disconnected')
    expired = true
    app.edge.socket.active = false
    app.edge.emit('disconnect')
    for (const timer of [...pollers.values()]) if (timer.ms === 15_000) timer.callback()
    await until(() => requests(app, `${PATH}/8/messages`, 'GET').some(call => call.headers.Authorization === 'Bearer renewed-access'), 'REST refreshed the expired token')
    assert.equal(requests(app, '/auth/refresh', 'POST').length, 1)
    assert.equal(app.edge.socket.connect.mock.callCount(), 1)
    assert.ok(reconnect)
    reconnect()
    assert.equal(app.edge.socket.connect.mock.callCount(), 2)
    auth(value => assert.deepEqual(value, { token: 'renewed-access' }))
    live.messages.unshift(message(12, 'Tin đến khi kết nối lại'))
    live.conversation = { ...conversation, unread: 1 }
    app.edge.connect()
    await until(() => text(app).includes('Tin đến khi kết nối lại'), 'catch-up after join')
    assert.deepEqual(app.edge.joins, [{ event: 'join', input: { conversationId: 8 } }])
    assert.equal(text(app).includes('cập nhật mỗi 15 giây'), false)
    await until(() => requests(app, `${PATH}/8/read`, 'POST').length === 1, 'read marker')
    assert.deepEqual(JSON.parse(requests(app, `${PATH}/8/read`, 'POST')[0].body), { upToId: 12 })
    live.messages.unshift(message(13, 'Tin nhận trực tiếp'))
    app.edge.emit('message', { conversationId: 8, ...live.messages[0] })
    await until(() => text(app).includes('Tin nhận trực tiếp'), 'refresh on socket message')
  } finally { await app.stop() }
})
