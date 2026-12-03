import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import {
  buttonByText, byName, check, dispatch, fail, fakeFetch, fill, find, isDisabled, loadModule, draftFirst, mount, ok, until,
} from '../p2/public-dom.mjs'

// D-52, ACC-01..ACC-10 (owner 30/11/2026). Expected values come from docs/spec/10-auth.md (ACC-*), 30-frontend.md
// (/ql/tai-khoan-nguoi-dung) and 00-overview (A-33, A-35). Outside edges faked: fetch and the fake DOM. The page, the
// detail, react-query, react-hook-form, zod and the kit run unmodified.

after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

const nodeRequire = createRequire(import.meta.url)
const React = nodeRequire('react')
const h = React.createElement
const { QueryClient, QueryClientProvider } = nodeRequire('@tanstack/react-query')
const mod = path => loadModule(draftFirst(`src/${path}`))
const { AccountsPage } = mod('pages/staff/AccountsPage.tsx')
const { I18nProvider } = mod('shared/i18n/index.ts')
const { staffText } = mod('shared/i18n/staff.ts')

const row = (id, extra = {}) => ({ id, phone: `09000000${String(id).padStart(2, '0')}`, email: `k${id}@example.com`, emailVerified: true, fullName: `Khách ${id}`, place: null, ...extra })
const { place: _place, ...detailBase } = row(37)
const detail = (extra = {}) => ({
  ...detailBase, role: 'GUEST', isActive: true, isDeleted: false, loginMethod: 'PASSWORD', googleLinked: false, googleEmail: null,
  mustChangePassword: false, locale: 'vi', createdAt: '2026-11-01T03:00:00.000Z', lastLoginAt: null,
  contactPhone: null, zaloUrl: null, facebookUrl: null, buildings: [], contracts: [], viewingCount: 2,
  canEdit: true, canLock: true, canDelete: true, canResetPassword: true, ...extra,
})
const HISTORY = [
  { id: '11', createdAt: '2026-11-20T03:00:00.000Z', action: 'user.update', actor: { id: 1, fullName: 'Chủ trọ' },
    before: { phone: '0900000037', fullName: 'Khách cũ' }, after: { phone: '0911111111', fullName: 'Khách 37' } },
  { id: '12', createdAt: '2026-11-21T03:00:00.000Z', action: 'user.lock', actor: { id: 1, fullName: 'Chủ trọ' }, before: { isActive: true }, after: { isActive: false } },
]
const BUILDINGS = [{ id: 3, code: 'A1', name: 'Tòa An Lâm 1', isActive: true }, { id: 4, code: 'B2', name: 'Tòa cũ', isActive: false }]
const list = (rows, meta = {}) => ok(rows, { page: 1, limit: 20, total: rows.length, ...meta })

async function mountPage({ lang } = {}) {
  const tree = h(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, h(AccountsPage))
  return mount(lang ? h(I18nProvider, { locale: lang }, tree) : tree)
}
const text = c => find(c, () => true).map(n => n.textContent).join(' ')
const calls = (fetches, method, path) => fetches.filter(c => c.method === method && c.url.split('?')[0] === `/api/v1${path}`)
const query = call => new URL(call.url, 'http://x').searchParams
const submit = (app, form) => dispatch(app.container, form, 'submit')
const dialogs = app => find(app.container, n => n.attributes.role === 'dialog')

function rules(extra = []) {
  return [
    ...extra,
    { prefix: '/audit-logs', handler: () => list(HISTORY) },
    { prefix: '/buildings', method: 'GET', handler: () => list(BUILDINGS) },
    { prefix: '/accounts/37', method: 'GET', handler: () => ok(detail()) },
    { prefix: '/accounts', method: 'GET', handler: () => list([row(37), row(38, { emailVerified: false, email: null })]) },
  ]
}
async function openDetail(app) {
  await until(() => buttonByText(app.container, 'Chi tiết'), 'table')
  dispatch(app.container, find(app.container, n => n.tagName === 'BUTTON' && n.attributes['aria-label'] === 'Xem chi tiết Khách 37')[0], 'click')
  await until(() => text(app.container).includes('Lịch sử thay đổi') && text(app.container).includes('Khách cũ'), 'detail and history')
}

