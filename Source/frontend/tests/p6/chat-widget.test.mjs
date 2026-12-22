import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import { byName, dispatch, draftFirst, fail, fakeDocument, fakeFetch, fill, find, isDisabled, loadModule, mount, ok, until } from '../p2/public-dom.mjs'

// CHAT-01..07 (FE-CHAT-01..05): the public chat bubble mounted through the application route and the real public layout.
// Only fetch (the API edge) and localStorage are faked; expected texts come from docs/spec/21-chatbot.md and A-29.
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })
const require = createRequire(import.meta.url)
const React = require('react')
const h = React.createElement
const { MemoryRouter, Routes, Route } = require('react-router')
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { AppChatLayout } = mod('app/AppChatLayout.tsx')
const { ChatPageMount } = mod('app/chat-host.ts')
const { PublicLayout } = mod('layouts/PublicLayout.tsx')
const { AuthContext } = mod('app/auth-context.ts')
const { roomIdOfPath, splitRoomLinks, chatErrorKey, pickImageError } = mod('features/public/chat.ts')

const store = new Map()
function storage(choice = '/') {
  store.clear()
  if (choice) store.set('rooms.entryChoice', choice)
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
}

const BUSY = 'Trợ lý đang bận. Vui lòng gọi số điện thoại của tòa nhà hoặc đặt lịch xem phòng.' // CHAT-06
const toggle = app => find(app.container, n => n.tagName === 'BUTTON' && n.textContent === 'Hỏi trợ lý')[0]
const panel = app => find(app.container, n => n.tagName === 'SECTION' && n.attributes['aria-label'] === 'Trợ lý tìm phòng')[0]
const input = app => byName(app.container, 'chatQuestion')
const byLabel = (app, label) => find(app.container, n => n.tagName === 'BUTTON' && n.attributes['aria-label'] === label)[0]
const sendButton = app => byLabel(app, 'Gửi')
const logText = app => find(app.container, n => n.tagName === 'OL')[0]?.textContent ?? ''
const alertText = app => find(app.container, n => n.attributes.role === 'alert').map(n => n.textContent).join(' ')
const chatCalls = calls => calls.filter(c => String(c.url).startsWith('/api/v1/public/chat'))
function formOf(el) { let node = el; while (node && node.tagName !== 'FORM') node = node.parentNode; return node }

async function boot(path, chatHandler = () => ok({ reply: 'Có phòng A101 giá 3.000.000 đ, xem /phong/101' }), seed, rules = [], Layout = PublicLayout, user = null) {
  const calls = fakeFetch([
    { prefix: '/public/contact', handler: () => ok({ phone: '0900000000', zaloUrl: null, facebookUrl: null }) },
    { prefix: '/public/chat', method: 'POST', handler: chatHandler },
    ...rules,
  ])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  seed?.(client)
  const app = await mount(h(QueryClientProvider, { client },
    h(AuthContext.Provider, { value: { status: 'ready', user } },
      h(MemoryRouter, { initialEntries: [path] }, h(Routes, null,
        h(Route, { element: h(AppChatLayout) }, h(Route, { element: h(Layout) },
          h(Route, { path: '/tro-chuyen', element: h(ChatPageMount) }), h(Route, { path: '*', element: h('p', null, 'page') }))))))))
  return { ...app, calls, stop: async () => { await app.stop(); client.clear() } }
}
async function openAndAsk(app, text) {
  if (!panel(app)) dispatch(app.container, toggle(app), 'click')
  await until(() => input(app), 'chat panel open')
  fill(app.container, input(app), text)
  dispatch(app.container, formOf(input(app)), 'submit')
}

test('CHAT-09, KIT-05: dragging either control moves both, but opening chat uses its original anchor', async t => {
  storage()
  Object.assign(window, { innerHeight: 600, scrollY: 500, scrollTo: t.mock.fn() })
  fakeDocument.documentElement.scrollHeight = 1600
  const app = await boot('/phong')
  try {
    const arrow = () => byLabel(app, 'Về đầu trang')
    await until(arrow, 'floating controls')
    const group = arrow().parentNode
    assert.equal(toggle(app).parentNode.parentNode, group)
    group.style.setProperty = (name, value) => { group.style[name] = value }
    group.getBoundingClientRect = () => ({ left: 300, top: 400 })
    function move(button, pointerType, dx, dy) {
      button.setPointerCapture = t.mock.fn()
      const start = { pointerId: 7, isPrimary: true, pointerType, clientX: 325, clientY: 425 }
      const end = { ...start, clientX: 325 + dx, clientY: 425 + dy }
      dispatch(app.container, button, 'pointerdown', start)
      assert.deepEqual(button.setPointerCapture.mock.calls[0].arguments, [7])
      dispatch(app.container, button, 'pointermove', end)
      dispatch(app.container, button, 'pointerup', end)
      dispatch(app.container, button, 'click', { detail: 1 })
    }
    move(arrow(), 'touch', -90, -80)
    await until(() => group.style['--launcher-x'] === '210px', 'drag arrow')
    assert.equal(group.style['--launcher-y'], '320px')
    assert.equal(window.scrollTo.mock.callCount(), 0)
    move(toggle(app), 'mouse', -200, -150)
    await until(() => group.style['--launcher-x'] === '100px', 'drag assistant')
    assert.equal(panel(app), undefined)
    dispatch(app.container, toggle(app), 'click', { detail: 0 })
    await until(() => input(app), 'keyboard open')
    assert.ok(!group.style.inset)
    dispatch(app.container, input(app), 'keydown', { key: 'Escape' })
    await until(() => !panel(app), 'close')
    assert.equal(group.style['--launcher-y'], '250px')
    assert.ok(group.style.inset)
    move(toggle(app), 'touch', 2, 1)
    await until(() => input(app), 'a slight movement still counts as a tap')
    assert.ok(!group.style.inset)
  } finally {
    await app.stop()
    delete window.scrollY
    delete window.innerHeight
    delete window.scrollTo
    delete fakeDocument.documentElement.scrollHeight
  }
})

