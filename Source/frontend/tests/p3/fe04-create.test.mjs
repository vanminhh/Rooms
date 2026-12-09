import assert from 'node:assert/strict'
import test from 'node:test'
import { source, mountContractPage, summaryFixture, ok, fail, until, find, byName, fill, check, dispatch, buttonByText, isDisabled } from './contracts-dom.mjs'

const { ContractCreatePage } = source('pages/staff/ContractCreatePage.tsx')
const room = { id: 8, buildingId: 2, building: { code: 'A', name: 'Tòa A', isActive: true }, floor: 1, code: 'P101', price: 2_500_000, isActive: true, maxOccupants: 3, status: 'Trống', contractEligible: true, images: [], furniture: [] }
const prefill = { viewingId: 11, roomId: 8, buildingId: 2, roomCode: 'P101', signer: { fullName: 'Current guest', phone: '0900000993', email: 'guest@example.test' } }
const rules = (post, overrides = []) => [
  ...overrides,
  { prefix: '/rooms/8', handler: () => ok(room) },
  { prefix: '/rooms?', handler: () => ok([room], { page: 1, limit: 100, total: 1 }) },
  { prefix: '/services?', handler: () => ok([{ id: 4, name: 'Phí sinh hoạt', unit: 'PERSON', isActive: true }], { page: 1, limit: 100, total: 1 }) },
  { prefix: '/contracts/end-date?', handler: () => ok({ startDate: '2027-01-31', endDate: '2027-04-29', termMonths: 3 }) },
  { prefix: '/contracts', method: 'POST', handler: post ?? (() => ok(summaryFixture())) },
]
const page = (post, overrides) => mountContractPage(ContractCreatePage, { path: '/ql/hop-dong/moi', state: { viewing: prefill }, rules: rules(post, overrides) })
async function submit(app) {
  await until(() => find(app.container, n => n.tagName === 'FORM').length && app.container.textContent.includes('29/04/2027'), 'ready form')
  fill(app.container, byName(app.container, 'startDate'), '2027-01-31')
  dispatch(app.container, find(app.container, n => n.tagName === 'FORM')[0], 'submit')
}

test('FE-P3-04/D-41/CON-01: reviewed prefill, approved price default, server end-date, optional identity and success navigation', async () => {
  const app = await page()
  try {
    await submit(app)
    await until(() => app.router.state.location.pathname === '/ql/hop-dong/31', 'saved detail')
    const body = JSON.parse(app.calls.find(c => c.method === 'POST').body)
    assert.equal(body.rent, 2_500_000)
    assert.equal(body.deposit, 2_500_000)
    assert.equal(body.viewingId, 11)
    assert.deepEqual(body.vehicles, [])
    assert.deepEqual(body.signer, { fullName: 'Current guest', phone: '0900000993', email: 'guest@example.test' })
    assert.equal('endDate' in body, false)
  } finally { await app.stop() }
})

test('FE-P3-04/CON-02: identical room codes in two buildings show their own availability', async () => {
  const occupied = { ...room, id: 9, buildingId: 3, building: { name: 'Tòa B', code: 'B', isActive: true }, status: 'Đang thuê', contractEligible: false }
  const app = await mountContractPage(ContractCreatePage, { path: '/ql/hop-dong/moi', selection: 'all',
    rules: rules(undefined, [{ prefix: '/rooms?', handler: () => ok([room, occupied], { page: 1, limit: 100, total: 2 }) }]),
  })
  try {
    await until(() => app.container.textContent.includes('Tòa B'), 'buildings')
    const groups = find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class')?.includes('staff-room-building'))
    assert.equal(groups.length, 2)
    const choice = section => find(section, node => node.tagName === 'BUTTON' && node.textContent.includes('P101'))[0]
    assert.match(groups[0].textContent, /Tòa A.*Tầng 1.*Trống/)
    assert.match(groups[1].textContent, /Tòa B.*Đang thuê/)
    assert.equal(isDisabled(choice(groups[0])), false)
    assert.equal(isDisabled(choice(groups[1])), true)
  } finally { await app.stop() }
})

test('FE-P3-04/CON-14: enabling parking submits a normalized plate using the selected building service', async () => {
  const app = await page(undefined, [{ prefix: '/services?', handler: () => ok([
    { id: 12, name: 'Gửi xe máy', unit: 'VEHICLE', isActive: true },
  ], { page: 1, limit: 100, total: 1 }) }])
  try {
    await until(() => byName(app.container, 'signer.phone') && app.container.textContent.includes('29/04/2027'), 'ready')
    const checkbox = () => find(app.container, node => node.tagName === 'INPUT' && node.type === 'checkbox')[0]
    await until(() => checkbox() && !isDisabled(checkbox()), 'parking available')
    check(app.container, checkbox(), true)
    await until(() => byName(app.container, 'vehicles.0.plate'), 'first plate')
    fill(app.container, byName(app.container, 'vehicles.0.plate'), '29 b1-12345')
    await submit(app)
    await until(() => app.calls.some(call => call.method === 'POST'), 'create with parking')
    const body = JSON.parse(app.calls.find(call => call.method === 'POST').body)
    assert.deepEqual(body.vehicles, [{ plate: '29B1-12345', type: 'MOTORBIKE', serviceId: 12 }])
    assert.deepEqual(body.serviceIds, [])
  } finally { await app.stop() }
})