test('ACC-02 / ACC-12: the table has STT, SĐT, Email, Đã xác minh, Họ tên, Tòa / Phòng; STT counts on from the page', async () => {
  fakeFetch([{ prefix: '/accounts', method: 'GET', handler: () => list([row(41, { place: 'A1 · 101' }), row(42, { emailVerified: false, email: null })], { page: 1, limit: 20, total: 2 }) }])
  const app = await mountPage()
  await until(() => find(app.container, n => n.tagName === 'TBODY').length === 1, 'table')
  const heads = find(app.container, n => n.tagName === 'TH').map(n => n.textContent.trim())
  assert.deepEqual(heads.slice(1, 7), ['STT', 'SĐT', 'Email', 'Đã xác minh', 'Họ tên', 'Tòa / Phòng'])
  const cells = find(app.container, n => n.tagName === 'TR' && find(n, m => m.tagName === 'TD').length > 0)
    .map(tr => find(tr, m => m.tagName === 'TD').slice(1, 7).map(td => td.textContent.trim()))
  assert.deepEqual(cells, [
    ['1', '0900000041', 'k41@example.com', 'Đã xác minh', 'Khách 41', 'A1 · 101'],
    ['2', '0900000042', '—', 'Chưa xác minh', 'Khách 42', '—'],
  ])
  await app.stop()
})

test('ACC-03: search sends the trimmed text with role and state; no state means "all but deleted"', async () => {
  const fetches = fakeFetch(rules())
  const app = await mountPage()
  await until(() => buttonByText(app.container, 'Chi tiết'), 'table')
  assert.equal(query(calls(fetches, 'GET', '/accounts')[0]).has('state'), false)
  fill(app.container, byName(app.container, 'q'), '  ngọc ')
  const role = byName(app.container, 'role'); role.value = 'TENANT'; dispatch(app.container, role, 'change', { target: role })
  const state = byName(app.container, 'state'); state.value = 'DELETED'; dispatch(app.container, state, 'change', { target: state })
  submit(app, find(app.container, n => n.tagName === 'FORM')[0])
  await until(() => calls(fetches, 'GET', '/accounts').length === 2, 'second search')
  const q = query(calls(fetches, 'GET', '/accounts')[1])
  assert.deepEqual([q.get('q'), q.get('role'), q.get('state'), q.get('page')], ['ngọc', 'TENANT', 'DELETED', '1'])
  await app.stop()
})

test('ACC-12: the building filter lists every building (locked ones too) and sends buildingId with page 1', async () => {
  const fetches = fakeFetch(rules())
  const app = await mountPage()
  await until(() => buttonByText(app.container, 'Chi tiết') && find(byName(app.container, 'buildingId'), n => n.tagName === 'OPTION').length === 3, 'table and buildings')
  assert.deepEqual(find(byName(app.container, 'buildingId'), n => n.tagName === 'OPTION').map(n => n.textContent.trim()), ['Tất cả tòa', 'A1 · Tòa An Lâm 1', 'B2 · Tòa cũ'])
  assert.equal(query(calls(fetches, 'GET', '/buildings')[0]).get('includeInactive'), 'true')
  assert.equal(query(calls(fetches, 'GET', '/accounts')[0]).has('buildingId'), false)
  const building = byName(app.container, 'buildingId'); building.value = '3'; dispatch(app.container, building, 'change', { target: building })
  submit(app, find(app.container, n => n.tagName === 'FORM')[0])
  await until(() => calls(fetches, 'GET', '/accounts').length === 2, 'filtered search')
  const q = query(calls(fetches, 'GET', '/accounts')[1])
  assert.deepEqual([q.get('buildingId'), q.get('page')], ['3', '1'])
  await app.stop()
})