test('KIT-05: the floating arrow tracks document progress and returns to the top with the preferred motion', async t => {
  storage()
  let onScroll
  t.mock.method(window, 'addEventListener', (name, handler) => { if (name === 'scroll') onScroll = handler })
  Object.assign(window, { innerHeight: 600, scrollY: 0, scrollTo: t.mock.fn() })
  fakeDocument.documentElement.scrollHeight = 1600
  const app = await boot('/phong')
  try {
    await until(() => onScroll, 'scroll listener')
    const arrow = () => byLabel(app, 'Về đầu trang')
    assert.equal(arrow(), undefined)
    window.scrollY = 500
    onScroll()
    await until(arrow, 'back to top')
    assert.equal(find(arrow(), n => n.tagName === 'CIRCLE')[0].getAttribute('stroke-dashoffset'), '50')
    dispatch(app.container, arrow(), 'click')
    assert.deepEqual(window.scrollTo.mock.calls.at(-1).arguments, [{ top: 0, behavior: 'smooth' }])
    t.mock.method(window, 'matchMedia', () => ({ matches: true }))
    dispatch(app.container, arrow(), 'click')
    assert.deepEqual(window.scrollTo.mock.calls.at(-1).arguments, [{ top: 0, behavior: 'instant' }])
    window.scrollY = 0
    onScroll()
    await until(() => !arrow(), 'arrow hidden at top')
  } finally {
    await app.stop()
    delete window.scrollY
    delete window.innerHeight
    delete window.scrollTo
    delete fakeDocument.documentElement.scrollHeight
  }
})

test('CHAT-01, LOC-03: guests, tenants, managers and Boss can open one chat widget in their own workspace', async () => {
  storage()
  for (const [role, layout, path] of [['GUEST', 'GuestLayout', '/toi'], ['TENANT', 'TenantLayout', '/thue'], ['MANAGER', 'StaffLayout', '/ql'], ['BOSS', 'StaffLayout', '/ql/bao-cao']]) {
    const Layout = mod('layouts/' + layout + '.tsx')[layout]
    const app = await boot(path, undefined, undefined, [{ prefix: '/me/notifications', handler: () => ok([], { page: 1, limit: 10, total: 0, unreadCount: 0 }) }], Layout, { role, id: 1, buildings: [] })
    try {
      assert.equal(find(app.container, n => n.tagName === 'BUTTON' && n.textContent === 'Hỏi trợ lý').length, 1, role)
      dispatch(app.container, toggle(app), 'click')
      await until(() => input(app), role)
      assert.equal(chatCalls(app.calls).length, 0)
    } finally { await app.stop() }
  }
})

test('CHAT-01: roomIdOfPath reads only /phong/<positive int32>', () => {
  assert.equal(roomIdOfPath('/phong/12'), 12)
  assert.equal(roomIdOfPath('/phong/12/'), 12)
  for (const path of ['/phong', '/phong/0', '/phong/abc', '/phong/2147483648', '/toa/12', '/phong/12/x']) assert.equal(roomIdOfPath(path), undefined, path)
})

test('CHAT-05: room links in a reply become links; CHAT-03/06 error codes map to their messages', () => {
  assert.deepEqual(splitRoomLinks('Xem /phong/101 nhé'), [{ text: 'Xem ' }, { text: '/phong/101', href: '/phong/101' }, { text: ' nhé' }])
  const { ApiError } = mod('shared/api.ts')
  assert.equal(chatErrorKey(new ApiError({ code: 'CHAT_UNAVAILABLE', message: 'x', status: 503 })), 'chat.busy')
  assert.equal(chatErrorKey(new ApiError({ code: 'TOO_MANY_REQUESTS', message: 'x', status: 429 })), 'chat.limit')
  assert.equal(chatErrorKey(new Error('offline')), 'chat.failed')
})

test('CHAT-01: the bubble is closed on load and sends no chat request until the visitor asks', async () => {
  storage()
  const app = await boot('/phong')
  try {
    assert.ok(toggle(app))
    assert.equal(toggle(app).attributes['aria-expanded'], 'false')
    assert.equal(panel(app), undefined)
    await until(() => app.calls.some(c => String(c.url).startsWith('/api/v1/public/contact')), 'contact loaded')
    assert.equal(chatCalls(app.calls).length, 0)
  } finally { await app.stop() }
})

test('CHAT-01, UI-11: the bubble opens inside the welcome dialog on the first home visit', async () => {
  storage(null)
  const app = await boot('/')
  try {
    assert.equal(find(app.container, n => n.attributes.role === 'dialog').length, 1)
    const dialog = find(app.container, n => n.attributes.role === 'dialog')[0]
    assert.ok(find(dialog, n => n === toggle(app)).length)
    const portal = find(dialog, n => n.getAttribute('class') === 'entry-chat-host')[0]
    dispatch(portal, toggle(app), 'click')
    await until(() => input(app), 'chat inside entry dialog')
  } finally { await app.stop() }
})

test('CHAT-01/05: on a room page the question is posted with roomId; the reply shows with a clickable room link and the box clears', async () => {
  storage()
  const app = await boot('/phong/12')
  try {
    await openAndAsk(app, '  Phòng này bao nhiêu?  ')
    await until(() => logText(app).includes('3.000.000 đ'), 'reply shown')
    const [call] = chatCalls(app.calls)
    assert.equal(call.method, 'POST')
    assert.deepEqual(JSON.parse(call.body), { messages: [{ role: 'user', content: 'Phòng này bao nhiêu?' }], roomId: 12, page: '/phong/12' })
    assert.equal(find(app.container, n => n.tagName === 'A' && n.attributes.href === '/phong/101').length, 1)
    assert.equal(input(app).value, '')
  } finally { await app.stop() }
})

