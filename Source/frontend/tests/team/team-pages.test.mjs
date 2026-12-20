import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import { alerts, buttonByText, byName, dispatch, draftFirst, fail, fakeFetch, fill, find, isDisabled, loadModule, mount, ok, until } from '../p2/public-dom.mjs'

const require = createRequire(import.meta.url)
const h = require('react').createElement
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
const { MemoryRouter, Route, Routes } = require('react-router')
const mod = path => loadModule(draftFirst('src/' + path))
const { StaffLayout } = mod('layouts/StaffLayout.tsx')
const { TeamGroupPage } = mod('pages/staff/TeamGroupPage.tsx')
const { TasksPage } = mod('pages/staff/TasksPage.tsx')
const { ViewingsPage } = mod('pages/staff/ViewingsPage.tsx')
const { AuthContext } = mod('app/auth-context.ts')
const { I18nProvider } = mod('shared/i18n/index.ts')
const { setAccessToken } = mod('shared/api.ts')
const { editTeamDraft, mentionQuery, insertMention, mentionsForSend } = mod('features/team/team-mentions.ts')

const boss = { id: 1, fullName: 'Chủ An', role: 'BOSS', buildings: [] }
const manager = { id: 2, fullName: 'Huy Lâm', role: 'MANAGER', buildings: [{ id: 5, code: 'CG01', name: 'Cầu Giấy' }] }
const people = [boss, manager].map(user => ({ userId: user.id, role: user.role, fullName: user.fullName }))
const candidate = { userId: 3, role: 'MANAGER', fullName: 'Mai Lan' }
const now = new Date().toISOString()
const group = { id: 10, kind: 'GROUP', title: 'Nhóm Rooms', unread: 0, lastMessageAt: now }
const dm = { id: 20, kind: 'BOT_DM', title: 'Bot nhắc việc', unread: 0, lastMessageAt: now }
const msg = (id, body, extra = {}) => ({ id, body, threadId: 10, kind: 'TEXT', mine: false, senderName: 'Huy Lâm', hasImage: false, imageExpired: false, createdAt: now, payload: null, proposalState: null, ...extra })
const task = (id, title, extra = {}) => ({ id, title, assigneeId: 2, assigneeName: manager.fullName, buildingId: null, buildingCode: null, dueDate: null, repeat: 'NONE', doneAt: null, doneToday: false, isActive: true, overdue: false, group: 'today', canDone: true, canEdit: true, ...extra })
const team = '/staff/team'
const text = app => app.container.textContent
// A conversation row also carries its time and subtitle, so it is found by its title element.
const rail = (app, label) => find(app.container, el => el.tagName === 'BUTTON' && /team-rail-item/.test(el.getAttribute('class') ?? '')
  && find(el, child => /team-rail-title/.test(child.getAttribute?.('class') ?? '') && child.textContent.trim() === label).length > 0)[0]
const button = (app, label) => buttonByText(app.container, label) ?? rail(app, label)
const aria = (app, label) => find(app.container, el => el.getAttribute('aria-label') === label)[0]
const click = (app, node) => { assert.ok(node); dispatch(app.container, node, 'click') }
const input = app => byName(app.container, 'teamMessage')

test('TEAM-03/15/23: Enter submits, Ctrl+Enter replaces the selection with a newline, IME keeps Enter', () => {
  const { chatKeyDown } = mod('features/public/chat-input.ts')
  let submitted = 0, changed = 0
  const field = { tagName: 'TEXTAREA', value: 'abcd', selectionStart: 1, selectionEnd: 3,
    setRangeText(value, start, end) { this.value = this.value.slice(0, start) + value + this.value.slice(end) },
    dispatchEvent(event) { assert.equal(event.type, 'input'); changed++ } }
  const key = { key: 'Enter', target: field, nativeEvent: {}, preventDefault() {}, currentTarget: { requestSubmit() { submitted++ } } }
  chatKeyDown(key)
  chatKeyDown({ ...key, ctrlKey: true })
  chatKeyDown({ ...key, nativeEvent: { isComposing: true } })
  chatKeyDown({ ...key, defaultPrevented: true })
  assert.deepEqual([field.value, submitted, changed], ['a\nd', 1, 1])
})

test('TEAM-15/18: paste a screenshot into Rio from clipboard items', async t => {
  const app = await boot(t, { user: boss, threads: [group, dm] })
  await until(() => button(app, dm.title), 'Rio tab')
  click(app, button(app, dm.title))
  await until(() => aria(app, 'Câu hỏi riêng'), 'Rio composer')
  const file = new File(['pixels'], 'capture.png', { type: 'image/png' })
  dispatch(app.container, input(app), 'paste', { clipboardData: { files: [], items: [{ kind: 'file', getAsFile: () => file }] } })
  await until(() => text(app).includes('capture.png'), 'pasted private attachment')
  assert.ok(!isDisabled(button(app, 'Gửi')))
})

test('INQ-03/04: group notices link the recipient to the original customer inquiry', async t => {
  const notice = recipientId => ({ type: 'public_inquiry', inquiryId: recipientId + 40, recipientId })
  const app = await boot(t, { histories: { 10: [
    msg(3, 'Yêu cầu tư vấn #42', { kind: 'BOT', payload: notice(manager.id) }),
    msg(2, 'Yêu cầu tư vấn #41', { kind: 'BOT', payload: notice(boss.id) }),
  ] } })
  const link = id => find(app.container, el => el.getAttribute('href') === '/ql/yeu-cau?tab=public&inquiryId=' + id)
  await until(() => link(42).length, 'recipient link from the bot notice')
  assert.equal(link(41).length, 0)
})
function submit(app, field) {
  let form = field
  while (form && form.tagName !== 'FORM') form = form.parentNode
  assert.ok(form)
  dispatch(app.container, form, 'submit')
}
const callsTo = (app, path, method = 'GET') => app.calls.filter(c => c.method === method && c.url.split('?')[0] === '/api/v1' + path)
const data = call => JSON.parse(call.body)
const option = (el, value) => find(el, node => node.tagName === 'OPTION' && node.textContent.includes(value))[0]
const select = (app, el, value) => { el.value = value; dispatch(app.container, el, 'change') }
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