test('ACC-02 / ACC-09: the detail shows the facts and the history as old → new; looking sends no change', async () => {
  const fetches = fakeFetch(rules())
  const app = await mountPage()
  await openDetail(app)
  const t = text(app.container)
  for (const words of ['Vai trò', 'Khách', 'Cách đăng nhập', 'Mật khẩu', 'Chưa đăng nhập', 'Số lịch hẹn']) assert.ok(t.includes(words), words)
  assert.ok(t.includes('Số điện thoại: 0900000037 → 0911111111'))
  assert.ok(t.includes('Họ và tên: Khách cũ → Khách 37'))
  assert.ok(t.includes('Đang hoạt động: Có → Không'))
  assert.equal(fetches.filter(c => c.method !== 'GET').length, 0)
  assert.deepEqual(query(calls(fetches, 'GET', '/audit-logs')[0]).get('entity'), 'user')
  await app.stop()
})

test('ACC-04..ACC-07: the actions follow the API flags; the Boss account shows none', async () => {
  fakeFetch(rules([{ prefix: '/accounts/37', method: 'GET', handler: () => ok(detail({ role: 'BOSS', canEdit: false, canLock: false, canDelete: false, canResetPassword: false })) }]))
  const app = await mountPage()
  await openDetail(app)
  for (const label of ['Sửa thông tin', 'Khóa tài khoản', 'Đặt lại mật khẩu', 'Xóa tài khoản']) assert.equal(buttonByText(app.container, label), undefined, label)
  await app.stop()
})

test('ACC-04 / G-04: the edit sends only what changed; a 00 phone is refused on the page; PHONE_TAKEN lands on the field', async () => {
  const fetches = fakeFetch(rules([
    { prefix: '/accounts/37', method: 'PATCH', handler: call => JSON.parse(call.body).phone === '0987654321'
      ? fail(409, 'PHONE_TAKEN', 'Số điện thoại đã được sử dụng', { phone: 'Số điện thoại đã có tài khoản khác' }) : ok(detail()) },
  ]))
  const app = await mountPage()
  await openDetail(app)
  dispatch(app.container, buttonByText(app.container, 'Sửa thông tin'), 'click')
  await until(() => byName(app.container, 'fullName'), 'edit form')
  const form = find(app.container, n => n.tagName === 'FORM' && n.attributes.class === 'accounts-form')[0]
  fill(app.container, byName(app.container, 'phone'), '0012345678')
  submit(app, form)
  await until(() => text(app.container).includes('Số điện thoại không hợp lệ'), '00 refused')
  assert.equal(calls(fetches, 'PATCH', '/accounts/37').length, 0)
  fill(app.container, byName(app.container, 'phone'), '0987654321')
  submit(app, form)
  await until(() => text(app.container).includes('Số điện thoại đã có tài khoản khác'), 'taken phone')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/accounts/37')[0].body), { phone: '0987654321' })
  fill(app.container, byName(app.container, 'phone'), '0900000037')
  fill(app.container, byName(app.container, 'fullName'), ' Khách Mới ')
  submit(app, form)
  await until(() => calls(fetches, 'PATCH', '/accounts/37').length === 2, 'name saved')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/accounts/37')[1].body), { fullName: 'Khách Mới' })
  await app.stop()
})