test('FE-P3-04/SCOPE-02: cached room data cannot reveal prefilled personal data before fresh permission check', async () => {
  const app = await mountContractPage(ContractCreatePage, { path: '/ql/hop-dong/moi', state: { viewing: prefill },
    seed(client) { client.setQueryDefaults(['contract-create-room'], { gcTime: Infinity }); client.setQueryData(['contract-create-room', '12:MANAGER:2', 8], room) },
    rules: rules(undefined, [{ prefix: '/rooms/8', handler: () => new Promise(() => {}) }]),
  })
  try {
    assert.equal(byName(app.container, 'signer.phone'), undefined)
    assert.doesNotMatch(app.container.textContent, /Current guest|0900000993/)
    assert.equal(app.calls.some(c => c.method === 'POST'), false)
  } finally { await app.stop() }
})

test('FE-P3-04/A-18/CON-07: a verified guest requires confirmation with account name/email before exact resubmission', async () => {
  let attempts = 0
  const app = await page(() => ++attempts === 1 ? fail(409, 'PHONE_TAKEN', 'Vui lòng xác nhận', { 'signer.phone': 'Vui lòng xác nhận', guestAccountId: '15', guestAccountName: 'Existing guest', guestAccountEmail: 'existing@example.test' }) : ok(summaryFixture()))
  try {
    await submit(app)
    await until(() => app.container.textContent.includes('Existing guest'), 'confirmation')
    assert.match(app.container.textContent, /existing@example.test/)
    assert.equal(attempts, 1)
    const original = JSON.parse(app.calls.find(c => c.method === 'POST').body)
    dispatch(app.container, buttonByText(app.container, 'Đã xác nhận, tiếp tục'), 'click')
    await until(() => attempts === 2, 'confirmed request')
    assert.deepEqual(JSON.parse(app.calls.filter(c => c.method === 'POST')[1].body), { ...original, confirmedGuestAccountId: 15 })
  } finally { await app.stop() }
})

test('FE-P3-04/CON-07: different viewing owner is explicitly confirmed and combined with guest confirmation', async () => {
  let attempts = 0
  const app = await page(() => {
    attempts++
    if (attempts === 1) return fail(409, 'CONFLICT_STATE', 'Khác người đặt lịch', { confirmDifferentViewingOwner: 'Người ký khác người đã đặt lịch. Xác nhận tiếp tục?' })
    if (attempts === 2) return fail(409, 'PHONE_TAKEN', 'Xác nhận guest', { guestAccountId: '15', guestAccountName: 'Guest', guestAccountEmail: '' })
    return ok(summaryFixture())
  })
  try {
    await submit(app)
    await until(() => buttonByText(app.container, 'Đã xác nhận, tiếp tục'), 'owner confirm')
    dispatch(app.container, buttonByText(app.container, 'Đã xác nhận, tiếp tục'), 'click')
    await until(() => app.container.textContent.includes('tài khoản Guest'), 'account confirm')
    dispatch(app.container, buttonByText(app.container, 'Đã xác nhận, tiếp tục'), 'click')
    await until(() => attempts === 3, 'third submission')
    const body = JSON.parse(app.calls.filter(c => c.method === 'POST').at(-1).body)
    assert.equal(body.confirmDifferentViewingOwner, true)
    assert.equal(body.confirmedGuestAccountId, 15)
  } finally { await app.stop() }
})

for (const [code, status, fields, message] of [
  ['ACCOUNT_LOCKED', 403, { 'signer.phone': 'Tài khoản của số này đang bị khóa' }, 'Tài khoản của số này đang bị khóa'],
  ['PHONE_TAKEN', 409, undefined, 'Số điện thoại đã được sử dụng'],
  ['EMAIL_TAKEN', 409, { 'signer.email': 'Email đã được dùng cho tài khoản khác' }, 'Email đã được dùng cho tài khoản khác'],
  ['ROOM_NOT_AVAILABLE', 409, undefined, 'Phòng không còn trống'],
]) test(`FE-P3-04/CON-07/UI-05: ${code} is visible without a misleading account confirmation`, async () => {
  const app = await page(() => fail(status, code, message, fields))
  try {
    await submit(app)
    await until(() => app.container.textContent.includes(message), 'API error')
    assert.equal(find(app.container, n => n.getAttribute('role') === 'dialog').length, 0)
    assert.equal(app.router.state.location.pathname, '/ql/hop-dong/moi')
  } finally { await app.stop() }
})