async function boot(t, { path = '/ql/nhom', user = manager, threads = [group, dm], tasks = [], histories = {}, rules = [] } = {}) {
  const sockets = new Map()
  t.mock.method(require('socket.io-client'), 'io', (url, opts) => {
    const listeners = new Map()
    const socket = { active: false, connected: false, on(name, fn) { listeners.set(name, fn); return this },
      connect() { this.active = true; return this }, disconnect() { this.active = false; return this },
      removeAllListeners() { listeners.clear() } }
    sockets.set(url, { socket, auth: opts.auth, emit: (name, value) => listeners.get(name)?.(value) })
    return socket
  })
  const live = { threads: threads.map(r => ({ ...r })), tasks, histories }
  const calls = fakeFetch([...rules,
    ...threads.flatMap(th => [
      { prefix: team + '/threads/' + th.id + '/messages', method: 'GET', handler: () => ok({ messages: live.histories[th.id] ?? [], hasMore: false }) },
      { prefix: team + '/threads/' + th.id + '/read', method: 'POST', handler: () => {
        live.threads.find(r => r.id === th.id).unread = 0
        return ok({ ok: true })
      } },
    ]),
    { prefix: team + '/threads', method: 'GET', handler: () => ok({ threads: live.threads, directMessaging: true }) },
    { prefix: team + '/members', method: 'GET', handler: () => ok({ members: people, ...(user.role === 'BOSS' && { candidates: [candidate] }) }) },
    { prefix: team + '/contacts', method: 'GET', handler: () => ok({ contacts: [...people, candidate].filter(p => p.userId !== user.id) }) },
    { prefix: '/staff/tasks', method: 'GET', handler: c => {
      const q = new URL(c.url, 'http://rooms.local').searchParams
      return ok({ tasks: live.tasks.filter(r => (!q.has('view') || q.get('view') === r.group) && (!q.has('assigneeId') || Number(q.get('assigneeId')) === r.assigneeId)) })
    } },
    { prefix: '/buildings', method: 'GET', handler: () => ok([{ id: 5, code: 'CG01', name: 'Cầu Giấy', managerId: 2, isActive: true }], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/staff/chat/conversations', handler: () => ok([], { page: 1, limit: 1, total: 0, unreadCount: 0 }) },
    { prefix: '/me/notifications', handler: () => ok([], { page: 1, limit: 10, total: 0, unreadCount: 0 }) },
  ])
  setAccessToken('team-test-token')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const routes = h(Routes, null, h(Route, { path: '/ql', element: h(StaffLayout) },
    h(Route, { path: 'nhom', element: h(TeamGroupPage) }), h(Route, { path: 'viec', element: h(TasksPage) }),
    h(Route, { path: 'lich-hen', element: h(ViewingsPage) })))
  const router = h(MemoryRouter, { initialEntries: [path] }, routes)
  const view = await mount(h(QueryClientProvider, { client }, h(I18nProvider, { locale: 'vi' },
    h(AuthContext.Provider, { value: { status: 'ready', user } }, router))))
  t.after(async () => { await view.stop(); client.clear(); setAccessToken(null) })
  return { ...view, live, calls, get edge() { return sockets.get('/team') }, sockets }
}

const directWith = (id, peer) => ({ id, kind: 'STAFF_DM', title: peer.fullName,
  peer: { userId: peer.id, fullName: peer.fullName }, canSend: true, unread: 0, lastMessageId: null, lastMessageAt: null })

test('TEAM-03/15/23: reply selection survives retry, cancels separately from text and stays in its thread', async t => {
  const stored = { messageId: 4, author: 'Rio', excerpt: 'Thông báo trước đó' }
  let attempts = 0
  const app = await boot(t, { histories: { 10: [msg(8, 'Đã xem', { payload: { quote: stored } })], 20: [msg(9, 'Tin nhắc')] },
    rules: [{ prefix: team + '/messages', method: 'POST', handler: () => ++attempts === 1
      ? fail(503, 'UNAVAILABLE', 'Thử lại') : ok({ message: msg(10, 'OK') }) }] })
  await until(() => aria(app, 'Trả lời'), 'reply action')
  assert.ok(text(app).includes(stored.excerpt))
  click(app, aria(app, 'Trả lời'))
  fill(app.container, input(app), 'OK')
  click(app, aria(app, 'Hủy trả lời'))
  assert.equal(input(app).value, 'OK')
  click(app, aria(app, 'Trả lời'))
  submit(app, input(app))
  await until(() => alerts(app.container).includes('Thử lại'), 'failed reply')
  assert.ok(aria(app, 'Hủy trả lời'))
  submit(app, input(app))
  await until(() => !aria(app, 'Hủy trả lời'), 'reply sent')
  assert.deepEqual(callsTo(app, team + '/messages', 'POST').map(data), Array(2).fill({ body: 'OK', replyToMessageId: 8 }))
  click(app, aria(app, 'Trả lời'))
  click(app, button(app, dm.title))
  await until(() => text(app).includes('Tin nhắc'), 'read only thread')
  assert.equal(!!aria(app, 'Trả lời'), false)
  click(app, button(app, group.title))
  await until(() => aria(app, 'Trả lời'), 'group again')
  assert.equal(!!aria(app, 'Hủy trả lời'), false)
})

test('TEAM-15/23: a Boss reply to a photo uses the selected private thread endpoint', async t => {
  const direct = directWith(33, manager)
  const app = await boot(t, { user: boss, threads: [group, dm, direct],
    histories: { 20: [msg(30, 'Lời nhắc')], 33: [msg(40, null, { imageExpired: true })] },
    rules: [20, 33].map(id => ({ prefix: team + '/threads/' + id + '/messages', method: 'POST', handler: () => ok({ message: msg(50, 'OK') }) })) })
  for (const [thread, source] of [[direct, 40], [dm, 30]]) {
    await until(() => button(app, thread.title), 'private tab')
    click(app, button(app, thread.title))
    const expectedText = source === 40 ? 'Ảnh đã hết hạn' : 'Lời nhắc'
    await until(() => find(app.container, el => el.getAttribute('class') === 'team-bubble' && el.textContent.includes(expectedText)).length > 0, 'selected private history')
    click(app, aria(app, 'Trả lời'))
    if (source === 40) assert.ok(text(app).includes('Ảnh'))
    fill(app.container, input(app), 'OK')
    submit(app, input(app))
    await until(() => !aria(app, 'Hủy trả lời'), 'sent private reply')
    const [call] = callsTo(app, team + '/threads/' + thread.id + '/messages', 'POST')
    assert.deepEqual(data(call), { body: 'OK', replyToMessageId: source })
  }
})

test('TEAM-23: a private chat shows the manager’s assigned buildings', async t => {
  const direct = directWith(33, { id: 8, fullName: 'Hoàng Thị Lan' })
  direct.peer.buildingNames = ['Hà Đông', 'Thanh Xuân']
  const app = await boot(t, { threads: [group, dm, direct] })
  await until(() => button(app, direct.title), 'staff tab')
  click(app, button(app, direct.title))
  const badges = () => find(app.container, el => el.getAttribute('class') === 'team-peer-badge').map(el => el.textContent)
  await until(() => badges().length, 'building badges')
  assert.deepEqual(badges(), ['Hà Đông', 'Thanh Xuân'])
  assert.equal(aria(app, 'Đổi tên bot'), undefined)
})

test('TEAM-23: group stays selected with its draft when the first incoming conversation sorts ahead of it', async t => {
  const app = await boot(t)
  await until(() => input(app), 'group composer')
  fill(app.container, input(app), 'Mình đang soạn')
  const incoming = { ...directWith(33, boss), unread: 1, lastMessageId: 45, lastMessageAt: now }
  app.live.threads.unshift(incoming)
  app.edge.emit('message', msg(45, 'Mới', { threadId: incoming.id, senderId: boss.id }))
  await until(() => aria(app, boss.fullName + ', 1 tin chưa đọc'), 'unopened DM')
  assert.equal(button(app, group.title).getAttribute('aria-pressed'), 'true')
  assert.equal(input(app).value, 'Mình đang soạn')
})

test('TEAM-23: a server without direct messaging keeps the sender, mention and roster names as plain labels', async t => {
  const message = msg(29, '@Lan ơi', { senderId: boss.id, senderName: boss.fullName,
    payload: { type: 'mentions', mentions: [{ userId: 7, start: 0, end: 4 }] } })
  const app = await boot(t, { histories: { 10: [message] }, rules: [
    { prefix: team + '/threads?', method: 'GET', handler: () => ok({ threads: [group, dm] }) },
  ] })
  await until(() => text(app).includes(message.body), 'chat available on the previous API')
  assert.equal(aria(app, 'Nhắn với ' + boss.fullName), undefined)
  assert.equal(aria(app, 'Nhắn với Lan'), undefined)
  click(app, button(app, 'Thành viên'))
  await until(() => text(app).includes('Trong nhóm (2)'), 'roster on the previous API')
  assert.equal(aria(app, 'Nhắn với ' + boss.fullName), undefined)
})

test('TEAM-23: an incoming first DM adds its own unread dot without switching tabs; reading clears just that tab', async t => {
  const first = { ...directWith(30, boss), unread: 1, lastMessageId: 64, lastMessageAt: now }
  const other = { ...directWith(31, { id: 7, fullName: 'Lan' }), unread: 2, lastMessageAt: now }
  const received = msg(64, 'Tin riêng đầu tiên', { threadId: 30, senderId: boss.id, senderName: boss.fullName })
  const app = await boot(t, { threads: [group, dm, other], rules: [
    { prefix: team + '/threads/30/messages', method: 'GET', handler: () => ok({ messages: [received], hasMore: false }) },
    { prefix: team + '/threads/30/read', method: 'POST', handler: c => {
      assert.deepEqual(data(c), { throughMessageId: received.id }); first.unread = 0; return ok({ ok: true })
    } },
  ] })
  await until(() => button(app, dm.title), 'bot tab')
  click(app, button(app, dm.title))
  await until(() => text(app).includes('Rio gửi lời nhắc'), 'open reminder inbox')
  assert.equal(button(app, boss.fullName), undefined)
  app.live.threads.push(first)
  app.edge.emit('message', received)
  app.edge.emit('message', received)
  await until(() => aria(app, boss.fullName + ', 1 tin chưa đọc'), 'first message creates a tab with an unread label')
  const tab = aria(app, boss.fullName + ', 1 tin chưa đọc')
  assert.equal(find(tab, el => el.getAttribute('class') === 'team-unread-dot').length, 1)
  assert.equal(tab.getAttribute('aria-pressed'), 'false')
  assert.equal(button(app, dm.title).getAttribute('aria-pressed'), 'true')
  assert.equal(callsTo(app, team + '/threads/30/read', 'POST').length, 0)
  assert.ok(!text(app).includes(received.body))
  click(app, tab)
  await until(() => callsTo(app, team + '/threads/30/read', 'POST').length && text(app).includes(received.body), 'read direct message')
  await until(() => !aria(app, boss.fullName + ', 1 tin chưa đọc'), 'dot clears after reading')
  assert.ok(aria(app, 'Lan, 2 tin chưa đọc'))
  assert.equal(callsTo(app, team + '/threads/31/read', 'POST').length, 0)
})

test('TEAM-23: a reader scrolling through older DMs keeps the dot until the latest message is visible', async t => {
  const thread = { ...directWith(30, boss), lastMessageId: 64, lastMessageAt: now }
  const first = msg(64, 'Tin trước', { threadId: 30, senderId: boss.id, senderName: boss.fullName })
  const app = await boot(t, { threads: [group, dm, thread], histories: { 30: [first] } })
  await until(() => button(app, boss.fullName), 'existing DM tab')
  click(app, button(app, boss.fullName))
  await until(() => text(app).includes(first.body), 'direct history')
  const log = find(app.container, el => el.getAttribute('class') === 'team-scroll')[0]
  Object.assign(log, { scrollTop: 50, scrollHeight: 900, clientHeight: 200 }); dispatch(log, log, 'scroll')
  const fresh = { ...first, id: 65, body: 'Tin riêng vừa đến' }
  app.live.histories[30].unshift(fresh)
  Object.assign(app.live.threads.find(t => t.id === 30), { unread: 1, lastMessageId: fresh.id, lastMessageAt: fresh.createdAt })
  app.edge.emit('message', fresh)
  await until(() => text(app).includes(fresh.body) && aria(app, boss.fullName + ', 1 tin chưa đọc'), 'unread while reading old messages')
  assert.equal(callsTo(app, team + '/threads/30/read', 'POST').length, 0)
  log.scrollTop = 700; dispatch(log, log, 'scroll')
  await until(() => callsTo(app, team + '/threads/30/read', 'POST').length, 'read through the visible message')
  assert.deepEqual(data(callsTo(app, team + '/threads/30/read', 'POST')[0]), { throughMessageId: fresh.id })
})

test('TEAM-05/23: polling a newer direct message ID refreshes history even with the same timestamp', async t => {
  const thread = { ...directWith(30, boss), lastMessageId: 64, lastMessageAt: now }
  const first = msg(64, 'Tin cũ', { threadId: 30, senderId: boss.id, senderName: boss.fullName })
  const latest = { ...first, id: 65, body: 'Tin mới chưa đến qua socket' }
  const app = await boot(t, { threads: [group, dm, thread], histories: { 30: [first] } })
  await until(() => button(app, boss.fullName), 'direct conversation')
  click(app, button(app, boss.fullName))
  await until(() => text(app).includes(first.body), 'earlier direct message')
  app.live.histories[30].unshift(latest)
  Object.assign(app.live.threads.find(row => row.id === 30), { lastMessageId: latest.id, unread: 1 })
  // Invalidate only the list so history reconciliation must do the work.
  app.edge.emit('read', { threadId: 30 })
  await until(() => callsTo(app, team + '/threads/30/read', 'POST').length, 'read the newly fetched message')
  assert.deepEqual(data(callsTo(app, team + '/threads/30/read', 'POST')[0]), { throughMessageId: latest.id })
  assert.ok(text(app).includes(latest.body))
})

function stubDirectPhotoResize(t, decoded) {
  const originalBitmap = globalThis.createImageBitmap
  globalThis.createImageBitmap = async file => {
    decoded.push(file.name)
    return { width: 1200, height: 2400, close() {} }
  }
  t.after(() => {
    if (originalBitmap) globalThis.createImageBitmap = originalBitmap
    else delete globalThis.createImageBitmap
  })
  const create = document.createElement.bind(document)
  t.mock.method(document, 'createElement', node => node === 'canvas' ? {
    getContext: () => ({ drawImage() {} }),
    toBlob(callback, type) { callback(new Blob(['a resized image'], { type })) },
  } : create(node))
}

const directUpload = 'https://photos.example.test/upload'
const testPhotoSignature = n => ({ type: 'authenticated', overwrite: false, backup: false, publicId: 'private-' + n,
  folderParameter: 'folder', folder: 'team/30', allowedFormats: 'jpg,png,webp', tags: 'team', timestamp: 42,
  apiKey: 'fixture', signature: 'fixture', uploadUrl: directUpload })
const imageFile = n => new File(['image'], `anh-${n}.jpg`, { type: 'image/jpeg' })
const photoChooser = app => find(app.container, el => el.tagName === 'INPUT' && el.type === 'file')[0]

test('TEAM-18/23: up to five photos keep their selection order; a failed upload keeps the draft and retries only the rest', async t => {
  let signed = 0
  const uploaded = []
  const decoded = []
  const path = team + '/threads/30/messages'
  const app = await boot(t, { threads: [group, dm, directWith(30, boss)], rules: [
    { prefix: team + '/threads/30/photo-sign', method: 'POST', handler: () => ok(testPhotoSignature(++signed)) },
    { prefix: path, method: 'POST', handler: () => ok({ message: msg(90, 'Hình kiểm tra', { threadId: 30, mine: true }) }) },
  ] })
  stubDirectPhotoResize(t, decoded)
  const appFetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url !== directUpload) return appFetch(url, init)
    assert.equal(init.credentials, 'omit')
    const publicId = init.body.get('public_id')
    uploaded.push(publicId)
    if (publicId === 'private-3') return Response.json({}, { status: 503 })
    return Response.json({ asset_id: publicId, public_id: publicId, version: 1, format: 'jpg' })
  })
  await until(() => button(app, boss.fullName), 'direct tab')
  click(app, button(app, boss.fullName))
  await until(() => aria(app, 'Tin nhắn riêng') && photoChooser(app), 'direct photo chooser')
  const picker = photoChooser(app)
  assert.ok(picker.multiple || picker.hasAttribute('multiple'))
  picker.files = [1, 2, 3, 4, 5, 6].map(imageFile)
  dispatch(app.container, picker, 'change')
  await until(() => alerts(app.container).some(error => error.includes('tối đa 5 ảnh')), 'reject the sixth photo')
  assert.equal(signed, 0)
  assert.equal(aria(app, 'Bỏ ảnh anh-1.jpg'), undefined)
  picker.files = [1, 2, 3, 4, 5].map(imageFile)
  dispatch(app.container, picker, 'change')
  await until(() => text(app).includes('5/5 ảnh'), 'five photos selected')
  click(app, aria(app, 'Bỏ ảnh anh-2.jpg'))
  await until(() => text(app).includes('4/5 ảnh'), 'one removed')
  picker.files = [imageFile(6)]
  dispatch(app.container, picker, 'change')
  fill(app.container, input(app), '  Hình kiểm tra  ')
  await until(() => text(app).includes('5/5 ảnh') && !isDisabled(button(app, 'Gửi')), 'draft ready')
  submit(app, input(app))
  await until(() => alerts(app.container).some(error => error.includes('anh-4.jpg')), 'failed third photo names the source file')
  assert.equal(callsTo(app, path, 'POST').length, 0)
  assert.equal(input(app).value, '  Hình kiểm tra  ')
  assert.ok(text(app).includes('5/5 ảnh'))
  submit(app, input(app))
  await until(() => callsTo(app, path, 'POST').length, 'send all five as one message')
  assert.deepEqual(decoded, ['anh-1.jpg', 'anh-3.jpg', 'anh-4.jpg', 'anh-4.jpg', 'anh-5.jpg', 'anh-6.jpg'])
  assert.deepEqual(uploaded, [1, 2, 3, 4, 5, 6].map(n => 'private-' + n))
  assert.deepEqual(data(callsTo(app, path, 'POST')[0]), { body: 'Hình kiểm tra',
    images: [1, 2, 4, 5, 6].map(n => ({ assetId: 'private-' + n, publicId: 'private-' + n, version: 1, format: 'jpg' })) })
  await until(() => input(app).value === '' && !text(app).includes('5/5 ảnh'), 'clear the successful draft')
})