test('ACC-05: locking asks first, then sends isActive false', async () => {
  const fetches = fakeFetch(rules([{ prefix: '/accounts/37', method: 'PATCH', handler: () => ok(detail({ isActive: false })) }]))
  const app = await mountPage()
  await openDetail(app)
  dispatch(app.container, buttonByText(app.container, 'Khóa tài khoản'), 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  assert.ok(text(dialogs(app)[0]).includes('Khóa tài khoản này?'))
  assert.equal(calls(fetches, 'PATCH', '/accounts/37').length, 0)
  dispatch(app.container, find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Khóa tài khoản')[0], 'click')
  await until(() => calls(fetches, 'PATCH', '/accounts/37').length === 1, 'locked')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/accounts/37')[0].body), { isActive: false })
  await app.stop()
})

test('ACC-07: a reset shows the temporary password once; closing it removes it', async () => {
  fakeFetch(rules([{ prefix: '/accounts/37/reset-password', method: 'POST', handler: () => ok({ temporaryPassword: 'Tam-9x7Q2' }) }]))
  const app = await mountPage()
  await openDetail(app)
  dispatch(app.container, buttonByText(app.container, 'Đặt lại mật khẩu'), 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  dispatch(app.container, find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Đặt lại mật khẩu')[0], 'click')
  await until(() => text(app.container).includes('Tam-9x7Q2'), 'password shown')
  dispatch(app.container, buttonByText(app.container, 'Đã ghi lại, đóng'), 'click')
  await until(() => !text(app.container).includes('Tam-9x7Q2'), 'password gone')
  await app.stop()
})

test('ACC-06: delete needs the phone typed again; a wrong phone sends nothing, the right one deletes', async () => {
  const fetches = fakeFetch(rules([{ prefix: '/accounts/37/delete', method: 'POST', handler: () => ok(null) }]))
  const app = await mountPage()
  await openDetail(app)
  dispatch(app.container, buttonByText(app.container, 'Xóa tài khoản'), 'click')
  await until(() => byName(app.container, 'confirmPhone'), 'delete dialog')
  assert.ok(text(dialogs(app)[0]).includes('0900000037'))
  const confirm = () => find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Xóa vĩnh viễn')[0]
  fill(app.container, byName(app.container, 'confirmPhone'), '0900000038')
  dispatch(app.container, confirm(), 'click')
  await until(() => text(app.container).includes('Số điện thoại không đúng'), 'mismatch')
  assert.equal(calls(fetches, 'POST', '/accounts/37/delete').length, 0)
  fill(app.container, byName(app.container, 'confirmPhone'), ' 0900000037 ')
  dispatch(app.container, confirm(), 'click')
  await until(() => calls(fetches, 'POST', '/accounts/37/delete').length === 1, 'deleted')
  await app.stop()
})

test('ACC-10: one history entry and the whole history are deleted only after confirming', async () => {
  const fetches = fakeFetch(rules([
    { prefix: '/accounts/37/history/11', method: 'DELETE', handler: () => ok(null) },
    { prefix: '/accounts/37/history', method: 'DELETE', handler: () => ok({ count: 2 }) },
  ]))
  const app = await mountPage()
  await openDetail(app)
  const entryButton = find(app.container, n => n.tagName === 'BUTTON' && (n.attributes['aria-label'] ?? '').startsWith('Xóa mục lịch sử'))[0]
  dispatch(app.container, entryButton, 'click')
  await until(() => dialogs(app).length === 1, 'entry confirm')
  assert.ok(text(dialogs(app)[0]).includes('xóa vĩnh viễn'))
  assert.equal(calls(fetches, 'DELETE', '/accounts/37/history/11').length, 0)
  dispatch(app.container, find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Xóa vĩnh viễn')[0], 'click')
  await until(() => calls(fetches, 'DELETE', '/accounts/37/history/11').length === 1, 'entry deleted')
  await until(() => dialogs(app).length === 0, 'dialog closed')
  dispatch(app.container, buttonByText(app.container, 'Xóa toàn bộ lịch sử'), 'click')
  await until(() => dialogs(app).length === 1, 'clear confirm')
  dispatch(app.container, find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Xóa toàn bộ')[0], 'click')
  await until(() => calls(fetches, 'DELETE', '/accounts/37/history').length === 1, 'history cleared')
  await app.stop()
})

test('LOC-01: the page and detail speak English for the Boss who chose it', async () => {
  fakeFetch(rules())
  const app = await mountPage({ lang: 'en' })
  await until(() => find(app.container, n => n.tagName === 'TH').length > 0, 'table')
  assert.deepEqual(find(app.container, n => n.tagName === 'TH').slice(1, 6).map(n => n.textContent.trim()), ['No.', 'Phone', 'Email', 'Verified', 'Full name'])
  dispatch(app.container, find(app.container, n => n.tagName === 'BUTTON' && n.attributes['aria-label'] === 'View details Khách 37')[0], 'click')
  await until(() => text(app.container).includes('Change history'), 'english detail')
  for (const words of ['Sign-in method', 'Delete account', 'Reset password', 'Lock account']) assert.ok(text(app.container).includes(words), words)
  assert.equal(staffText('Tài khoản của tôi', 'en'), 'My account')
  await app.stop()
})

const box = (app, label) => find(app.container, n => n.tagName === 'INPUT' && n.type === 'checkbox' && n.parentNode?.textContent?.trim() === label)[0]
const bulkButton = app => find(app.container, n => n.tagName === 'BUTTON' && n.textContent.includes('tài khoản đã chọn'))[0]

test('ACC-11: nothing ticked -> the bulk button is off; "Chọn tất cả" ticks the rows of this page only', async () => {
  const fetches = fakeFetch(rules())
  const app = await mountPage()
  await until(() => box(app, 'Chọn tất cả'), 'select all box')
  assert.equal(isDisabled(bulkButton(app)), true)
  check(app.container, box(app, 'Chọn tất cả'), !box(app, 'Chọn tất cả').checked)
  await until(() => bulkButton(app).textContent.includes('Xóa 2 tài khoản đã chọn'), 'two ticked')
  assert.equal(box(app, 'Chọn Khách 37').checked, true)
  assert.equal(box(app, 'Chọn Khách 38').checked, true)
  check(app.container, box(app, 'Chọn Khách 38'), !box(app, 'Chọn Khách 38').checked)
  await until(() => bulkButton(app).textContent.includes('Xóa 1 tài khoản đã chọn'), 'one ticked')
  assert.equal(fetches.filter(c => c.method !== 'GET').length, 0)
  await app.stop()
})

test('ACC-11: one confirmation lists the ticked accounts; allowed ones are deleted in turn, refused ones skipped with their reason', async () => {
  const fetches = fakeFetch(rules([
    { prefix: '/accounts/37/delete', method: 'POST', handler: () => ok(null) },
    { prefix: '/accounts/38/delete', method: 'POST', handler: () => fail(409, 'CONFLICT_STATE', 'Thao tác không hợp lệ ở trạng thái hiện tại') },
  ]))
  const app = await mountPage()
  await until(() => box(app, 'Chọn tất cả'), 'select all box')
  check(app.container, box(app, 'Chọn tất cả'), !box(app, 'Chọn tất cả').checked)
  await until(() => !isDisabled(bulkButton(app)), 'button on')
  dispatch(app.container, bulkButton(app), 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  const dialog = dialogs(app)[0]
  assert.ok(text(dialog).includes('Xóa vĩnh viễn 2 tài khoản?'))
  assert.ok(text(dialog).includes('Khách 37 · 0900000037'))
  assert.ok(text(dialog).includes('Khách 38 · 0900000038'))
  assert.equal(byName(app.container, 'confirmPhone'), undefined) // no typing (owner 30/11/2026)
  assert.equal(fetches.filter(c => c.method === 'POST').length, 0)
  dispatch(app.container, find(dialog, n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Xóa vĩnh viễn')[0], 'click')
  await until(() => text(app.container).includes('Đã xóa 1 tài khoản, bỏ qua 1:'), 'result')
  assert.ok(text(app.container).includes('Khách 38 · 0900000038: Thao tác không hợp lệ ở trạng thái hiện tại'))
  assert.deepEqual(fetches.filter(c => c.method === 'POST').map(c => c.url), ['/api/v1/accounts/37/delete', '/api/v1/accounts/38/delete'])
  assert.equal(isDisabled(bulkButton(app)), true) // the ticks are cleared
  await app.stop()
})

test('ACC-11: cancelling the confirmation deletes nothing', async () => {
  const fetches = fakeFetch(rules())
  const app = await mountPage()
  await until(() => box(app, 'Chọn Khách 37'), 'row box')
  check(app.container, box(app, 'Chọn Khách 37'), !box(app, 'Chọn Khách 37').checked)
  await until(() => !isDisabled(bulkButton(app)), 'button on')
  dispatch(app.container, bulkButton(app), 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  dispatch(app.container, find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === 'Hủy')[0], 'click')
  await until(() => dialogs(app).length === 0, 'closed')
  assert.equal(fetches.filter(c => c.method === 'POST').length, 0)
  await app.stop()
})