test('FE-P3-04/UI-04: closing account confirmation sends nothing, editing starts a new unconfirmed request', async () => {
  const app = await page(() => fail(409, 'PHONE_TAKEN', 'Xác nhận', { guestAccountId: '15', guestAccountName: 'Existing guest' }))
  try {
    await submit(app)
    await until(() => buttonByText(app.container, 'Hủy'), 'dialog')
    dispatch(app.container, buttonByText(app.container, 'Hủy'), 'click')
    fill(app.container, byName(app.container, 'signer.phone'), '0900000994')
    await submit(app)
    await until(() => app.calls.filter(c => c.method === 'POST').length === 2, 'new submission')
    const body = JSON.parse(app.calls.filter(c => c.method === 'POST')[1].body)
    assert.equal(body.signer.phone, '0900000994')
    assert.equal('confirmedGuestAccountId' in body, false)
  } finally { await app.stop() }
})

// CON-23 (owner 30/11/2026): the signer lookup fills name, phone and email from an existing guest or tenant account.
const lookupRows = [
  { id: 41, fullName: 'Khách Ngọc', phone: '0912345678', email: 'ngoc@example.test', role: 'GUEST', locked: false },
  { id: 42, fullName: 'Người thuê Ngọc Anh', phone: '0912345679', email: null, role: 'TENANT', locked: true },
]
const lookupCalls = app => app.calls.filter(c => c.url.startsWith('/api/v1/contracts/signer-lookup'))
const lookupBox = app => byName(app.container, 'signerLookup')
const pick = (app, name) => find(app.container, n => n.tagName === 'BUTTON' && n.textContent.includes(name))[0]

test('CON-23: two characters send nothing; after a pause the lookup asks once; picking fills name, phone and email for the contract', async () => {
  const app = await page(undefined, [{ prefix: '/contracts/signer-lookup', handler: () => ok(lookupRows) }])
  try {
    await until(() => lookupBox(app), 'lookup box')
    fill(app.container, lookupBox(app), 'ng')
    await new Promise(r => setTimeout(r, 400))
    assert.equal(lookupCalls(app).length, 0)
    fill(app.container, lookupBox(app), ' ngọc ')
    await until(() => pick(app, 'Khách Ngọc'), 'suggestions')
    assert.equal(lookupCalls(app).length, 1)
    // Only q: the endpoint refuses any other query field (forbidNonWhitelisted), so no page/limit.
    assert.deepEqual([...new URL(lookupCalls(app)[0].url, 'http://x').searchParams], [['q', 'ngọc']])
    assert.ok(pick(app, 'Người thuê Ngọc Anh').textContent.includes('đang bị khóa'))
    assert.ok(!pick(app, 'Khách Ngọc').textContent.includes('đang bị khóa'))
    dispatch(app.container, pick(app, 'Khách Ngọc'), 'click')
    await until(() => byName(app.container, 'signer.phone').value === '0912345678', 'filled')
    assert.equal(byName(app.container, 'signer.fullName').value, 'Khách Ngọc')
    assert.equal(byName(app.container, 'signer.email').value, 'ngoc@example.test')
    assert.ok(app.container.textContent.includes('Đã điền thông tin của Khách Ngọc'))
    // Still editable by hand (CON-23), then sent as typed.
    fill(app.container, byName(app.container, 'signer.fullName'), 'Khách Ngọc Sửa')
    await submit(app)
    await until(() => app.calls.some(c => c.method === 'POST'), 'created')
    assert.deepEqual(JSON.parse(app.calls.find(c => c.method === 'POST').body).signer, { fullName: 'Khách Ngọc Sửa', phone: '0912345678', email: 'ngoc@example.test' })
  } finally { await app.stop() }
})

test('CON-23: no match says so and the form keeps the typed details; Enter in the lookup never submits the contract', async () => {
  const app = await page(undefined, [{ prefix: '/contracts/signer-lookup', handler: () => ok([]) }])
  try {
    await until(() => lookupBox(app), 'lookup box')
    fill(app.container, lookupBox(app), 'zzzz')
    await until(() => app.container.textContent.includes('Không có tài khoản phù hợp. Có thể nhập tay bên dưới.'), 'empty')
    dispatch(app.container, lookupBox(app), 'keydown', { key: 'Enter' })
    await new Promise(r => setTimeout(r, 50))
    assert.equal(app.calls.filter(c => c.method === 'POST').length, 0)
    assert.equal(byName(app.container, 'signer.phone').value, '0900000993') // the viewing prefill (VIEW-05) is untouched
  } finally { await app.stop() }
})
