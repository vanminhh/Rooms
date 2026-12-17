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
  contactPhone: null, zaloUrl: null, facebookUrl: null, gender: null, dateOfBirth: null, buildings: [], contracts: [], viewingCount: 2,
  canEdit: true, canLock: true, canDelete: true, canResetPassword: true, ...extra,
})
const HISTORY = [
  { id: '11', createdAt: '2026-11-20T03:00:00.000Z', action: 'user.update', actor: { id: 1, fullName: 'Chủ trọ' },
    before: { phone: '0900000037', fullName: 'Khách cũ' }, after: { phone: '0911111111', fullName: 'Khách 37' } },
  { id: '12', createdAt: '2026-11-21T03:00:00.000Z', action: 'user.lock', actor: { id: 1, fullName: 'Chủ trọ' }, before: { isActive: true }, after: { isActive: false } },
]
const BUILDINGS = [{ id: 3, code: 'A1', name: 'Tòa An Lâm 1', isActive: true }, { id: 4, code: 'B2', name: 'Tòa cũ', isActive: false }]
const list = (rows, meta = {}) => ok(rows, { page: 1, limit: 20, total: rows.length, ...meta })

async function mountPage({ lang, client = new QueryClient({ defaultOptions: { queries: { retry: false } } }) } = {}) {
  const tree = h(QueryClientProvider, { client }, h(AccountsPage))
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
  assert.equal(find(app.container, n => n.tagName === 'DIALOG')[0]?.getAttribute('data-placement'), 'side')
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

async function openResetForm(app) {
  dispatch(app.container, buttonByText(app.container, 'Đặt lại mật khẩu'), 'click')
  const dialog = () => find(app.container, n => n.tagName === 'DIALOG' && 'open' in n.attributes)[0]
  await until(dialog, 'reset dialog')
  return find(dialog(), n => n.tagName === 'FORM')[0]
}

test('ACC-07: automatic reset is the default and shows the returned password once', async () => {
  const fetches = fakeFetch(rules([{ prefix: '/accounts/37/reset-password', method: 'POST', handler: () => ok({ temporaryPassword: 'Tam-9x7Q2' }) }]))
  const app = await mountPage()
  await openDetail(app)
  const form = await openResetForm(app)
  assert.deepEqual(find(form, n => n.tagName === 'OPTION').map(n => n.textContent), ['Tạo tự động', 'Tự nhập'])
  assert.equal(byName(form, 'temporaryPassword'), undefined)
  assert.equal(calls(fetches, 'POST', '/accounts/37/reset-password').length, 0)
  submit(app, form)
  await until(() => text(app.container).includes('Tam-9x7Q2'), 'password shown')
  assert.deepEqual(JSON.parse(calls(fetches, 'POST', '/accounts/37/reset-password')[0].body), {})
  dispatch(app.container, buttonByText(app.container, 'Đã ghi lại, đóng'), 'click')
  await until(() => !text(app.container).includes('Tam-9x7Q2'), 'password gone')
  await app.stop()
})

test('ACC-07: manual reset validates the masked field and submits the chosen password verbatim', async () => {
  const temporaryPassword = ' Tam-9x7Q2 '
  const fetches = fakeFetch(rules([{ prefix: '/accounts/37/reset-password', method: 'POST', handler: () => ok({ temporaryPassword }) }]))
  const app = await mountPage()
  await openDetail(app)
  const form = await openResetForm(app)
  const select = find(form, n => n.tagName === 'SELECT' && n.attributes.name === 'mode')[0]
  select.name = select.attributes.name // The fake select does not reflect its name attribute.
  select.value = 'manual'
  dispatch(app.container, select, 'change', { target: select })
  await until(() => byName(form, 'temporaryPassword'), 'manual password field')
  const input = byName(form, 'temporaryPassword')
  assert.equal(input.type, 'password')
  fill(app.container, input, '1234567')
  submit(app, form)
  await until(() => text(form).includes('Mật khẩu tối thiểu 8 ký tự'), 'minimum length error')
  assert.equal(calls(fetches, 'POST', '/accounts/37/reset-password').length, 0)

  fill(app.container, input, temporaryPassword)
  submit(app, form)
  await until(() => buttonByText(app.container, 'Đã ghi lại, đóng'), 'password shown')
  assert.deepEqual(calls(fetches, 'POST', '/accounts/37/reset-password').map(call => JSON.parse(call.body)), [{ temporaryPassword }])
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

// ACC-13 (D-54, owner 03/12/2026): managed buildings are changed on the manager's detail through PATCH /buildings/:id.
const managerDetail = (extra = {}) => detail({ role: 'MANAGER', buildings: [{ id: 3, code: 'A1', name: 'Tòa An Lâm 1', isActive: true }], canDelete: false, ...extra })
const ASSIGNABLE = [
  { id: 3, code: 'A1', name: 'Tòa An Lâm 1', isActive: true, managerId: 37, manager: { id: 37, fullName: 'Khách 37', isActive: true } },
  { id: 5, code: 'C3', name: 'Tòa trống', isActive: true, managerId: null, manager: null },
  { id: 6, code: 'D4', name: 'Tòa của Lan', isActive: true, managerId: 9, manager: { id: 9, fullName: 'Lan', isActive: true } },
  { id: 7, code: 'E5', name: 'Tòa đã khóa', isActive: false, managerId: null, manager: null },
]
const managerRules = (extra = []) => rules([
  ...extra,
  { prefix: '/accounts/37', method: 'GET', handler: () => ok(managerDetail()) },
  { prefix: '/buildings', method: 'GET', handler: () => list(ASSIGNABLE) },
])
const addSelect = app => byName(app.container, 'addBuilding')
const optionTexts = app => find(addSelect(app), n => n.tagName === 'OPTION').map(n => n.textContent.trim())
const pick = (app, value) => { const s = addSelect(app); s.value = value; dispatch(app.container, s, 'change', { target: s }) }
const confirmButton = (app, label) => find(dialogs(app)[0], n => n.tagName === 'BUTTON' && n.textContent.trim() === label)[0]

async function openManager(app) {
  await openDetail(app)
  dispatch(app.container, buttonByText(app.container, 'Thay đổi'), 'click')
  await until(() => addSelect(app) && optionTexts(app).length === 3, 'managed buildings block')
}

test('ACC-13: an editable manager shows its buildings and offers only active buildings that are not already its own', async () => {
  const fetches = fakeFetch(managerRules())
  const app = await mountPage()
  await openManager(app)
  assert.ok(text(app.container).includes('A1 · Tòa An Lâm 1'))
  assert.deepEqual(optionTexts(app), ['Chọn tòa', 'C3 · Tòa trống', 'D4 · Tòa của Lan (đang do Lan)'])
  assert.equal(fetches.filter(c => c.method !== 'GET').length, 0)
  await app.stop()
})

test('ACC-13: a free building is assigned after confirming, with one PATCH /buildings/:id carrying this manager', async () => {
  const fetches = fakeFetch(managerRules([{ prefix: '/buildings/5', method: 'PATCH', handler: () => ok(ASSIGNABLE[1]) }]))
  const app = await mountPage()
  await openManager(app)
  pick(app, '5')
  dispatch(app.container, buttonByText(app.container, 'Giao tòa'), 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  assert.ok(text(dialogs(app)[0]).includes('Giao tòa cho quản lý này?'))
  assert.equal(calls(fetches, 'PATCH', '/buildings/5').length, 0)
  const accountReads = calls(fetches, 'GET', '/accounts/37').length
  dispatch(app.container, confirmButton(app, 'Giao tòa'), 'click')
  await until(() => calls(fetches, 'PATCH', '/buildings/5').length === 1, 'assigned')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/buildings/5')[0].body), { managerId: 37 })
  await until(() => calls(fetches, 'GET', '/accounts/37').length > accountReads, 'detail refreshed')
  await app.stop()
})

test('ACC-13: a building of another manager warns with that name; cancelling sends nothing, confirming moves it', async () => {
  const fetches = fakeFetch(managerRules([{ prefix: '/buildings/6', method: 'PATCH', handler: () => ok(ASSIGNABLE[2]) }]))
  const app = await mountPage()
  await openManager(app)
  pick(app, '6')
  dispatch(app.container, buttonByText(app.container, 'Giao tòa'), 'click')
  await until(() => dialogs(app).length === 1, 'warning')
  assert.ok(text(dialogs(app)[0]).includes('Chuyển tòa sang quản lý này?'))
  assert.ok(text(dialogs(app)[0]).includes('Lan'))
  dispatch(app.container, confirmButton(app, 'Hủy'), 'click')
  await until(() => dialogs(app).length === 0, 'closed')
  assert.equal(calls(fetches, 'PATCH', '/buildings/6').length, 0)
  dispatch(app.container, buttonByText(app.container, 'Giao tòa'), 'click')
  await until(() => dialogs(app).length === 1, 'warning again')
  dispatch(app.container, confirmButton(app, 'Chuyển tòa'), 'click')
  await until(() => calls(fetches, 'PATCH', '/buildings/6').length === 1, 'moved')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/buildings/6')[0].body), { managerId: 37 })
  await app.stop()
})

test('ACC-13 / BLD-03: a third building can be selected from page two and assigned', async () => {
  const fetches = fakeFetch(managerRules([
    { prefix: '/accounts/37', method: 'GET', handler: () => ok(managerDetail({ buildings: [ASSIGNABLE[0], { id: 8, code: 'B2', name: 'Tòa B', isActive: true }] })) },
    { prefix: '/buildings', method: 'GET', handler: call => {
      const page = Number(query(call).get('page') ?? 1)
      return list(page === 1 ? [ASSIGNABLE[0], ASSIGNABLE[2]] : [ASSIGNABLE[1]], { page, limit: 2, total: 3 })
    } },
    { prefix: '/buildings/5', method: 'PATCH', handler: () => ok({ ...ASSIGNABLE[1], managerId: 37 }) },
  ]))
  const app = await mountPage()
  await openManager(app)
  pick(app, '5')
  dispatch(app.container, buttonByText(app.container, 'Giao tòa'), 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  dispatch(app.container, confirmButton(app, 'Giao tòa'), 'click')
  await until(() => calls(fetches, 'PATCH', '/buildings/5').length === 1, 'third building assigned')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/buildings/5')[0].body), { managerId: 37 })
  await app.stop()
})

test('ACC-13 / BLD-04: unassigning warns about the Boss contact, then sends managerId null', async () => {
  const fetches = fakeFetch(managerRules([{ prefix: '/buildings/3', method: 'PATCH', handler: () => ok({ ...ASSIGNABLE[0], managerId: null, manager: null }) }]))
  const app = await mountPage()
  await openManager(app)
  dispatch(app.container, find(app.container, n => n.tagName === 'BUTTON' && n.attributes['aria-label'] === 'Bỏ giao tòa A1')[0], 'click')
  await until(() => dialogs(app).length === 1, 'confirm')
  assert.ok(text(dialogs(app)[0]).includes('chuyển về Boss'))
  dispatch(app.container, confirmButton(app, 'Bỏ giao tòa'), 'click')
  await until(() => calls(fetches, 'PATCH', '/buildings/3').length === 1, 'unassigned')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/buildings/3')[0].body), { managerId: null })
  await app.stop()
})

test('ACC-13 / UI-06: no building editing for a guest or a manager the API marks as not editable', async () => {
  for (const shown of [detail(), managerDetail({ canEdit: false, canLock: false, canResetPassword: false, isDeleted: true })]) {
    const fetches = fakeFetch(rules([{ prefix: '/accounts/37', method: 'GET', handler: () => ok(shown) }]))
    const app = await mountPage()
    await openDetail(app)
    assert.equal(addSelect(app), undefined)
    assert.equal(calls(fetches, 'GET', '/buildings').length, 1) // only the list's building filter
    await app.stop()
  }
})

// ACC-15 (D-54, owner 03/12/2026): the Boss reads and edits gender and date of birth; the history shows old → new.
test('ACC-15: the detail shows Giới tính and Ngày sinh (— when not given) and the history in Vietnamese words and dd/mm/yyyy', async () => {
  const history = [{ id: '21', createdAt: '2026-12-01T03:00:00.000Z', action: 'user.update', actor: { id: 1, fullName: 'Chủ trọ' },
    before: { gender: null, dateOfBirth: null }, after: { gender: 'FEMALE', dateOfBirth: '1990-05-20' } }]
  fakeFetch(rules([
    { prefix: '/audit-logs', handler: () => list([...HISTORY, ...history]) },
    { prefix: '/accounts/37', method: 'GET', handler: () => ok(detail({ gender: 'FEMALE', dateOfBirth: '1990-05-20' })) },
  ]))
  const app = await mountPage()
  await openDetail(app)
  const facts = Object.fromEntries(find(app.container, n => n.tagName === 'DT').map(dt => [dt.textContent.trim(), dt.parentNode && find(dt.parentNode, n => n.tagName === 'DD')[0]?.textContent.trim()]))
  assert.equal(facts['Giới tính'], 'Nữ')
  assert.equal(facts['Ngày sinh'], '20/05/1990')
  assert.ok(text(app.container).includes('Giới tính: (trống) → Nữ'))
  assert.ok(text(app.container).includes('Ngày sinh: (trống) → 20/05/1990'))
  await app.stop()
})

test('ACC-15: the edit sends only the changed gender and date of birth; empty clears; an API field error lands on the field', async () => {
  const fetches = fakeFetch(rules([
    { prefix: '/accounts/37', method: 'GET', handler: () => ok(detail({ gender: 'MALE', dateOfBirth: '1985-01-02' })) },
    { prefix: '/accounts/37', method: 'PATCH', handler: call => JSON.parse(call.body).dateOfBirth === '2999-01-01'
      ? fail(400, 'VALIDATION_FAILED', 'Dữ liệu không hợp lệ', { dateOfBirth: 'Ngày sinh không hợp lệ' }) : ok(detail()) },
  ]))
  const app = await mountPage()
  await openDetail(app)
  dispatch(app.container, buttonByText(app.container, 'Sửa thông tin'), 'click')
  await until(() => byName(app.container, 'gender'), 'edit form')
  const form = find(app.container, n => n.tagName === 'FORM' && n.attributes.class === 'accounts-form')[0]
  assert.equal(byName(app.container, 'gender').value, 'MALE')
  assert.equal(byName(app.container, 'dateOfBirth').value, '1985-01-02')
  fill(app.container, byName(app.container, 'dateOfBirth'), '2999-01-01')
  submit(app, form)
  await until(() => text(app.container).includes('Ngày sinh không hợp lệ'), 'field error')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/accounts/37')[0].body), { dateOfBirth: '2999-01-01' })
  const gender = byName(app.container, 'gender'); gender.value = ''; dispatch(app.container, gender, 'change', { target: gender })
  fill(app.container, byName(app.container, 'dateOfBirth'), '')
  submit(app, form)
  await until(() => calls(fetches, 'PATCH', '/accounts/37').length === 2, 'cleared')
  assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/accounts/37')[1].body), { gender: null, dateOfBirth: null })
  await app.stop()
})

test('ACC-17: changing a tenant address clears verification until Boss explicitly selects it again', async () => {
  const fetches = fakeFetch(rules([
    { prefix: '/accounts/37', method: 'GET', handler: () => ok(detail({ role: 'TENANT' })) },
    { prefix: '/accounts/37', method: 'PATCH', handler: () => ok(detail({ role: 'TENANT' })) },
  ]))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const app = await mountPage({ client })
  try {
    await openDetail(app)
    dispatch(app.container, buttonByText(app.container, 'Sửa thông tin'), 'click')
    const select = () => byName(app.container, 'emailVerified')
    await until(select, 'verification field')
    const selected = () => select().options.find(option => option.selected)?.value
    assert.equal(selected(), 'yes')
    const refreshed = detail({ role: 'TENANT', email: 'other@example.com', fullName: 'Updated by staff' })
    client.setQueryData(['accounts', 'detail', 37], refreshed)
    await until(() => text(app.container).includes(refreshed.fullName), 'other editor update')
    fill(app.container, byName(app.container, 'email'), 'new@example.com')
    await until(() => selected() === 'no', 'new address starts unverified')
    select().value = 'yes'
    dispatch(app.container, select(), 'change', { target: select() })
    submit(app, find(app.container, n => n.tagName === 'FORM').at(-1))
    await until(() => calls(fetches, 'PATCH', '/accounts/37').length, 'account saved')
    assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', '/accounts/37')[0].body),
      { email: 'new@example.com', emailVerified: true, expectedEmail: 'k37@example.com' })
  } finally { await app.stop() }
})

test('ACC-17: manager saves only the displayed tenant email and verification state', async () => {
  const { TenantEmailVerification } = mod('features/accounts/TenantEmailVerification.tsx')
  const path = '/accounts/37/email-verification'
  const fetches = fakeFetch([
    { prefix: path, method: 'GET', handler: () => ok({ email: 'tenant@example.com', emailVerified: false }) },
    { prefix: path, method: 'PATCH', handler: () => ok({ email: 'tenant@example.com', emailVerified: true }) },
  ])
  let closed = false
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const app = await mount(h(QueryClientProvider, { client }, h(TenantEmailVerification, {
    id: 37, name: 'Tenant', scope: 'manager:2', onClose: () => { closed = true },
  })))
  try {
    const select = () => find(app.container, n => n.tagName === 'SELECT')[0]
    await until(select, 'scoped email loaded')
    select().value = 'yes'
    dispatch(app.container, select(), 'change', { target: select() })
    submit(app, find(app.container, n => n.tagName === 'FORM')[0])
    await until(() => closed, 'saved')
    assert.deepEqual(JSON.parse(calls(fetches, 'PATCH', path)[0].body), { expectedEmail: 'tenant@example.com', emailVerified: true })
  } finally { await app.stop() }
})

test('ACC-04 / BLD-04: Boss edits the manager public phone independently of the login phone', async () => {
  let contactPhone = '0900000002'
  const requests = fakeFetch(rules([
    { prefix: '/accounts/37', method: 'GET', handler: () => ok(managerDetail({ contactPhone })) },
    { prefix: '/accounts/37', method: 'PATCH', handler: call => {
      contactPhone = JSON.parse(call.body).contactPhone
      return ok(managerDetail({ contactPhone }))
    } },
  ]))
  const app = await mountPage()
  try {
    await openDetail(app)
    dispatch(app.container, buttonByText(app.container, 'Sửa số liên hệ'), 'click')
    await until(() => byName(app.container, 'contactPhone'), 'public contact editor')
    const field = byName(app.container, 'contactPhone')
    const form = find(app.container, n => n.tagName === 'FORM' && n.contains(field))[0]
    fill(app.container, field, 'invalid')
    submit(app, form)
    await until(() => text(app.container).includes('Số điện thoại không hợp lệ'), 'invalid public number')
    assert.equal(calls(requests, 'PATCH', '/accounts/37').length, 0)
    fill(app.container, field, '0987654321')
    submit(app, form)
    await until(() => !byName(app.container, 'contactPhone') && text(app.container).includes('0987654321'), 'saved contact')
    assert.deepEqual(JSON.parse(calls(requests, 'PATCH', '/accounts/37')[0].body), { contactPhone: '0987654321' })
  } finally { await app.stop() }
})

for (const role of ['MANAGER', 'TENANT']) {
  test('ACC-02 / ACC-04: ' + role + ' drawer shows saved email independently of Google while refetch is pending', async () => {
    const original = detail({ role, email: 'old@example.com', googleEmail: null })
    let saved = false
    fakeFetch(rules([
      { prefix: '/accounts/37', method: 'GET', handler: () => saved ? new Promise(() => {}) : ok(original) },
      { prefix: '/accounts/37', method: 'PATCH', handler: () => {
        saved = true
        return ok({ ...original, email: 'changed@example.com', emailVerified: false })
      } },
    ]))
    const app = await mountPage()
    try {
      await openDetail(app)
      dispatch(app.container, buttonByText(app.container, 'Sửa thông tin'), 'click')
      await until(() => byName(app.container, 'fullName'), 'edit form')
      fill(app.container, byName(app.container, 'email'), 'changed@example.com')
      submit(app, find(app.container, n => n.tagName === 'FORM' && n.attributes.class === 'accounts-form')[0])
      const facts = () => find(app.container, n => n.tagName === 'DL' && n.attributes.class?.includes('accounts-facts'))[0]?.textContent ?? ''
      await until(() => facts().includes('Email tài khoảnchanged@example.com'), 'saved email in account facts')
      assert.ok(facts().includes('Trạng thái xác minh emailChưa xác minh'))
      assert.ok(facts().includes('Gmail đã liên kếtChưa liên kết'))
    } finally { await app.stop() }
  })
}