test('CHAT-01: outside a room page no roomId is sent; the second question carries the whole conversation in order', async () => {
  storage()
  let n = 0
  const app = await boot('/phong', () => ok({ reply: `Trả lời ${++n}` }))
  try {
    await openAndAsk(app, 'Câu 1')
    await until(() => logText(app).includes('Trả lời 1'), 'first reply')
    await openAndAsk(app, 'Câu 2')
    await until(() => logText(app).includes('Trả lời 2'), 'second reply')
    const bodies = chatCalls(app.calls).map(c => JSON.parse(c.body))
    assert.deepEqual(bodies[0], { messages: [{ role: 'user', content: 'Câu 1' }], page: '/phong' })
    assert.deepEqual(bodies[1].messages, [
      { role: 'user', content: 'Câu 1' }, { role: 'assistant', content: 'Trả lời 1' }, { role: 'user', content: 'Câu 2' },
    ])
  } finally { await app.stop() }
})

test('CHAT-01, A-29: an empty or spaces-only question cannot be sent; the box allows at most 500 characters', async () => {
  storage()
  const app = await boot('/phong')
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => input(app), 'open')
    assert.equal(input(app).attributes.maxlength ?? String(input(app).maxLength), '500')
    for (const text of ['', '    ']) {
      fill(app.container, input(app), text)
      assert.ok(isDisabled(sendButton(app)), `disabled for "${text}"`)
      dispatch(app.container, formOf(input(app)), 'submit')
    }
    assert.equal(chatCalls(app.calls).length, 0)
  } finally { await app.stop() }
})

test('CHAT-06: CHAT_UNAVAILABLE shows the spec message and the general phone; the question stays so sending again retries', async () => {
  storage()
  let first = true
  const app = await boot('/phong', () => {
    if (first) { first = false; return fail(503, 'CHAT_UNAVAILABLE', 'Trợ lý đang bận, vui lòng thử lại sau') }
    return ok({ reply: 'Đã trả lời' })
  })
  try {
    await openAndAsk(app, 'Có phòng không?')
    await until(() => alertText(app).includes(BUSY), 'busy message')
    assert.ok(alertText(app).includes('Số điện thoại: 0900000000'))
    assert.equal(input(app).value, 'Có phòng không?')
    assert.ok(!logText(app).includes('Có phòng không?'), 'failed question is not kept in the history')
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => logText(app).includes('Đã trả lời'), 'retry works')
    assert.deepEqual(JSON.parse(chatCalls(app.calls)[1].body).messages, [{ role: 'user', content: 'Có phòng không?' }])
  } finally { await app.stop() }
})

test('CHAT-03: TOO_MANY_REQUESTS on a room page shows the phone of that room\'s building', async () => {
  storage()
  const app = await boot('/phong/12', () => fail(429, 'TOO_MANY_REQUESTS', 'x'),
    client => client.setQueryData(['public', 'room', 12, 'vi'], { id: 12, contact: { phone: '0912345678', zaloUrl: null, facebookUrl: null } }))
  try {
    await openAndAsk(app, 'Hỏi tiếp')
    await until(() => alertText(app).includes('Bạn đã hỏi nhiều lần trong một giờ'), 'limit message')
    assert.ok(alertText(app).includes('Số điện thoại: 0912345678'))
  } finally { await app.stop() }
})

test('UI-25/CHAT-06: a direct room visit uses its building contact when the assistant is unavailable', async () => {
  storage()
  const app = await boot('/phong/12', () => fail(503, 'CHAT_UNAVAILABLE', 'x'),
    client => client.setQueryData(['public', 'room', 12, 'inventory', 'vi'], { contact: { phone: '0912345678' } }))
  try {
    await openAndAsk(app, 'Cho mình hỏi thông tin phòng')
    await until(() => alertText(app).includes(BUSY), 'busy message')
    assert.ok(alertText(app).includes('Số điện thoại: 0912345678'))
  } finally { await app.stop() }
})

test('UI-05: a network failure shows the generic message without a phone line', async () => {
  storage()
  const app = await boot('/phong', () => { throw new Error('offline') })
  try {
    await openAndAsk(app, 'Hỏi')
    await until(() => alertText(app).length > 0, 'error shown')
    assert.ok(!alertText(app).includes('Số điện thoại'))
  } finally { await app.stop() }
})

test('A-29: questions continue beyond ten turns with recent complete turns as context', async () => {
  storage()
  const app = await boot('/phong', () => ok({ reply: 'ok' }))
  try {
    for (let i = 1; i <= 11; i++) {
      await openAndAsk(app, `Câu ${i}`)
      await until(() => find(panel(app), n => n.tagName === 'LI').length === 1 + 2 * i && input(app)?.value !== `Câu ${i}`, `answer ${i}`)
    }
    assert.ok(input(app))
    const recent = JSON.parse(chatCalls(app.calls)[10].body).messages
    assert.equal(recent.length, 19)
    assert.equal(recent[0].content, 'Câu 2')
    assert.equal(recent.at(-1).content, 'Câu 11')
  } finally { await app.stop() }
})

test('KIT-05, CHAT-07: Escape closes the panel; the conversation is never written to browser storage', async () => {
  storage()
  const app = await boot('/phong')
  try {
    await openAndAsk(app, 'Xin chào')
    await until(() => logText(app).includes('3.000.000'), 'reply')
    dispatch(app.container, input(app), 'keydown', { key: 'Escape' })
    await until(() => panel(app) === undefined, 'closed')
    assert.equal(toggle(app).attributes['aria-expanded'], 'false')
    assert.deepEqual([...store.keys()], ['rooms.entryChoice'])
  } finally { await app.stop() }
})