test('TEAM-18/23: history displays each photo separately and does not request an expired slot', async t => {
  const picture = msg(88, 'Ba ảnh', { threadId: 30, senderId: boss.id, hasImage: false, imageExpired: true,
    images: [{ position: 1, expired: true }, { position: 2, expired: false }, { position: 3, expired: false }] })
  const app = await boot(t, { threads: [group, dm, directWith(30, boss)], histories: { 30: [picture] }, rules: [
    { prefix: team + '/messages/88/images/2', handler: () => ok({ url: '/signed/slot-2', expiresAt: new Date(Date.now() + 15000).toISOString() }) },
    { prefix: team + '/messages/88/images/3', handler: () => ok({ url: '/signed/slot-3', expiresAt: new Date(Date.now() + 15000).toISOString() }) },
  ] })
  await until(() => button(app, boss.fullName), 'direct tab')
  click(app, button(app, boss.fullName))
  await until(() => find(app.container, el => el.tagName === 'IMG' && el.getAttribute('src') === '/signed/slot-3').length, 'attachments loaded')
  assert.ok(text(app).includes('Ảnh 1 đã hết hạn'))
  await until(() => find(app.container, el => el.tagName === 'IMG' && el.getAttribute('src') === '/signed/slot-2').length, 'second image')
  assert.equal(callsTo(app, team + '/messages/88/images/1').length, 0)
  assert.equal(callsTo(app, team + '/messages/88/images/2').length, 1)
  assert.equal(callsTo(app, team + '/messages/88/images/3').length, 1)
})