const suggestionButtons = app => find(app.container, n => n.tagName === 'UL' && n.attributes['aria-label'] === 'Câu hỏi gợi ý')
  .flatMap(ul => find(ul, n => n.tagName === 'BUTTON')).map(b => b.textContent)

test('CHAT-08: outside a room page the four general suggestions show; tapping one sends it and they disappear', async () => {
  storage()
  const app = await boot('/phong')
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => input(app), 'open')
    assert.deepEqual(suggestionButtons(app), ['Phòng dưới 4 triệu?', 'Khu vực nào còn phòng?', 'Phòng cho nuôi thú cưng?', 'Đặt lịch xem phòng thế nào?'])
    const budget = find(app.container, n => n.tagName === 'BUTTON' && n.textContent === 'Phòng dưới 4 triệu?')[0]
    dispatch(app.container, budget, 'click')
    await until(() => logText(app).includes('3.000.000 đ'), 'reply shown')
    assert.deepEqual(JSON.parse(chatCalls(app.calls)[0].body), { messages: [{ role: 'user', content: 'Phòng dưới 4 triệu?' }], page: '/phong' })
    assert.deepEqual(suggestionButtons(app), [])
  } finally { await app.stop() }
})

test('CHAT-08: on a room page the room suggestions show and are sent with roomId; after a failure they stay for a retry', async () => {
  storage()
  let first = true
  const app = await boot('/phong/12', () => {
    if (first) { first = false; return fail(503, 'CHAT_UNAVAILABLE', 'x') }
    return ok({ reply: 'Đã trả lời' })
  })
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => input(app), 'open')
    assert.deepEqual(suggestionButtons(app), ['Phòng này mỗi tháng hết bao nhiêu?', 'Tiền điện nước tính thế nào?', 'Đặt lịch xem phòng này thế nào?'])
    const cost = () => find(app.container, n => n.tagName === 'BUTTON' && n.textContent === 'Phòng này mỗi tháng hết bao nhiêu?')[0]
    dispatch(app.container, cost(), 'click')
    await until(() => alertText(app).includes(BUSY), 'busy message')
    assert.equal(suggestionButtons(app).length, 3)
    dispatch(app.container, cost(), 'click')
    await until(() => logText(app).includes('Đã trả lời'), 'retry answered')
    assert.deepEqual(JSON.parse(chatCalls(app.calls)[1].body), { messages: [{ role: 'user', content: 'Phòng này mỗi tháng hết bao nhiêu?' }], roomId: 12, page: '/phong/12' })
  } finally { await app.stop() }
})

const roomDetail = (id, code, images) => ({ id, code, price: 2400000, images, building: { id: 1, name: 'Tòa Cầu Giấy' }, contact: null })

test('CHAT-10: each distinct linked room (first 3) gets a card with its first photo, code, building and rent; a room that fails has no card', async () => {
  storage()
  const reply = 'Có /phong/1, /phong/2, lại /phong/1, /phong/3, /phong/4 và /phong/9'
  const app = await boot('/phong', () => ok({ reply }), undefined, [
    { prefix: '/public/rooms/1', handler: () => ok(roomDetail(1, '101', [{ id: 7, url: 'https://img/1a.jpg', sortOrder: 0 }, { id: 8, url: 'https://img/1b.jpg', sortOrder: 1 }])) },
    { prefix: '/public/rooms/2', handler: () => ok(roomDetail(2, '204', [])) },
    { prefix: '/public/rooms/3', handler: () => fail(404, 'NOT_FOUND', 'x') },
    { prefix: '/public/rooms/4', handler: () => ok(roomDetail(4, '401', [])) },
  ])
  try {
    await openAndAsk(app, 'Có phòng nào?')
    const cards = () => find(app.container, n => n.tagName === 'A' && n.attributes.class === 'chat-widget-room')
    await until(() => cards().length === 2, 'two cards')
    assert.deepEqual(cards().map(c => c.attributes.href), ['/phong/1', '/phong/2'])
    assert.equal(find(cards()[0], n => n.tagName === 'IMG')[0].attributes.src, 'https://img/1a.jpg')
    assert.ok(cards()[0].textContent.includes('Tòa Cầu Giấy') && cards()[0].textContent.includes('2.400.000 đ'))
    assert.ok(cards()[1].textContent.includes('Chưa có ảnh'))
    assert.equal(find(cards()[1], n => n.tagName === 'IMG').length, 0)
    const roomCalls = app.calls.filter(c => /\/public\/rooms\/\d/.test(String(c.url))).map(c => String(c.url))
    assert.ok(!roomCalls.some(u => u.endsWith('/rooms/4') || u.endsWith('/rooms/9')), 'only the first 3 distinct rooms are loaded')
  } finally { await app.stop() }
})

test('CHAT-50: a signed-out visitor can call the configured hotline from the widget and the expanded chat', async () => {
  storage()
  const app = await boot('/phong')
  const hotline = () => find(app.container, n => n.tagName === 'A' && n.textContent.includes('Liên hệ hotline')
    && n.getAttribute('href') === 'tel:0900000000')[0]
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(hotline, 'floating hotline')
    dispatch(app.container, byLabel(app, 'Phóng to'), 'click')
    await until(() => byLabel(app, 'Thu nhỏ') && hotline(), 'expanded hotline')
    assert.equal(app.calls.some(call => String(call.url).includes('/me/chat/manager')), false)
  } finally { await app.stop() }
})

test('CHAT-58: a signed-out visitor gets the hotline call link under the latest reply only, and no manager handoff', async () => {
  storage()
  const app = await boot('/phong')
  const links = () => find(app.container, n => n.tagName === 'A' && String(n.attributes.class).includes('manager-chat-handoff'))
  try {
    await openAndAsk(app, 'Cho tôi gặp người thật')
    await until(() => logText(app).includes('3.000.000'), 'reply')
    await until(() => links().length === 1, 'hotline link')
    assert.equal(links()[0].attributes.href, 'tel:0900000000')
    assert.equal(app.container.textContent.includes('Chuyển cho quản lý'), false)
  } finally { await app.stop() }
})

test('CHAT-09: expanding opens the chat page with the same conversation and draft; shrink returns to the launcher', async () => {
  storage()
  const app = await boot('/phong')
  try {
    await openAndAsk(app, 'Xin chào')
    await until(() => logText(app).includes('3.000.000'), 'reply')
    const button = label => byLabel(app, label)
    fill(app.container, input(app), 'Bản nháp')
    dispatch(app.container, button('Phóng to'), 'click')
    await until(() => find(app.container, n => n.attributes.class === 'support-chat-host' && n.textContent.includes('Trò chuyện cùng ROOMS')).length, 'full page')
    assert.equal(input(app).value, 'Bản nháp')
    assert.ok(logText(app).includes('Xin chào') && logText(app).includes('3.000.000'))
    dispatch(app.container, button('Thu nhỏ'), 'click')
    await until(() => toggle(app) && input(app), 'normal')
    assert.equal(input(app).value, 'Bản nháp')
  } finally { await app.stop() }
})

test('CHAT-01/09: reply to the greeting survives expand and retry and sends the quote only with that question', async () => {
  storage()
  let count = 0
  const app = await boot('/phong', () => ++count === 1 ? fail(503, 'CHAT_UNAVAILABLE', BUSY) : ok({ reply: 'Đã nhận câu hỏi' }))
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => byLabel(app, 'Trả lời'), 'greeting reply')
    dispatch(app.container, byLabel(app, 'Trả lời'), 'click')
    dispatch(app.container, byLabel(app, 'Phóng to'), 'click')
    await until(() => byLabel(app, 'Thu nhỏ') && byLabel(app, 'Hủy trả lời'), 'selected quote on page')
    const question = 'a'.repeat(500)
    await openAndAsk(app, question)
    await until(() => alertText(app) && input(app).value === question, 'failed reply restored')
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => logText(app).includes('Đã nhận câu hỏi') && !byLabel(app, 'Hủy trả lời'), 'successful reply')
    const [first, retry] = chatCalls(app.calls).map(c => JSON.parse(c.body))
    assert.deepEqual(first, retry)
    assert.equal(first.quote.role, 'assistant')
    assert.match(first.quote.excerpt, /Xin chào/)
    assert.equal(first.messages.at(-1).content, question)
    fill(app.container, input(app), 'Câu khác')
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => chatCalls(app.calls).length === 3, 'ordinary question')
    const followup = JSON.parse(chatCalls(app.calls).at(-1).body)
    assert.equal(followup.quote, undefined)
    assert.equal(followup.messages[0].quote, undefined)
  } finally { await app.stop() }
})

test('CHAT-01/09/20/30: all three assistants receive a selected excerpt older than the outgoing history', async () => {
  const { sendChat } = mod('features/public/chat.ts')
  const history = Array.from({ length: 22 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'Tin ' + i }))
  const quote = { role: 'user', excerpt: history[0].content }
  const routes = { public: '/public/chat', tenant: '/me/chat', staff: '/staff/chat' }
  const calls = fakeFetch(Object.values(routes).map(prefix => ({ prefix, method: 'POST', handler: () => ok({ reply: 'OK' }) })))
  for (const [mode, path] of Object.entries(routes)) {
    await sendChat([...history, { role: 'user', content: 'Hỏi tiếp', quote }], undefined, undefined, undefined, mode)
    const call = calls.at(-1)
    assert.equal(call.url, '/api/v1' + path)
    const payload = JSON.parse(call.body)
    assert.deepEqual(payload.quote, quote)
    assert.equal(payload.messages.length, 19)
    assert.deepEqual(payload.messages[0], history[4])
  }
})

// ---------- CHAT-09 icons, CHAT-11 image, CHAT-12 stop ----------
// The browser edges the image path needs (createImageBitmap, canvas) are faked; the widget, chat.ts and api.ts are real.
function fakeCanvas() {
  const drawn = []
  const original = fakeDocument.createElement
  globalThis.createImageBitmap = async () => ({ width: 3136, height: 1000, close() {} })
  fakeDocument.createElement = tag => tag === 'canvas'
    ? { width: 0, height: 0, getContext: () => ({ drawImage: (_b, _x, _y, w, h) => drawn.push([w, h]) }), toDataURL: (type, quality) => { drawn.push([type, quality]); return 'data:image/jpeg;base64,SU1H' } }
    : original.call(fakeDocument, tag)
  return { drawn, restore() { fakeDocument.createElement = original; delete globalThis.createImageBitmap } }
}
const fileInput = app => find(app.container, n => n.tagName === 'INPUT' && (n.attributes.type === 'file' || n.type === 'file'))[0]
function pick(app, file) {
  const el = fileInput(app)
  el.files = [file]
  dispatch(app.container, el, 'change', { target: el })
}
const photo = (type = 'image/png', size = 3_000_000) => ({ name: 'p', type, size })
const hangingChat = real => (url, init = {}) => String(url).startsWith('/api/v1/public/chat')
  ? new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
  : real(url, init)

test('CHAT-11: pickImageError accepts JPG/PNG/WebP up to exactly 5 MB', () => {
  assert.equal(pickImageError(photo('image/jpeg', 5 * 1024 * 1024)), null)
  assert.equal(pickImageError(photo('image/webp', 1)), null)
  assert.equal(pickImageError(photo('image/jpeg', 5 * 1024 * 1024 + 1)), 'chat.imageTooBig')
  assert.equal(pickImageError(photo('image/gif', 10)), 'chat.imageType')
  assert.equal(pickImageError(photo('application/pdf', 10)), 'chat.imageType')
})