test('TEAM-18: an image that fails to load can be retried', async t => {
  let attempts = 0
  const app = await boot(t, { histories: { 10: [msg(5, null, { hasImage: true })] }, rules: [
    { prefix: team + '/messages/5/image', handler: () => ++attempts === 1
      ? fail(503, 'SERVICE_UNAVAILABLE', 'Không tải được ảnh')
      : ok({ url: '/signed/retry', expiresAt: new Date(Date.now() + 15000).toISOString() }) },
  ] })
  await until(() => button(app, 'Không tải được ảnh · Thử lại'), 'retry button')
  click(app, button(app, 'Không tải được ảnh · Thử lại'))
  await until(() => find(app.container, el => el.tagName === 'IMG' && el.getAttribute('src') === '/signed/retry').length, 'retried image')
  assert.equal(attempts, 2)
})

test('TEAM-18/23: switching tabs cancels a private upload before a message is sent', async t => {
  const app = await boot(t, { threads: [group, dm, directWith(30, boss)], rules: [
    { prefix: team + '/threads/30/photo-sign', method: 'POST', handler: () => ok(testPhotoSignature(1)) },
  ] })
  stubDirectPhotoResize(t, [])
  const appFetch = globalThis.fetch
  let uploadSignal
  let complete
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url !== directUpload) return appFetch(url, init)
    uploadSignal = init.signal
    return new Promise(resolve => { complete = resolve })
  })
  await until(() => button(app, boss.fullName), 'direct tab')
  click(app, button(app, boss.fullName))
  await until(() => aria(app, 'Tin nhắn riêng') && photoChooser(app), 'direct chooser')
  photoChooser(app).files = [imageFile(1)]
  dispatch(app.container, photoChooser(app), 'change')
  await until(() => input(app) && !isDisabled(button(app, 'Gửi')), 'photo-only send ready')
  submit(app, input(app))
  await until(() => uploadSignal, 'private upload')
  click(app, button(app, group.title))
  await until(() => uploadSignal.aborted, 'upload canceled on tab switch')
  complete(Response.json({ asset_id: 'one', public_id: 'private-1', version: 1, format: 'jpg' }))
  await until(() => input(app) && button(app, group.title).getAttribute('aria-pressed') === 'true', 'back to group')
  assert.equal(callsTo(app, team + '/threads/30/messages', 'POST').length, 0)
  assert.equal(callsTo(app, team + '/messages', 'POST').length, 0)
})

for (const inGroup of [true, false]) {
  test(`TEAM-19/23: a manager can select a contact outside Nhóm Rooms from Thành viên (in group: ${inGroup})`, async t => {
    const peer = { id: candidate.userId, fullName: candidate.fullName }
    const thread = directWith(32, peer)
    const app = await boot(t, { threads: inGroup ? [group, dm] : [dm], rules: [
      { prefix: team + '/threads/direct/' + peer.id, method: 'POST', handler: () => {
        app.live.threads.push(thread)
        return ok({ thread })
      } },
      { prefix: team + '/threads/32/messages', method: 'GET', handler: () => ok({ messages: [], hasMore: false }) },
    ] })
    await until(() => button(app, 'Thành viên'), 'member picker')
    click(app, button(app, 'Thành viên'))
    await until(() => aria(app, 'Nhắn với ' + peer.fullName), 'active manager outside the group is listed')
    assert.equal(text(app).includes('Trong nhóm (2)'), inGroup)
    assert.equal(callsTo(app, team + '/members').length > 0, inGroup)
    assert.equal(aria(app, 'Nhắn với ' + manager.fullName), undefined)
    click(app, aria(app, 'Nhắn với ' + peer.fullName))
    await until(() => aria(app, 'Tin nhắn riêng'), 'new direct tab')
    assert.equal(button(app, peer.fullName).getAttribute('aria-pressed'), 'true')
  })
}