test('CHAT-09: the head has icon buttons named Phóng to / Thu nhỏ and Đóng trợ lý, with no visible text', async () => {
  storage()
  const app = await boot('/phong')
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => byLabel(app, 'Phóng to'), 'open')
    assert.equal(byLabel(app, 'Phóng to').textContent, '')
    assert.equal(byLabel(app, 'Đóng trợ lý').textContent, '')
    dispatch(app.container, byLabel(app, 'Phóng to'), 'click')
    await until(() => byLabel(app, 'Thu nhỏ'), 'restore icon')
    dispatch(app.container, byLabel(app, 'Thu nhỏ'), 'click')
    await until(() => byLabel(app, 'Đóng trợ lý'), 'floating panel restored')
    dispatch(app.container, byLabel(app, 'Đóng trợ lý'), 'click')
    await until(() => panel(app) === undefined, 'closed')
  } finally { await app.stop() }
})

test('CHAT-11: a picked image is shrunk to 1568 px JPEG, previewed, sent once with the question, then the next question carries text only', async () => {
  storage()
  const canvas = fakeCanvas()
  let n = 0
  const app = await boot('/phong', () => ok({ reply: `Trả lời ${++n}` }))
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => fileInput(app), 'open')
    pick(app, photo())
    await until(() => byLabel(app, 'Bỏ ảnh'), 'preview shown')
    assert.deepEqual(canvas.drawn, [[1568, 500], ['image/jpeg', 0.85]])
    fill(app.container, input(app), 'Phòng giống ảnh này?')
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => logText(app).includes('Trả lời 1'), 'first reply')
    assert.deepEqual(JSON.parse(chatCalls(app.calls)[0].body), {
      messages: [{ role: 'user', content: 'Phòng giống ảnh này?' }], page: '/phong', image: { mediaType: 'image/jpeg', data: 'SU1H' },
    })
    assert.equal(byLabel(app, 'Bỏ ảnh'), undefined, 'the preview is cleared after sending')
    assert.equal(find(app.container, el => el.tagName === 'IMG' && el.attributes.src === 'data:image/jpeg;base64,SU1H').length, 1, 'the image shows in the history')
    await openAndAsk(app, 'Còn phòng khác?')
    await until(() => logText(app).includes('Trả lời 2'), 'second reply')
    const second = JSON.parse(chatCalls(app.calls)[1].body)
    assert.equal(second.image, undefined)
    assert.deepEqual(second.messages[0], { role: 'user', content: 'Phòng giống ảnh này?' })
  } finally { await app.stop(); canvas.restore() }
})

test('CHAT-11: a failed send puts the photo and the question back in the box, so sending again is the retry', async () => {
  storage()
  const canvas = fakeCanvas()
  const app = await boot('/phong', () => fail(500, 'INTERNAL', 'x'))
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => fileInput(app), 'open')
    pick(app, photo())
    await until(() => byLabel(app, 'Bỏ ảnh'), 'preview shown')
    fill(app.container, input(app), 'Phòng giống ảnh này?')
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => alertText(app).length > 0, 'error shown')
    assert.ok(byLabel(app, 'Bỏ ảnh'), 'the photo is back in the box')
    assert.equal(input(app).value, 'Phòng giống ảnh này?')
  } finally { await app.stop(); canvas.restore() }
})

test('CHAT-11: a wrong type or a file over 5 MB shows a message and attaches nothing; the remove button drops the image', async () => {
  storage()
  const canvas = fakeCanvas()
  const app = await boot('/phong')
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => fileInput(app), 'open')
    pick(app, photo('image/gif', 10))
    await until(() => alertText(app).includes('Chỉ nhận ảnh JPG, PNG hoặc WebP.'), 'type message')
    pick(app, photo('image/jpeg', 5 * 1024 * 1024 + 1))
    await until(() => alertText(app).includes('Ảnh phải nhỏ hơn 5 MB.'), 'size message')
    assert.equal(byLabel(app, 'Bỏ ảnh'), undefined)
    pick(app, photo())
    await until(() => byLabel(app, 'Bỏ ảnh'), 'attached')
    assert.equal(alertText(app), '')
    dispatch(app.container, byLabel(app, 'Bỏ ảnh'), 'click')
    await until(() => byLabel(app, 'Bỏ ảnh') === undefined, 'removed')
    await openAndAsk(app, 'Chỉ chữ')
    await until(() => chatCalls(app.calls).length === 1, 'sent')
    assert.equal(JSON.parse(chatCalls(app.calls)[0].body).image, undefined)
  } finally { await app.stop(); canvas.restore() }
})

test('CHAT-12: while waiting the round button is Stop; stopping cancels the request, keeps question and image, adds no history and shows no error', async () => {
  storage()
  const canvas = fakeCanvas()
  const app = await boot('/phong')
  const real = globalThis.fetch
  globalThis.fetch = hangingChat(real)
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => fileInput(app), 'open')
    pick(app, photo())
    await until(() => byLabel(app, 'Bỏ ảnh'), 'attached')
    fill(app.container, input(app), 'Hỏi rồi dừng')
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => byLabel(app, 'Dừng trả lời'), 'stop button')
    assert.equal(sendButton(app), undefined)
    assert.ok(isDisabled(byLabel(app, 'Đính kèm ảnh')))
    dispatch(app.container, byLabel(app, 'Dừng trả lời'), 'click')
    await until(() => sendButton(app), 'send button back')
    assert.equal(input(app).value, 'Hỏi rồi dừng')
    assert.ok(byLabel(app, 'Bỏ ảnh'), 'the image stays attached')
    assert.equal(find(app.container, el => el.tagName === 'LI' && String(el.attributes.class).includes('chat-widget-msg--user')).length, 0)
    assert.equal(alertText(app), '')
    globalThis.fetch = real
    dispatch(app.container, formOf(input(app)), 'submit')
    await until(() => logText(app).includes('3.000.000'), 'sent again')
    assert.equal(JSON.parse(chatCalls(app.calls).at(-1).body).image.data, 'SU1H')
  } finally { globalThis.fetch = real; await app.stop(); canvas.restore() }
})

test('CHAT-12: stopping a suggestion restores it immediately and ignores a late reply', async () => {
  storage()
  const app = await boot('/phong')
  const real = globalThis.fetch
  let finishRequest
  globalThis.fetch = (url, init) => String(url).startsWith('/api/v1/public/chat')
    ? new Promise(resolve => { finishRequest = () => resolve(real(url, { ...init, signal: undefined })) })
    : real(url, init)
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => input(app), 'open')
    dispatch(app.container, find(app.container, el => el.tagName === 'BUTTON' && el.textContent === 'Phòng dưới 4 triệu?')[0], 'click')
    await until(() => byLabel(app, 'Dừng trả lời'), 'stop')
    dispatch(app.container, byLabel(app, 'Dừng trả lời'), 'click')
    await until(() => input(app).value === 'Phòng dưới 4 triệu?', 'suggestion back in the box')
    assert.equal(alertText(app), '')
    finishRequest()
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(input(app).value, 'Phòng dưới 4 triệu?')
    assert.ok(!logText(app).includes('3.000.000'))
  } finally { globalThis.fetch = real; await app.stop() }
})

// ---------- CHAT-20..25 staff assistant (FE-CHAT-20..23) ----------
const staffCalls = calls => calls.filter(c => String(c.url).startsWith('/api/v1/staff/chat'))
const bossUser = { role: 'BOSS', id: 1, buildings: [] }
async function bootStaff(path, staffHandler, user = bossUser) {
  return boot(path, undefined, undefined, [{ prefix: '/staff/chat', method: 'POST', handler: staffHandler }], PublicLayout, user)
}

test('CHAT-25: staff page links /ql/... become links (no trailing dot, not /qlx); room links still work', () => {
  assert.deepEqual(splitRoomLinks('Xem /ql/hoa-don/9.'), [{ text: 'Xem ' }, { text: '/ql/hoa-don/9', href: '/ql/hoa-don/9' }, { text: '.' }])
  assert.deepEqual(splitRoomLinks('Mở /ql hoặc /ql/bao-cao'), [{ text: 'Mở ' }, { text: '/ql', href: '/ql' }, { text: ' hoặc ' }, { text: '/ql/bao-cao', href: '/ql/bao-cao' }])
  assert.deepEqual(splitRoomLinks('/qlx và a/ql'), [{ text: '/qlx và a' }, { text: '/ql', href: '/ql' }])
})

test('CHAT-20, CHAT-25: Boss gets the staff intro and suggestions; a tapped one goes to /staff/chat without roomId; links work, no room cards', async () => {
  storage()
  const app = await bootStaff('/phong/12', () => ok({ reply: 'Hóa đơn TT9 quá hạn, xem /ql/hoa-don/9. Phòng /phong/12 còn trống.' }))
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => input(app), 'open')
    assert.ok(logText(app).includes('Tôi đọc số liệu trong phạm vi của bạn'))
    assert.deepEqual(suggestionButtons(app), ['Doanh thu tháng này?', 'Hôm nay có việc gì?', 'Phòng nào còn trống?', 'Hóa đơn nào quá hạn?'])
    dispatch(app.container, find(app.container, el => el.tagName === 'BUTTON' && el.textContent === 'Hóa đơn nào quá hạn?')[0], 'click')
    await until(() => logText(app).includes('TT9'), 'reply')
    assert.equal(chatCalls(app.calls).length, 0, 'never the public bot')
    assert.deepEqual(JSON.parse(staffCalls(app.calls)[0].body), { messages: [{ role: 'user', content: 'Hóa đơn nào quá hạn?' }], page: '/phong/12' })
    assert.equal(find(app.container, el => el.tagName === 'A' && el.attributes.href === '/ql/hoa-don/9').length, 1)
    assert.equal(find(app.container, el => el.tagName === 'A' && el.attributes.class === 'chat-widget-room').length, 0)
    assert.ok(!app.calls.some(c => /\/public\/rooms\/12/.test(String(c.url))), 'no room card lookup')
  } finally { await app.stop() }
})

test('CHAT-21: a manager out of questions sees the staff limit text with the Reports link and no building phone', async () => {
  storage()
  const app = await bootStaff('/ql', () => fail(429, 'TOO_MANY_REQUESTS', 'x'), { role: 'MANAGER', id: 2, buildings: [] })
  try {
    await openAndAsk(app, 'Doanh thu?')
    await until(() => alertText(app).includes('Trợ lý đã hết lượt trong giờ này'), 'limit text')
    assert.equal(find(app.container, el => el.tagName === 'A' && el.attributes.href === '/ql/bao-cao').length, 1)
    assert.ok(!alertText(app).includes('Số điện thoại'))
  } finally { await app.stop() }
})

test('CHAT-20, LOC-01: the staff assistant stays Vietnamese even when English was chosen on the public pages', async () => {
  storage()
  store.set('rooms.lang', 'en')
  const app = await bootStaff('/ql', () => ok({ reply: 'ok' }))
  try {
    await until(() => find(app.container, el => el.tagName === 'BUTTON' && el.textContent === 'Hỏi trợ lý').length === 1, 'Vietnamese bubble')
    dispatch(app.container, find(app.container, el => el.tagName === 'BUTTON' && el.textContent === 'Hỏi trợ lý')[0], 'click')
    await until(() => logText(app).includes('Tôi đọc số liệu'), 'Vietnamese intro')
  } finally { await app.stop(); store.delete('rooms.lang') }
})