for (const [viewer, peer] of [[boss, manager], [manager, boss], [manager, { id: 6, fullName: 'Quản lý Hà Đông' }]]) {
  test(`TEAM-23: ${viewer.id} opens the same tab from account ${peer.id}'s name on each visit`, async t => {
    const direct = directWith(32, peer)
    const app = await boot(t, { user: viewer, histories: { 10: [msg(4, 'Xin chào', { senderId: peer.id, senderName: peer.fullName })] }, rules: [
      { prefix: team + '/threads/direct/' + peer.id, method: 'POST', handler: () => {
        app.live.threads.push(direct); return ok({ thread: direct })
      } },
      { prefix: team + '/threads/32/messages', method: 'GET', handler: () => ok({ messages: [], hasMore: false }) },
    ] })
    const author = () => find(app.container, el => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Nhắn với ' + peer.fullName)[0]
    await until(author, 'group sender name'); click(app, author())
    await until(() => aria(app, 'Tin nhắn riêng'), 'direct composer')
    assert.equal(button(app, peer.fullName).getAttribute('aria-pressed'), 'true')
    click(app, button(app, group.title))
    await until(author, 'same group sender'); click(app, author())
    await until(() => aria(app, 'Tin nhắn riêng'), 'existing direct tab')
    assert.equal(callsTo(app, team + '/threads/direct/' + peer.id, 'POST').length, 1)
  })

  test(`TEAM-23: ${viewer.id} opens a private chat with account ${peer.id} from Thành viên before either has posted`, async t => {
    const direct = directWith(32, peer)
    const members = [viewer, peer].map(user => ({ userId: user.id, fullName: user.fullName, role: user.role ?? 'MANAGER' }))
    const endpoint = team + '/threads/direct/' + peer.id
    const app = await boot(t, { user: viewer, rules: [
      { prefix: team + '/members', method: 'GET', handler: () => ok({ members }) },
      { prefix: endpoint, method: 'POST', handler: () => { app.live.threads.push(direct); return ok({ thread: direct }) } },
      { prefix: team + '/threads/32/messages', method: 'GET', handler: () => ok({ messages: [], hasMore: false }) },
    ] })
    for (let visit = 0; visit < 2; visit++) {
      if (visit) click(app, button(app, group.title))
      await until(() => button(app, 'Thành viên'), 'roster control')
      click(app, button(app, 'Thành viên'))
      const peerRow = () => aria(app, 'Nhắn với ' + peer.fullName)
      await until(peerRow, 'tappable roster member')
      assert.equal(peerRow().tagName, 'BUTTON')
      assert.equal(aria(app, 'Nhắn với ' + viewer.fullName), undefined)
      click(app, find(peerRow(), el => el.tagName === 'STRONG')[0])
      await until(() => aria(app, 'Tin nhắn riêng'), 'private composer after tapping the name')
      assert.equal(text(app).includes('Trong nhóm (2)'), false)
      assert.equal(button(app, peer.fullName).getAttribute('aria-pressed'), 'true')
    }
    assert.equal(callsTo(app, endpoint, 'POST').length, 1)
  })
}

test('TEAM-21: @ suggests only group members and the bot, supports Vietnamese search, keyboard, and a bound account on send', async t => {
  const twins = [manager.id, 7].map(userId => ({ userId, role: 'MANAGER', fullName: 'Đức Huy' }))
  const app = await boot(t, { user: boss, rules: [
    { prefix: team + '/members', handler: () => ok({ members: [people[0], ...twins], candidates: [candidate] }) },
    { prefix: team + '/messages', method: 'POST', handler: () => ok({ message: msg(5, '🌿 @Đức Huy') }) },
  ] })
  await until(() => input(app), 'composer')
  const field = input(app)
  const options = () => find(app.container, el => el.getAttribute('role') === 'option')
  fill(app.container, field, 'ten@vidu.vn')
  assert.equal(callsTo(app, team + '/members').length, 0)
  fill(app.container, field, '@')
  await until(() => options().length === 3, 'bot and both other group members')
  assert.ok(options()[0].textContent.includes('@bot'))
  assert.ok(!options().some(el => [boss.fullName, candidate.fullName].some(name => el.textContent.includes(name))))
  dispatch(app.container, field, 'keydown', { key: 'Escape' })
  await until(() => !options().length, 'escape closes')
  fill(app.container, field, '  🌿 @duc h')
  await until(() => options().length === 2, 'accent-insensitive duplicate name')
  assert.ok(options()[1].textContent.includes('#7'))
  dispatch(app.container, field, 'keydown', { key: 'ArrowDown' })
  await until(() => options()[1]?.getAttribute('aria-selected') === 'true', 'second person active')
  dispatch(app.container, field, 'keydown', { key: 'Enter' })
  await until(() => field.value === '  🌿 @Đức Huy ', 'insert name with space')
  assert.equal(callsTo(app, team + '/messages', 'POST').length, 0)
  submit(app, field)
  await until(() => callsTo(app, team + '/messages', 'POST').length, 'send')
  assert.deepEqual(data(callsTo(app, team + '/messages', 'POST')[0]), { body: '🌿 @Đức Huy', mentions: [{ userId: 7, start: 3 }] })
})

test('TEAM-21/08: picking the bot with a pointer sends the ordinary command; the private thread has no group picker', async t => {
  const app = await boot(t, { rules: [
    { prefix: team + '/members', handler: () => ok({ members: [...people, { userId: 6, role: 'MANAGER', fullName: 'Bot Rooms' }] }) },
    { prefix: team + '/messages', method: 'POST', handler: () => ok({ message: msg(9, '@bot chào') }) },
  ] })
  await until(() => input(app), 'group')
  fill(app.container, input(app), 'Chào @b')
  const bot = () => find(app.container, el => el.getAttribute('role') === 'option' && el.textContent.startsWith('@bot'))[0]
  await until(bot, 'bot option')
  click(app, bot())
  await until(() => input(app).value === 'Chào @bot ', 'bot inserted')
  fill(app.container, input(app), 'Chào @bot r')
  assert.equal(find(app.container, el => el.getAttribute('role') === 'listbox').length, 0)
  fill(app.container, input(app), 'Chào @bot hôm nay')
  submit(app, input(app))
  await until(() => callsTo(app, team + '/messages', 'POST').length, 'bot command sent')
  assert.deepEqual(data(callsTo(app, team + '/messages', 'POST')[0]), { body: 'Chào @bot hôm nay' })
  click(app, button(app, 'Bot nhắc việc'))
  await until(() => text(app).includes('Rio gửi lời nhắc'), 'private reminders')
  const fetchCount = callsTo(app, team + '/members').length
  assert.ok(!input(app))
  assert.equal(find(app.container, el => el.getAttribute('role') === 'listbox').length, 0)
  assert.equal(callsTo(app, team + '/members').length, fetchCount)
})

for (const [viewer, expected] of [
  [boss, ['@Chủ An']], [manager, ['@Huy Lâm']], [{ ...manager, id: 7 }, []],
]) test('TEAM-21: only the name tagged for account ' + viewer.id + ' is bold in history and in a live update', async t => {
  const line = '🌿 @Huy Lâm, @Chủ An và @Huy Lâm'
  const payload = { type: 'mentions', mentions: [
    { userId: manager.id, start: 3, end: 11 }, { userId: boss.id, start: 13, end: 20 },
  ] }
  const app = await boot(t, { user: viewer, histories: { 10: [msg(1, line, { payload }), msg(0, line)] } })
  const bubbles = () => find(app.container, el => el.getAttribute('class') === 'team-text')
  const tags = () => bubbles().flatMap(b => find(b, el => el.tagName === 'STRONG').map(el => el.textContent))
  await until(() => bubbles().length === 2, 'history')
  assert.deepEqual(tags(), expected)
  assert.ok(bubbles().every(el => el.textContent === line))
  app.live.histories[10].unshift(msg(2, line, { payload }))
  app.edge.emit('message', { threadId: 10, kind: 'TEXT' })
  await until(() => bubbles().length === 3, 'live update')
  assert.deepEqual(tags(), [...expected, ...expected])
})

test('TEAM-21: edits preserve the selected account, offsets after emoji and text around the caret', () => {
  const text = '  🌿 @An / @An!'
  const draft = { text, mentions: [{ userId: 2, start: 5, end: 8 }, { userId: 7, start: 11, end: 14 }] }
  const removedFirst = editTeamDraft(draft, '  🌿 @An!', 5)
  assert.deepEqual(mentionsForSend(removedFirst), [{ userId: 7, start: 3 }])
  const renamedFirst = editTeamDraft(draft, '  🌿 @Ân / @An!', 7)
  assert.deepEqual(mentionsForSend(renamedFirst), [{ userId: 7, start: 9 }])
  const mid = { text: 'Chào @Huy, lịch mai', mentions: [] }
  const result = insertMention(mid, mentionQuery(mid, 8), 'Huy Lâm', 7)
  assert.equal(result.draft.text, 'Chào @Huy Lâm, lịch mai')
  assert.deepEqual(result.draft.mentions, [{ userId: 7, start: 5, end: 13 }])
  const twins = { text: '@An @An', mentions: [{ userId: 2, start: 0, end: 3 }, { userId: 7, start: 4, end: 7 }] }
  assert.deepEqual(editTeamDraft(twins, '@An!', 4, { start: 0, end: 7 }).mentions, [])
  assert.deepEqual(editTeamDraft(twins, twins.text, 3, { start: 0, end: 3 }).mentions, [twins.mentions[1]])
})

test('TEAM-21: pasting identical plain text over a selected name drops the account on send', async t => {
  const app = await boot(t, { user: boss, rules: [
    { prefix: team + '/messages', method: 'POST', handler: () => ok({ message: msg(5, '@Huy Lâm') }) },
  ] })
  await until(() => input(app), 'composer')
  const field = input(app)
  fill(app.container, field, '@huy')
  const person = () => find(app.container, el => el.getAttribute('role') === 'option' && el.textContent.includes(manager.fullName))[0]
  await until(person, 'member')
  click(app, person())
  await until(() => field.value === '@Huy Lâm ', 'tag inserted')
  field.selectionStart = 0
  field.selectionEnd = field.value.length
  dispatch(app.container, field, 'paste')
  field.selectionStart = field.selectionEnd
  fill(app.container, field, '@Huy Lâm ')
  submit(app, field)
  await until(() => callsTo(app, team + '/messages', 'POST').length, 'sent plain text')
  assert.deepEqual(data(callsTo(app, team + '/messages', 'POST')[0]), { body: '@Huy Lâm' })
})

test('TEAM-21: a touch tap survives textarea blur, a swipe does not select and the sender is absent', async t => {
  const app = await boot(t, { rules: [
    { prefix: team + '/messages', method: 'POST', handler: () => ok({ message: msg(44, '@Chủ An') }) },
  ] })
  await until(() => input(app), 'group composer')
  const field = input(app)
  fill(app.container, field, '@')
  const choices = () => find(app.container, node => node.getAttribute('role') === 'option')
  const person = () => choices().find(el => el.textContent.includes(boss.fullName))
  await until(person, 'other member and bot')
  assert.equal(choices().some(el => el.textContent.includes(manager.fullName)), false)
  const touch = { pointerType: 'touch', isPrimary: true, pointerId: 3, button: 0, clientX: 90, clientY: 44 }
  dispatch(app.container, person(), 'pointerdown', touch)
  dispatch(app.container, person(), 'pointermove', { ...touch, clientY: 13 })
  dispatch(app.container, person(), 'pointercancel', touch)
  dispatch(app.container, person(), 'click', { detail: 1 })
  assert.equal(field.value, '@')
  dispatch(app.container, person(), 'pointerdown', touch)
  dispatch(app.container, field, 'focusout', { relatedTarget: null })
  assert.ok(person())
  dispatch(app.container, person(), 'pointerup', touch)
  await until(() => field.value === '@Chủ An ', 'one touch inserts the selected recipient')
  submit(app, field)
  await until(() => callsTo(app, team + '/messages', 'POST').length, 'send')
  assert.deepEqual(data(callsTo(app, team + '/messages', 'POST')[0]), { body: '@Chủ An', mentions: [{ userId: boss.id, start: 0 }] })
})

test('TEAM-22: the Boss renames the bot for the tab, existing group and private bylines, and the group picker', async t => {
  const app = await boot(t, { user: boss, histories: {
    10: [msg(40, 'Tin nhóm cũ', { kind: 'BOT', senderName: null })],
    20: [msg(41, 'Chào bạn', { kind: 'BOT', senderName: null, threadId: 20 })],
  }, rules: [
    { prefix: team + '/threads/20/bot-name', method: 'PATCH', handler: c => {
      const { name } = data(c)
      const updated = { botName: name, title: name ?? 'Bot nhắc việc' }
      Object.assign(app.live.threads.find(th => th.id === 20), updated)
      return ok(updated)
    } },
    { prefix: team + '/messages', method: 'POST', handler: () => ok({ message: msg(42, '@Mây Nhỏ') }) },
  ] })
  await until(() => button(app, dm.title), 'group ready')
  assert.equal(aria(app, 'Đổi tên bot'), undefined)
  click(app, button(app, dm.title))
  await until(() => aria(app, 'Đổi tên bot'), 'edit inside private chat')
  assert.ok(find(app.container, el => el.getAttribute('class') === 'team-peer-badge' && el.textContent === 'Bot').length)
  click(app, aria(app, 'Đổi tên bot'))
  const nameInput = () => byName(app.container, 'botName')
  await until(nameInput, 'name editor')
  fill(app.container, nameInput(), 'Mây Nhỏ'); submit(app, nameInput())
  await until(() => button(app, 'Mây Nhỏ'), 'renamed tab')
  click(app, button(app, group.title))
  await until(() => input(app) && aria(app, 'Mở chat riêng với Mây Nhỏ'), 'group composer and old bot byline')
  const field = input(app)
  fill(app.container, field, '@may n')
  const namedOption = () => find(app.container, el => el.getAttribute('role') === 'option' && el.textContent.includes('@Mây Nhỏ'))[0]
  await until(namedOption, 'custom bot candidate')
  click(app, namedOption())
  await until(() => field.value === '@Mây Nhỏ ', 'visible handle inserted')
  submit(app, field)
  await until(() => callsTo(app, team + '/messages', 'POST').length, 'sent alias')
  assert.deepEqual(data(callsTo(app, team + '/messages', 'POST')[0]), { body: '@Mây Nhỏ' })
  click(app, aria(app, 'Mở chat riêng với Mây Nhỏ'))
  await until(() => aria(app, 'Câu hỏi riêng') && text(app).includes('Chào bạn'), 'bot byline opens the Boss’s private history')
  assert.equal(button(app, 'Mây Nhỏ').getAttribute('aria-pressed'), 'true')
  assert.equal(aria(app, 'Mở chat riêng với Mây Nhỏ'), undefined)
  click(app, aria(app, 'Đổi tên bot')); await until(nameInput, 'reopen')
  assert.equal(nameInput().value, 'Mây Nhỏ')
  fill(app.container, nameInput(), ''); submit(app, nameInput())
  await until(() => button(app, 'Bot nhắc việc'), 'default tab')
})

test('TEAM-15/22: a manager sees the renamed bot on old messages and @, and its name opens their own bot chat', async t => {
  const app = await boot(t, { histories: { 10: [
    msg(40, 'Tin nhóm cũ', { kind: 'BOT', senderName: null }), msg(41, 'Tin của quản lý'),
  ] } })
  const authors = () => find(app.container, el => el.tagName === 'STRONG').map(el => el.textContent)
  await until(() => authors().includes('Bot Rooms'), 'original bot name')
  assert.equal(Boolean(aria(app, 'Đổi tên bot')), false)
  Object.assign(app.live.threads.find(th => th.kind === 'BOT_DM'), { botName: 'Rio', title: 'Rio' })
  app.edge.emit('bot-name')
  await until(() => authors().includes('Rio') && button(app, 'Rio'), 'shared name updated on the open page')
  assert.ok(!authors().includes('Bot Rooms'))
  const fresh = msg(42, 'Tin mới của bot', { kind: 'BOT', senderName: null })
  app.live.histories[10].unshift(fresh)
  app.edge.emit('message', fresh)
  // The new bot message joins the old one's run (same sender, same minute), so the run shows the shared name once.
  await until(() => text(app).includes('Tin mới của bot'), 'new bot message shown')
  assert.deepEqual(authors().filter(author => author === 'Rio' || author === 'Bot Rooms'), ['Rio'])
  fill(app.container, input(app), '@')
  await until(() => find(app.container, el => el.getAttribute('role') === 'option' && el.textContent.includes('@Rio')).length, 'shared alias')
  assert.equal(Boolean(aria(app, 'Đổi tên bot')), false)
  click(app, aria(app, 'Mở chat riêng với Rio'))
  await until(() => text(app).includes('Rio gửi lời nhắc'), 'bot byline opens the reminder inbox')
  assert.equal(button(app, 'Rio').getAttribute('aria-pressed'), 'true')
  assert.ok(callsTo(app, team + '/threads/20/messages').length)
  assert.ok(!app.calls.some(c => c.url.includes('/threads/direct/')))
})

test('TEAM-03/04/05/07/18: group history, cursor, read mark, photo expiry, scoped viewing link and socket updates', async t => {
  const first = msg(51, 'Lịch hẹn mới\nPhụ trách: @Huy Lâm\nXem: /ql/lich-hen?id=72', { kind: 'BOT' })
  const expired = msg(50, null, { hasImage: true, imageExpired: true })
  let fresh = [first, expired]
  const app = await boot(t, { threads: [{ ...group, unread: 2 }, { ...dm, unread: 3 }], rules: [
    { prefix: team + '/threads/10/messages', method: 'GET', handler: c => c.url.includes('?beforeId=50')
      ? ok({ messages: [msg(49, 'Tin đầu tiên')], hasMore: false }) : ok({ messages: fresh, hasMore: true }) },
  ] })
  await until(() => input(app) && callsTo(app, team + '/threads/10/read', 'POST').length, 'group history and read mark')
  assert.equal(callsTo(app, team + '/threads/10/read', 'POST')[0].body, undefined)
  await until(() => aria(app, '3 tin chưa đọc'), 'only private unread remains')
  assert.ok(find(app.container, el => el.getAttribute('href') === '/ql/lich-hen?id=72').length)
  assert.ok(find(app.container, el => el.tagName === 'STRONG' && el.textContent === '@Huy Lâm').length)
  assert.ok(text(app).includes('Ảnh đã hết hạn'))
  assert.equal(button(app, 'Xem ảnh'), undefined)
  click(app, button(app, 'Xem tin cũ hơn'))
  await until(() => text(app).includes('Tin đầu tiên'), 'older page')
  assert.ok(text(app).indexOf('Tin đầu tiên') < text(app).indexOf('Lịch hẹn mới'))
  assert.ok(app.calls.some(c => c.url.endsWith('/messages?beforeId=50')))
  assert.ok(app.sockets.has('/chat'))
  app.edge.auth(value => assert.deepEqual(value, { token: 'team-test-token' }))
  fresh = [msg(52, 'Tin vừa đến'), ...fresh]
  app.edge.emit('message', { threadId: 10, kind: 'TEXT' })
  await until(() => text(app).includes('Tin vừa đến'), 'socket invalidates history')
  app.edge.emit('disconnect')
  await until(() => text(app).includes('15 giây'), 'polling status')
  app.edge.emit('connect')
  await until(() => !text(app).includes('15 giây'), 'reconnected')
})

test('TEAM-03/15/19: manager outside group can read reminders without a composer', async t => {
  const app = await boot(t, { threads: [dm] });
  await until(() => text(app).includes('Rio gửi lời nhắc'), 'read-only inbox');
  assert.ok(!aria(app, 'Câu hỏi riêng'));
  assert.ok(!aria(app, 'Đính kèm ảnh'));
  assert.equal(callsTo(app, team + '/threads/20/messages', 'POST').length, 0);
});

test('TEAM-10/15: only the sender can decide a pending card, including the Boss draft in BOT_DM', async t => {
  const card = (id, owner, text, extra = {}) => msg(id, text, { kind: 'TASK_PROPOSAL', payload: { type: 'proposal', senderId: owner }, proposalState: 'PENDING', ...extra })
  const draft = card(11, 1, 'Nội dung nháp', { threadId: 20, payload: { type: 'group_post', senderId: 1 } })
  const app = await boot(t, { user: boss, histories: { 10: [
    card(8, 2, 'Thẻ của quản lý'), card(7, 1, 'Thẻ cũ', { createdAt: new Date(Date.now() - 86_400_010).toISOString() })], 20: [draft] }, rules: [
    { prefix: team + '/proposals/11/confirm', method: 'POST', handler: () => { draft.proposalState = 'CONFIRMED'; return ok({ message: draft }) } },
  ] })
  await until(() => text(app).includes('Thẻ của quản lý') && text(app).includes('Đã hết hạn'), 'old and foreign cards')
  assert.equal(button(app, 'Xác nhận'), undefined)
  assert.equal(button(app, 'Hủy'), undefined)
  click(app, button(app, 'Bot nhắc việc'))
  await until(() => button(app, 'Xác nhận'), 'own DM draft')
  assert.ok(text(app).includes('Đề xuất đăng vào nhóm'))
  click(app, button(app, 'Xác nhận'))
  await until(() => text(app).includes('Đã xác nhận') && !button(app, 'Hủy'), 'published card state')
  assert.equal(callsTo(app, team + '/proposals/11/confirm', 'POST').length, 1)
  assert.equal(callsTo(app, team + '/messages', 'POST').length, 0)
})

test('TEAM-10/13: done notice undo is limited to the reporter or Boss and the same Hà Nội day', async t => {
  const date = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
  const done = (id, by, day) => msg(id, 'Đã xong', { kind: 'BOT', payload: { type: 'task_done', reportedById: by, taskId: id, onDate: day } })
  const rows = [done(8, 2, date), done(7, 1, date), done(6, 2, '2020-01-01'), done(5, 2, null)]
  const completed = rows.map(r => task(r.id, 'Việc ' + r.id, { doneToday: true }))
  const app = await boot(t, { histories: { 10: rows }, tasks: completed, rules: [
    { prefix: '/staff/tasks/5/undone', method: 'POST', handler: () => { completed[3].doneToday = false; return ok({ task: completed[3] }) } },
  ] })
  const undos = () => find(app.container, el => el.tagName === 'BUTTON' && el.textContent === 'Hoàn tác')
  await until(() => undos().length === 2, 'one daily and one one-time undo')
  click(app, undos()[0])
  await until(() => undos().length === 1 && callsTo(app, '/staff/tasks/5/undone', 'POST').length === 1, 'undo sent once')
})

test('TEAM-19/A-52: Boss adds then confirms removal of a manager; roster reflects responses', async t => {
  const roster = { members: [...people], candidates: [candidate] }
  const app = await boot(t, { user: boss, rules: [
    { prefix: team + '/members/3/remove', method: 'POST', handler: () => { roster.members.pop(); roster.candidates.push(candidate); return ok({ ok: true }) } },
    { prefix: team + '/members/3', method: 'POST', handler: () => { roster.members.push(roster.candidates.pop()); return ok({ ok: true }) } },
    { prefix: team + '/members', method: 'GET', handler: () => ok(roster) },
  ] })
  await until(() => aria(app, 'Quản lý thành viên'), 'Boss control')
  click(app, aria(app, 'Quản lý thành viên'))
  await until(() => aria(app, 'Thêm Mai Lan vào nhóm'), 'candidate')
  assert.equal(aria(app, 'Nhắn với ' + manager.fullName), undefined)
  assert.equal(aria(app, 'Nhắn với ' + candidate.fullName), undefined)
  click(app, aria(app, 'Thêm Mai Lan vào nhóm'))
  await until(() => aria(app, 'Xóa Mai Lan khỏi nhóm'), 'added member')
  assert.equal(aria(app, 'Xóa Chủ An khỏi nhóm'), undefined)
  click(app, aria(app, 'Xóa Mai Lan khỏi nhóm'))
  await until(() => button(app, 'Xóa khỏi nhóm'), 'removal confirmation')
  assert.equal(callsTo(app, team + '/members/3/remove', 'POST').length, 0)
  click(app, button(app, 'Xóa khỏi nhóm'))
  await until(() => aria(app, 'Thêm Mai Lan vào nhóm'), 'candidate restored')
})

test('TEAM-04/19: a manager sees the roster without controls and loses group history on membership refresh', async t => {
  const app = await boot(t, { histories: { 10: [msg(1, 'Chỉ dành cho nhóm')] } })
  await until(() => button(app, 'Thành viên'), 'member control')
  assert.equal(aria(app, 'Quản lý thành viên'), undefined)
  click(app, button(app, 'Thành viên'))
  await until(() => text(app).includes('Trong nhóm (2)'), 'read-only roster')
  assert.equal(aria(app, 'Xóa Huy Lâm khỏi nhóm'), undefined)
  app.live.threads = [dm]
  app.edge.emit('connect')
  await until(() => text(app).includes('Rio gửi lời nhắc') && !text(app).includes('Chỉ dành cho nhóm'), 'fallback to own private thread')
  assert.equal(text(app).includes('Trong nhóm (2)'), false)
})

test('TEAM-11/13/14: Boss filters independently from own badge, sees locked assignee and can clear just the deadline', async t => {
  const rows = [task(1, 'Việc của Boss', { assigneeId: 1, assigneeName: boss.fullName }), task(2, 'Trễ hạn', { overdue: true, group: 'overdue', dueDate: '2026-01-01' }),
    task(3, 'Việc sắp tới', { group: 'upcoming', assigneeId: 4, assigneeName: 'Hà (tài khoản đã khóa)' }),
    task(4, 'Đã hoàn thành', { assigneeId: 1, doneToday: true, assigneeName: boss.fullName })]
  const app = await boot(t, { path: '/ql/viec?view=overdue', user: boss, tasks: rows, rules: [
    { prefix: '/staff/tasks/2', method: 'PATCH', handler: () => ok({ task: rows[1] }) },
  ] })
  await until(() => text(app).includes('Trễ hạn') && aria(app, '1 việc cần làm') && byName(app.container, 'assigneeFilter'), 'filtered page and own badge')
  assert.equal(text(app).includes('Việc của Boss'), false)
  assert.ok(option(byName(app.container, 'assigneeFilter'), 'tài khoản đã khóa'))
  select(app, byName(app.container, 'assigneeFilter'), '2')
  await until(() => app.calls.some(c => c.url.endsWith('/staff/tasks?assigneeId=2&view=overdue')) && button(app, 'Sửa'), 'exact combined query and filtered row')
  click(app, button(app, 'Sửa'))
  await until(() => byName(app.container, 'dueDate'), 'edit form')
  assert.equal(byName(app.container, 'assigneeId'), undefined)
  const dateField = byName(app.container, 'dueDate')
  fill(app.container, dateField, '')
  dispatch(app.container, dateField, 'change')
  submit(app, dateField)
  await until(() => callsTo(app, '/staff/tasks/2', 'PATCH').length, 'patch')
  assert.deepEqual(data(callsTo(app, '/staff/tasks/2', 'PATCH')[0]), { dueDate: null })
})

test('TEAM-11/13/14: a manager creates for self, marks done and undoes, then confirms stop', async t => {
  const rows = [task(1, 'Việc của Huy', { publicInquiryId: 42 })]
  const app = await boot(t, { path: '/ql/viec?assigneeId=3', tasks: rows, rules: [
    { prefix: '/staff/tasks/1/done', method: 'POST', handler: () => { rows[0].doneToday = true; return ok({ task: rows[0] }) } },
    { prefix: '/staff/tasks/1/undone', method: 'POST', handler: () => { rows[0].doneToday = false; return ok({ task: rows[0] }) } },
    { prefix: '/staff/tasks/1/stop', method: 'POST', handler: () => ok({ task: rows.pop() }) },
    { prefix: '/staff/tasks', method: 'POST', handler: () => ok({ task: task(2, 'Tên mới') }) },
  ] })
  await until(() => button(app, 'Xong'), 'manager task')
  assert.equal(find(app.container, el => el.getAttribute('href') === '/ql/yeu-cau?tab=public&inquiryId=42').length, 1)
  assert.equal(byName(app.container, 'assigneeFilter'), undefined)
  click(app, button(app, 'Giao việc'))
  await until(() => byName(app.container, 'title'), 'create form')
  assert.equal(byName(app.container, 'assigneeId'), undefined)
  const title = byName(app.container, 'title')
  fill(app.container, title, '  Tên mới  ')
  submit(app, title)
  await until(() => callsTo(app, '/staff/tasks', 'POST').length && !byName(app.container, 'title'), 'created')
  assert.deepEqual(data(callsTo(app, '/staff/tasks', 'POST')[0]), { title: 'Tên mới', repeat: 'NONE', assigneeId: 2 })
  click(app, button(app, 'Xong'))
  await until(() => button(app, 'Hoàn tác'), 'DONE')
  click(app, button(app, 'Hoàn tác'))
  await until(() => button(app, 'Xong'), 'undone')
  click(app, button(app, 'Dừng'))
  await until(() => button(app, 'Dừng việc'), 'stop confirmation')
  assert.equal(callsTo(app, '/staff/tasks/1/stop', 'POST').length, 0)
  click(app, button(app, 'Dừng việc'))
  await until(() => !text(app).includes('Việc của Huy'), 'stopped task removed')
  assert.equal(callsTo(app, '/staff/tasks/1/stop', 'POST').length, 1)
})

test('TEAM-03/18: signed photo appears automatically and a rejected group send preserves the draft', async t => {
  const app = await boot(t, { histories: { 10: [msg(5, null, { hasImage: true })] }, rules: [
    { prefix: team + '/messages/5/image', handler: () => ok({ url: '/signed/example', expiresAt: new Date(Date.now() + 15000).toISOString() }) },
    { prefix: team + '/messages', method: 'POST', handler: () => fail(409, 'CONFLICT_STATE', 'Tin chưa được gửi') },
  ] })
  await until(() => find(app.container, el => el.tagName === 'IMG' && el.getAttribute('src') === '/signed/example').length, 'private image')
  assert.equal(callsTo(app, team + '/messages/5/image').length, 1)
  const pick = find(app.container, el => el.tagName === 'INPUT' && el.type === 'file')[0]
  assert.ok(pick)
  pick.files = [{ name: 'big.jpg', type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 }]
  dispatch(app.container, pick, 'change')
  await until(() => text(app).includes('Ảnh vượt quá 5 MB'), 'oversize error')
  fill(app.container, input(app), '  @bot thử  ')
  await until(() => !isDisabled(button(app, 'Gửi')), 'valid text')
  submit(app, input(app))
  await until(() => callsTo(app, team + '/messages', 'POST').length && alerts(app.container).some(a => a.includes('Tin chưa được gửi')), 'group error')
  assert.equal(input(app).value, '  @bot thử  ')
  assert.deepEqual(data(callsTo(app, team + '/messages', 'POST')[0]), { body: '@bot thử' })
})

test('TEAM-04/19: a temporary thread-list failure keeps the draft and an access denial clears it', async t => {
  let failure = 0
  const app = await boot(t, { rules: [
    { prefix: team + '/threads/10/messages', method: 'GET', handler: () => ok({ messages: [msg(1, 'Lịch sử đang xem')], hasMore: false }) },
    { prefix: team + '/threads', method: 'GET', handler: () => failure
      ? fail(failure, failure === 503 ? 'SERVICE_UNAVAILABLE' : 'NOT_FOUND', failure === 503 ? 'Thử lại sau' : 'Không tìm thấy')
      : ok({ threads: [group, dm] }) },
  ] })
  await until(() => input(app), 'group composer')
  fill(app.container, input(app), 'Bản nháp chưa gửi')
  failure = 503
  app.edge.emit('read', { threadId: 10 })
  await until(() => text(app).includes('Thử lại sau'), 'network error')
  assert.equal(input(app).value, 'Bản nháp chưa gửi')
  assert.ok(text(app).includes('Lịch sử đang xem'))
  failure = 0
  click(app, button(app, 'Thử lại'))
  await until(() => !text(app).includes('Thử lại sau'), 'connection recovered')
  assert.equal(input(app).value, 'Bản nháp chưa gửi')
  failure = 404
  app.edge.emit('read', { threadId: 10 })
  await until(() => !input(app) && !text(app).includes('Lịch sử đang xem'), 'denial removes content')
  failure = 503
  click(app, button(app, 'Thử lại'))
  await until(() => text(app).includes('Thử lại sau'), 'temporary error after denial')
  assert.equal(button(app, 'Thành viên'), undefined)
  assert.equal(input(app), undefined)
  failure = 0
  click(app, button(app, 'Thử lại'))
  await until(() => input(app) && text(app).includes('Lịch sử đang xem'), 'new authorized list restores group')
  assert.equal(input(app).value, '')
})

test('TEAM-04: simultaneous first history GET and socket events show the new message and decided card once', async t => {
  const card = msg(1, 'Thẻ cần quyết định', { kind: 'TASK_PROPOSAL', payload: { type: 'proposal', senderId: 2 }, proposalState: 'PENDING' })
  let release, requests = 0
  const next = [msg(2, 'Tin đúng lúc tải'), { ...card, proposalState: 'CANCELLED' }]
  const app = await boot(t, { rules: [
    { prefix: team + '/threads/10/messages', method: 'GET', handler: async () => {
      if (++requests > 1) return ok({ messages: next, hasMore: false })
      await new Promise(resolve => { release = resolve })
      return ok({ messages: [card], hasMore: false })
    } },
  ] })
  await until(() => release && app.edge, 'first server snapshot')
  app.edge.emit('connect')
  app.edge.emit('message', next[0])
  app.edge.emit('proposal', next[1])
  release()
  await until(() => text(app).includes('Tin đúng lúc tải') && text(app).includes('Đã hủy'), 'fresh snapshot')
  assert.equal(find(app.container, el => el.getAttribute('class') === 'team-text' && el.textContent === 'Tin đúng lúc tải').length, 1)
  assert.equal(button(app, 'Xác nhận'), undefined)
})

test('TEAM-19: denied history stays hidden while the membership refresh is unavailable', async t => {
  let allowed = true
  const app = await boot(t, { rules: [
    { prefix: team + '/threads/10/messages', method: 'GET', handler: () => allowed
      ? ok({ messages: [msg(1, 'Nội dung nội bộ')], hasMore: false }) : fail(404, 'NOT_FOUND', 'Đã mất quyền') },
    { prefix: team + '/threads/20/messages', method: 'GET', handler: () => ok({ messages: [], hasMore: false }) },
    { prefix: team + '/threads', method: 'GET', handler: () => allowed
      ? ok({ threads: [group, dm] }) : fail(503, 'SERVICE_UNAVAILABLE', 'Tạm thời mất kết nối') },
  ] })
  await until(() => text(app).includes('Nội dung nội bộ'), 'authorized group')
  allowed = false
  app.edge.emit('message', { threadId: 10, kind: 'TEXT' })
  await until(() => text(app).includes('Tạm thời mất kết nối') && text(app).includes('Rio gửi lời nhắc'), 'removed thread and degraded roster')
  assert.equal(text(app).includes('Nội dung nội bộ'), false)
  assert.equal(button(app, 'Thành viên'), undefined)
  allowed = true
  click(app, button(app, 'Thử lại'))
  await until(() => text(app).includes('Nội dung nội bộ'), 'authorized again')
})

test('TEAM-05: a failed read retries on the next thread refresh while the same message remains visible', async t => {
  let reads = 0
  const th = { ...group, unread: 1 }
  const app = await boot(t, { threads: [th, dm], histories: { 10: [msg(1, 'Tin đang đọc')] }, rules: [
    { prefix: team + '/threads/10/read', method: 'POST', handler: () => {
      if (++reads === 1) return fail(503, 'SERVICE_UNAVAILABLE', 'Tạm lỗi')
      app.live.threads[0].unread = 0
      return ok({ ok: true })
    } },
  ] })
  await until(() => text(app).includes('Tạm lỗi'), 'failed read visible')
  app.edge.emit('read', { threadId: 10 })
  await until(() => reads === 2 && !aria(app, '1 tin chưa đọc'), 'read retried and badge cleared')
})

test('TEAM-07/SCOPE-02: the bot link opens just the selected viewing even outside the calendar window', async t => {
  const viewing = { id: 72, roomId: 101, roomCode: 'P302', buildingId: 5, buildingName: 'Cầu Giấy', guestName: 'Khách lịch riêng',
    assigneeId: 2, assigneeName: 'Nguyễn Thị Lan', canCreateContract: false,
    guestPhone: '0900000000', visitAt: '2026-01-02T04:00:00.000Z', status: 'CONFIRMED', statusLabel: 'Đã xác nhận', source: 'WEB' }
  const app = await boot(t, { histories: { 10: [msg(5, 'Xem: /ql/lich-hen?id=72', { kind: 'BOT' })] }, rules: [
    { prefix: '/viewings?', handler: () => ok([viewing], { page: 1, limit: 1, total: 1 }) },
  ] })
  const open = () => find(app.container, el => el.getAttribute('href') === '/ql/lich-hen?id=72')[0]
  await until(open, 'deep link')
  click(app, open())
  await until(() => text(app).includes('Khách lịch riêng'), 'scheduled viewing')
  assert.ok(text(app).includes('Nguyễn Thị Lan'))
  assert.equal(button(app, 'Chốt'), undefined)
  const params = new URL(callsTo(app, '/viewings')[0].url, 'http://rooms.local').searchParams
  assert.deepEqual(Object.fromEntries(params), { page: '1', limit: '1', id: '72' })
  assert.ok(button(app, 'Tất cả lịch hẹn'))
})

test('The requesting manager can confirm a viewing transfer in the group', async t => {
  const card = msg(19, 'Chuyển lịch phòng 601 cho Nguyễn Thị Lan', { kind: 'TASK_PROPOSAL',
    payload: { type: 'viewing_assignment', senderId: 2 }, proposalState: 'PENDING' })
  const app = await boot(t, { histories: { 10: [card] }, rules: [
    { prefix: team + '/proposals/19/confirm', method: 'POST', handler: () => {
      card.proposalState = 'CONFIRMED'
      return ok({ message: card })
    } },
  ] })
  await until(() => button(app, 'Xác nhận'), 'transfer confirmation')
  click(app, button(app, 'Xác nhận'))
  await until(() => text(app).includes('Đã xác nhận') && !button(app, 'Hủy'), 'transfer confirmed')
  assert.equal(callsTo(app, team + '/proposals/19/confirm', 'POST').length, 1)
})

test('TEAM-10: a card decided in another session shows the latest state and clears the stale error', async t => {
  const card = msg(8, 'Thẻ của tôi', { kind: 'TASK_PROPOSAL', payload: { type: 'proposal', senderId: 2 }, proposalState: 'PENDING' })
  const app = await boot(t, { histories: { 10: [card] }, rules: [
    { prefix: team + '/proposals/8/cancel', method: 'POST', handler: () => {
      card.proposalState = 'CONFIRMED'
      return fail(409, 'CONFLICT_STATE', 'Thẻ đã được xử lý')
    } },
  ] })
  await until(() => button(app, 'Hủy'), 'my pending card')
  click(app, button(app, 'Hủy'))
  await until(() => text(app).includes('Đã xác nhận'), 'current state')
  assert.equal(text(app).includes('Thẻ đã được xử lý'), false)
  assert.equal(button(app, 'Xác nhận'), undefined)
  assert.equal(callsTo(app, team + '/proposals/8/cancel', 'POST').length, 1)
})

test('TEAM-11/19: Boss assigns a task to an active manager outside GROUP', async t => {
  const app = await boot(t, { path: '/ql/viec', user: boss, rules: [
    { prefix: '/staff/tasks', method: 'POST', handler: () => ok({ task: task(2, 'Kiểm tra đèn') }) },
  ] })
  click(app, button(app, 'Giao việc'))
  await until(() => byName(app.container, 'assigneeId') && option(byName(app.container, 'assigneeId'), candidate.fullName), 'candidate on the task form')
  select(app, byName(app.container, 'assigneeId'), String(candidate.userId))
  const title = byName(app.container, 'title')
  fill(app.container, title, 'Kiểm tra đèn')
  submit(app, title)
  await until(() => callsTo(app, '/staff/tasks', 'POST').length, 'Boss assigned outside group')
  assert.equal(data(callsTo(app, '/staff/tasks', 'POST')[0]).assigneeId, candidate.userId)
})