test('CHAT-30: a guest keeps the public room-advice bot (public intro, /public/chat)', async () => {
  storage()
  const app = await bootStaff('/phong', () => ok({ reply: 'never' }), { role: 'GUEST', id: 6, buildings: [] })
  try {
    await openAndAsk(app, 'Phòng nào rẻ?')
    await until(() => logText(app).includes('3.000.000'), 'public reply')
    assert.equal(staffCalls(app.calls).length, 0)
    assert.equal(chatCalls(app.calls).length, 1)
    assert.ok(logText(app).includes('Bạn muốn tìm phòng ở khu vực nào'))
  } finally { await app.stop() }
})
test('CHAT-27: staff questions carry the page path so "hóa đơn này" means the invoice on screen; an odd path is simply left out', async () => {
  storage()
  for (const [path, expected] of [['/ql/hoa-don/9', '/ql/hoa-don/9'], ['/ql/hop-dong/5', '/ql/hop-dong/5'], ['/ql/Hoa-Don/9', undefined]]) {
    const app = await bootStaff(path, () => ok({ reply: 'ok' }))
    try {
      await openAndAsk(app, 'Hóa đơn này sao chưa trả?')
      await until(() => staffCalls(app.calls).length === 1, path)
      assert.equal(JSON.parse(staffCalls(app.calls)[0].body).page, expected, path)
    } finally { await app.stop() }
  }
})

// ---------- CHAT-30..37 tenant assistant (FE-CHAT-30..33) ----------
const tenantCalls = calls => calls.filter(c => String(c.url).startsWith('/api/v1/me/chat'))
const tenantUser = { role: 'TENANT', id: 3, buildings: [] }
async function bootTenant(path, handler) {
  return boot(path, undefined, undefined, [{ prefix: '/me/chat', method: 'POST', handler }], PublicLayout, tenantUser)
}

test('CHAT-35: tenant page links /thue/... become links', () => {
  assert.deepEqual(splitRoomLinks('Trả tại /thue/hoa-don/7.'), [{ text: 'Trả tại ' }, { text: '/thue/hoa-don/7', href: '/thue/hoa-don/7' }, { text: '.' }])
  assert.deepEqual(splitRoomLinks('/thuex'), [{ text: '/thuex' }])
})

test('CHAT-30, CHAT-37: a tenant gets the tenant intro and suggestions; a tapped one goes to /me/chat with the page; /thue links and room cards work', async () => {
  storage()
  const app = await bootTenant('/thue/hoa-don/7', () => ok({ reply: 'Hóa đơn TT7 còn nợ, trả tại /thue/hoa-don/7. Phòng /phong/101 còn trống.' }))
  try {
    dispatch(app.container, toggle(app), 'click')
    await until(() => input(app), 'open')
    assert.ok(logText(app).includes('Tôi xem được hóa đơn, hợp đồng, điện nước'))
    assert.deepEqual(suggestionButtons(app), ['Tôi còn nợ hóa đơn nào?', 'Hợp đồng của tôi đến khi nào?', 'Tháng trước tôi dùng bao nhiêu điện nước?', 'Yêu cầu của tôi đang thế nào?'])
    dispatch(app.container, find(app.container, el => el.tagName === 'BUTTON' && el.textContent === 'Tôi còn nợ hóa đơn nào?')[0], 'click')
    await until(() => logText(app).includes('TT7'), 'reply')
    assert.equal(chatCalls(app.calls).length + staffCalls(app.calls).length, 0, 'never the public or staff bot')
    assert.deepEqual(JSON.parse(tenantCalls(app.calls)[0].body), { messages: [{ role: 'user', content: 'Tôi còn nợ hóa đơn nào?' }], page: '/thue/hoa-don/7' })
    assert.equal(find(app.container, el => el.tagName === 'A' && el.attributes.href === '/thue/hoa-don/7').length, 1)
    assert.ok(app.calls.some(c => /\/public\/rooms\/101/.test(String(c.url))), 'room card lookup for the linked room (CHAT-34)')
  } finally { await app.stop() }
})

test('CHAT-31: a tenant out of questions sees the tenant limit text with a link to /thue and no building phone', async () => {
  storage()
  const app = await bootTenant('/thue', () => fail(429, 'TOO_MANY_REQUESTS', 'x'))
  try {
    await openAndAsk(app, 'Hóa đơn?')
    await until(() => alertText(app).includes('Trợ lý đã hết lượt trong giờ này'), 'limit text')
    assert.equal(find(app.container, el => el.tagName === 'A' && el.attributes.href === '/thue').length >= 1, true)
    assert.ok(!alertText(app).includes('Số điện thoại'))
  } finally { await app.stop() }
})


// CHAT-07 (owner 20/12/2026): the thread survives a reload in the same tab, images excluded.
test('CHAT-07: history is saved per mode and account, without images, and reloads from sessionStorage', () => {
  const store = new Map()
  globalThis.sessionStorage = {
    getItem: key => store.has(key) ? store.get(key) : null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  }
  const { chatHistoryKey, loadChatHistory, saveChatHistory } = mod('features/public/chat.ts')
  const key = chatHistoryKey('tenant', 7)
  assert.equal(key, 'rooms-chat-tenant-7')
  assert.notEqual(key, chatHistoryKey('tenant', 8))
  assert.equal(chatHistoryKey('public'), 'rooms-chat-public-guest')

  assert.deepEqual(loadChatHistory(key), [])
  saveChatHistory(key, [{ role: 'user', content: 'Phòng 101 bao nhiêu?', imageUrl: 'data:image/jpeg;base64,AAAA' }])
  assert.deepEqual(loadChatHistory(key), [{ role: 'user', content: 'Phòng 101 bao nhiêu?' }])

  saveChatHistory(key, [])
  assert.deepEqual(loadChatHistory(key), [])

  store.set(key, 'not json')
  assert.deepEqual(loadChatHistory(key), [])
  delete globalThis.sessionStorage
})
