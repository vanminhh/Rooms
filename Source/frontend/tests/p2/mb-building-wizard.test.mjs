import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, fail, until, wait, byName, buttonByText, dispatch, fill, find, selectOption, check, isDisabled } from '../p3/contracts-dom.mjs'

const { BuildingWizard } = source('features/buildings/BuildingWizard.tsx')
// The map renderer is an external UI edge in this wizard integration test.
let pickerNormalizedAddress
source('features/buildings/BuildingLocationPicker.tsx').BuildingLocationPicker = ({ value, onChange }) =>
  React.createElement('button', { type: 'button', onClick: () => onChange({ latitude: 21.034883, longitude: 105.787744 }, pickerNormalizedAddress) }, value ? 'Đã chọn vị trí kiểm thử' : 'Chọn vị trí kiểm thử')
const { ServiceForm } = source('features/buildings/ServiceForm.tsx')
const { RatePlanForm } = source('features/pricing/RatePlanForm.tsx')
const { rememberBuildingCreate, pendingBuildingCreate, clearBuildingCreate, canReplayBuildingCreate } = source('features/buildings/building-create-recovery.ts')
const { setupFromSource } = source('features/buildings/building-setup.ts')
const { BuildingForm } = source('features/buildings/BuildingForm.tsx')
const { BuildingDetailPage } = source('pages/staff/BuildingDetailPage.tsx')
const { HANOI_WARDS } = source('features/buildings/hanoi-wards.ts')
const { wardLocations } = source('features/public/ward-locations.ts')
const sourceBuilding = { id: 2, code: 'CG01', name: 'Tòa nguồn', address: 'A', district: 'Cầu Giấy', ward: 'Dịch Vọng',
  waterMode: 'PER_M3', dueDays: 5, managerId: null, manager: null, amenities: ['PARKING'], legacyAmenities: [],
  description: 'Không sao chép', isActive: true, floorCount: 5, plannedRoomCount: 20, internalNote: null, roomCount: 3,
  pendingViewingCount: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const createdBuilding = { ...sourceBuilding, id: 9, code: 'CG02', name: 'Tòa mới', amenities: [] }
const plan = (id, kind, serviceId, effectiveFrom, unitPrice) => ({ id, kind, serviceId, status: 'APPROVED', effectiveFrom,
  tiers: [{ tierNo: 1, upTo: null, unitPrice }] })
const service = (id, name, isActive = true) => ({ id, name, unit: 'ROOM', isActive, buildingId: 2, hasCurrentRate: true })
const wizardForm = (app, name) => find(app.container, node => node.tagName === 'FORM' && node.getAttribute('class') === name)[0]
const createCalls = app => app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/buildings'))
const activeStep = app => find(app.container, node => node.getAttribute?.('aria-current') === 'step')[0]?.textContent

async function enterRoomStep(app) {
  await until(() => wizardForm(app, 'building-setup'), 'setup')
  const setup = wizardForm(app, 'building-setup')
  assert.equal(buttonByText(setup, 'Tạo tòa'), undefined)
  assert.ok(buttonByText(setup, 'Tiếp tục'))
  dispatch(app.container, setup, 'submit')
  await until(() => activeStep(app)?.includes('Danh sách phòng') && buttonByText(app.container, 'Tạo tòa'), 'final create action')
  assert.equal(createCalls(app).length, 0, 'arriving at step 3 makes no create request')
}

function createFromRoomStep(app) {
  dispatch(app.container, wizardForm(app, 'staff-bulk-rooms'), 'submit')
}

async function addRoom(app) {
  await until(() => buttonByText(app.container, 'Thêm 1 phòng'), 'room step actions')
  dispatch(app.container, buttonByText(app.container, 'Thêm 1 phòng'), 'click')
  await until(() => byName(app.container, 'rows.0.code'), 'new room row')
}

test('BLD-01/D-66: the official Hanoi list contains all current wards and communes', () => {
  assert.equal(HANOI_WARDS.length, 126)
  assert.equal(HANOI_WARDS.filter(item => item.name.startsWith('Phường ')).length, 51)
  assert.equal(HANOI_WARDS.filter(item => item.name.startsWith('Xã ')).length, 75)
  assert.equal(new Set(HANOI_WARDS.map(item => item.code)).size, 126)
  assert.ok(HANOI_WARDS.some(item => item.name === 'Phường Thanh Xuân'))
  assert.ok(HANOI_WARDS.some(item => item.name === 'Xã Đông Anh'))
})

test('BLD-01/D-66: typing without accents filters the ward list and selecting a result stores the official name', async () => {
  const app = await mountContractPage(BuildingForm, { role: 'BOSS', props: { onNext() {} }, rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
  ] })
  try {
    const field = byName(app.container, 'ward')
    fill(app.container, field, 't')
    await until(() => buttonByText(app.container, 'Phường Tây Hồ'), 'ward starting with T')
    const choices = find(app.container, node => node.getAttribute?.('role') === 'option').map(node => node.textContent)
    assert.deepEqual(choices.slice(0, 2), ['Xã Tam Hưng', 'Phường Tây Hồ'])
    fill(app.container, field, 'tay')
    await until(() => buttonByText(app.container, 'Phường Tây Hồ'), 'matching ward')
    assert.equal(buttonByText(app.container, 'Phường Cầu Giấy'), undefined)
    dispatch(app.container, buttonByText(app.container, 'Phường Tây Hồ'), 'click')
    await until(() => field.value === 'Phường Tây Hồ', 'official name selected')
    assert.equal(field.getAttribute('aria-expanded'), 'false')
  } finally { await app.stop() }
})

test('BLD-01/D-68: keyboard selects a filtered ward and unknown text cannot be submitted as a ward', async () => {
  const results = []
  const app = await mountContractPage(BuildingForm, { role: 'BOSS', props: { onNext: input => results.push(input) }, rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
  ] })
  try {
    const field = byName(app.container, 'ward')
    fill(app.container, field, 'tay ho')
    await until(() => buttonByText(app.container, 'Phường Tây Hồ'), 'filtered ward')
    dispatch(app.container, field, 'keydown', { key: 'ArrowDown', keyCode: 40 })
    await wait(20)
    dispatch(app.container, field, 'keydown', { key: 'Enter', keyCode: 13 })
    await until(() => field.value === 'Phường Tây Hồ', 'keyboard selected ward')
    fill(app.container, field, 'khong-co-phuong-nay')
    await until(() => app.container.textContent.includes('Không tìm thấy phường/xã.'), 'no matching ward')
    assert.equal(find(app.container, node => node.getAttribute?.('role') === 'listbox').length, 1)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await wait(30)
    assert.equal(results.length, 0)
  } finally { await app.stop() }
})

test('BLD-12/D-68: confirming a formatted map address updates the input and submits it with the confirmed pin', async () => {
  const results = []
  const app = await mountContractPage(BuildingForm, { role: 'BOSS', props: { onNext: input => results.push(input) }, rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
  ] })
  try {
    for (const [name, value] of [['code', 'TH01'], ['name', 'Tòa Tây Hồ'], ['address', '185 trích sài tây hồ hà nội'], ['ward', 'Phường Tây Hồ']]) {
      fill(app.container, byName(app.container, name), value)
    }
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    pickerNormalizedAddress = '185 Phố Trích Sài'
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => byName(app.container, 'address').value === '185 Phố Trích Sài', 'formatted address applied')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => results.length === 1, 'building details accepted')
    assert.equal(results[0].address, '185 Phố Trích Sài')
    assert.equal(results[0].ward, 'Phường Tây Hồ')
    assert.equal(results[0].latitude, 21.034883)
  } finally { pickerNormalizedAddress = undefined; await app.stop() }
})

test('BLD-12/D-68: editing a building sends the map-formatted address together with the newly confirmed coordinates', async () => {
  const existing = { ...sourceBuilding, address: '100 Trích Sài', ward: 'Phường Tây Hồ', district: '',
    latitude: 21.03, longitude: 105.79, photoUrl: null }
  const app = await mountContractPage(BuildingForm, { role: 'BOSS', props: { building: existing }, rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings/2', method: 'PATCH', handler: () => ok(existing) },
  ] })
  try {
    fill(app.container, byName(app.container, 'address'), '185 trích sài tây hồ hà nội')
    pickerNormalizedAddress = '185 Phố Trích Sài'
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => byName(app.container, 'address').value === '185 Phố Trích Sài', 'address normalized')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'PATCH'), 'building updated')
    const sent = JSON.parse(app.calls.find(call => call.method === 'PATCH').body)
    assert.equal(sent.address, '185 Phố Trích Sài')
    assert.equal(sent.ward, 'Phường Tây Hồ')
    assert.equal(sent.latitude, 21.034883)
    assert.equal(sent.longitude, 105.787744)
    assert.equal(sent.expectedUpdatedAt, existing.updatedAt)
  } finally { pickerNormalizedAddress = undefined; await app.stop() }
})

test('PUB-08/D-66: public ward counts merge across legacy district groups without dropping new addresses', () => {
  assert.deepEqual(wardLocations([
    { district: 'Cầu Giấy', roomCount: 3, wards: [{ ward: 'Dịch Vọng', roomCount: 2 }, { ward: 'Phường Cầu Giấy', roomCount: 1 }] },
    { district: '', roomCount: 4, wards: [{ ward: 'Phường Cầu Giấy', roomCount: 4 }] },
  ]), [{ ward: 'Dịch Vọng', roomCount: 2 }, { ward: 'Phường Cầu Giấy', roomCount: 5 }])
})

test('BLD-12/D-66: changing the ward or street invalidates a confirmed pin even when the text is restored', async () => {
  const results = []
  const app = await mountContractPage(BuildingForm, { role: 'BOSS', props: { onNext: input => results.push(input) }, rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
  ] })
  try {
    assert.equal(byName(app.container, 'district'), undefined)
    assert.equal(byName(app.container, 'ward').getAttribute('role'), 'combobox')
    for (const [name, value] of [['code', 'HN01'], ['name', 'Tòa mới'], ['address', '326 Nguyễn Huy Tưởng']]) {
      fill(app.container, byName(app.container, name), value)
    }
    fill(app.container, byName(app.container, 'ward'), 'Phường Thanh Xuân')
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    await wait(40)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await wait(30)
    fill(app.container, byName(app.container, 'address'), '328 Nguyễn Huy Tưởng')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.container.textContent.includes('Vui lòng xác nhận vị trí tòa trên bản đồ.'), 'new street requires confirmation')
    assert.equal(results.length, 0)
    fill(app.container, byName(app.container, 'address'), '326 Nguyễn Huy Tưởng')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await wait(30)
    assert.equal(results.length, 0, 'restoring text must not resurrect an old confirmation')
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await wait(30)
    fill(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await wait(30)
    assert.equal(results.length, 0, 'changing ward also requires confirmation')
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => results.length === 1, 'confirmed location submitted')
    assert.equal(results[0].ward, 'Phường Cầu Giấy')
    assert.equal(results[0].district, '')
    assert.equal(results[0].latitude, 21.034883)
    assert.equal(results[0].longitude, 105.787744)
  } finally { await app.stop() }
})

test('BLD-12/D-66: an existing old address is retained on unrelated edits and updated only after confirmation', async () => {
  const old = { ...sourceBuilding, latitude: 21.03, longitude: 105.79, photoUrl: null }
  const app = await mountContractPage(BuildingForm, { role: 'BOSS', props: { building: old }, rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings/2', method: 'PATCH', handler: () => ok(old) },
  ] })
  try {
    assert.equal(byName(app.container, 'ward').value, 'Dịch Vọng')
    fill(app.container, byName(app.container, 'description'), 'Mới')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'PATCH'), 'old address saved')
    const first = JSON.parse(app.calls.find(call => call.method === 'PATCH').body)
    for (const field of ['address', 'ward', 'district', 'latitude', 'longitude']) {
      assert.equal(Object.hasOwn(first, field), false, `unrelated edit must not overwrite a concurrent ${field} change`)
    }
    assert.equal(first.expectedUpdatedAt, old.updatedAt, 'other stale fields cannot overwrite newer changes')
    fill(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.container.textContent.includes('Vui lòng xác nhận vị trí tòa trên bản đồ.'), 'updated ward requires confirmation')
    assert.equal(app.calls.filter(call => call.method === 'PATCH').length, 1)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.filter(call => call.method === 'PATCH').length === 2, 'updated address saved')
    const second = JSON.parse(app.calls.filter(call => call.method === 'PATCH')[1].body)
    assert.equal(second.ward, 'Phường Cầu Giấy')
    assert.equal(second.district, '')
    assert.equal(second.latitude, 21.034883)
  } finally { await app.stop() }
})

test('BLD-12/D-66: a background refetch cannot make an old form submit a newer building version', async () => {
  const original = { ...sourceBuilding, latitude: 21.03, longitude: 105.79, photoUrl: null, updatedAt: '2026-12-12T10:00:00.000Z' }
  let refetch
  function Form() {
    const [building, setBuilding] = React.useState(original)
    refetch = setBuilding
    return React.createElement(BuildingForm, { building })
  }
  const app = await mountContractPage(Form, { role: 'BOSS', rules: [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings/2', method: 'PATCH', handler: () => ok(original) },
  ] })
  try {
    refetch({ ...original, address: 'Địa chỉ mới', ward: 'Phường Cầu Giấy', district: '', updatedAt: '2026-12-12T10:00:01.000Z' })
    await wait(30)
    assert.equal(byName(app.container, 'ward').value, 'Dịch Vọng', 'the form keeps its original address')
    dispatch(app.container, buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'click')
    await wait(30)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'PATCH'), 'location submitted')
    const sent = JSON.parse(app.calls.find(call => call.method === 'PATCH').body)
    assert.equal(sent.expectedUpdatedAt, '2026-12-12T10:00:00.000Z')
    assert.equal(Object.hasOwn(sent, 'address'), false)
  } finally { await app.stop() }
})

test('BLD-12/D-66: the detail page preserves an open address draft across a background refetch', async () => {
  const original = { ...sourceBuilding, latitude: 21.03, longitude: 105.79, photoUrl: null, updatedAt: '2026-12-12T10:00:00.000Z' }
  const meta = { page: 1, limit: 1, total: 1 }
  let client
  const app = await mountContractPage(BuildingDetailPage, { path: '/ql/toa-nha/2', routePath: '/ql/toa-nha/:id', role: 'BOSS',
    seed: value => { client = value }, rules: [
      { prefix: '/buildings?', method: 'GET', handler: () => ok([original], meta) },
      { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
      { prefix: '/services?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
      { prefix: '/buildings/2/settings', method: 'GET', handler: () => ok({
        bank_account: { source: 'GLOBAL', value: null }, contract_template: { source: 'GLOBAL', value: null },
        default_contact: { source: 'GLOBAL', value: null },
      }) },
      { prefix: '/buildings/2', method: 'PATCH', handler: () => fail(409, 'CONFLICT_STATE', 'Tòa đã thay đổi') },
    ] })
  try {
    await until(() => buttonByText(app.container, 'Sửa thông tin tòa'), 'building loaded')
    dispatch(app.container, buttonByText(app.container, 'Sửa thông tin tòa'), 'click')
    await until(() => byName(app.container, 'address'), 'edit form')
    fill(app.container, byName(app.container, 'address'), '3 Xuân Thủy')
    fill(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await wait(30)
    client.setQueryData(['buildings', 'detail', 2, true], { data: [{
      ...original, address: 'Địa chỉ khác', ward: 'Phường Thanh Xuân', district: '', updatedAt: '2026-12-12T10:00:01.000Z',
    }], meta })
    await wait(50)
    assert.equal(byName(app.container, 'address').value, '3 Xuân Thủy')
    assert.ok(buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'the confirmed draft pin remains in the form')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'PATCH'), 'draft submitted')
    const sent = JSON.parse(app.calls.find(call => call.method === 'PATCH').body)
    assert.equal(sent.address, '3 Xuân Thủy')
    assert.equal(sent.expectedUpdatedAt, '2026-12-12T10:00:00.000Z')
  } finally { await app.stop() }
})

test('BLD-11/A-57: source setup includes active services and the currently applicable prices only', () => {
  const result = setupFromSource([service(1, 'Wifi'), service(2, 'Chưa có giá'), service(3, 'Đã khóa', false)], [
    plan(1, 'SERVICE', 1, '2020-01-01', 90000), plan(2, 'SERVICE', 1, '2024-01-01', 100000),
    plan(3, 'SERVICE', 1, '2099-01-01', 200000), plan(4, 'ELECTRIC', null, '2024-01-01', 3000),
  ], '2026-12-12')
  assert.deepEqual(result.services.map(item => [item.name, item.unitPrice]), [['Wifi', '100000'], ['Chưa có giá', '']])
  assert.deepEqual(result.utilityRates.map(item => item.kind), ['ELECTRIC'])
})

test('BLD-11/A-61: prefills editable setup, creates once, and retries room errors without creating a second building', async () => {
  let finished = null
  let roomAttempts = 0
  let buildingAttempts = 0
  let buildingEdits = 0
  const app = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose: value => { finished = value } }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: () => ok([sourceBuilding], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/services?', method: 'GET', handler: () => ok([service(1, 'Wifi')], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/buildings/2/settings', method: 'GET', handler: () => ok({
      bank_account: { source: 'BUILDING', value: { bankBin: '970436', bankName: 'VCB', accountNo: '1111', accountName: 'ROOMS' } },
      contract_template: { source: 'BUILDING', value: { content: 'Mẫu {{contract.code}}', isDraft: true } },
      default_contact: { source: 'GLOBAL', value: { phone: '0900000001' } },
    }) },
    { prefix: '/buildings/9/settings', method: 'GET', handler: () => ok({
      bank_account: { source: 'GLOBAL', value: null }, contract_template: { source: 'GLOBAL', value: null },
      default_contact: { source: 'GLOBAL', value: null },
    }) },
    { prefix: '/buildings/9/settings', method: 'PATCH', handler: () => ok({
      bank_account: { source: 'GLOBAL', value: null }, contract_template: { source: 'BUILDING', value: { content: 'Mẫu riêng', isDraft: true } },
      default_contact: { source: 'GLOBAL', value: null },
    }) },
    { prefix: '/services', method: 'POST', handler: () => ok({ ...service(42, 'Dọn dẹp'), buildingId: 9 }) },
    { prefix: '/rate-plans', method: 'POST', handler: () => ok(plan(8, 'ELECTRIC', null, '2099-01-01', 3500)) },
    { prefix: '/rate-plans?', method: 'GET', handler: () => ok([
      plan(1, 'SERVICE', 1, '2020-01-01', 90000), plan(2, 'SERVICE', 1, '2024-01-01', 100000),
      plan(3, 'ELECTRIC', null, '2024-01-01', 3000), plan(4, 'WATER', null, '2024-01-01', 15000),
    ], { page: 1, limit: 100, total: 4 }) },
    { prefix: '/buildings', method: 'POST', handler: () => ++buildingAttempts === 1
      ? fail(503, 'INTERNAL_ERROR', 'Tạm lỗi, thử lại') : ok(createdBuilding) },
    { prefix: '/buildings/9', method: 'PATCH', handler: call => {
      const input = JSON.parse(call.body)
      buildingEdits++
      return ok({ ...createdBuilding, name: input.name, updatedAt: `2026-01-01T00:00:0${buildingEdits}.000Z` })
    } },
    { prefix: '/rooms/bulk', method: 'POST', handler: () => ++roomAttempts === 1
      ? fail(400, 'VALIDATION_FAILED', 'Kiểm tra lại', { 'rows[0].code': 'Mã phòng đã có trong tòa', 'rows[0].hasBalcony': 'Giá trị ban công không hợp lệ' })
      : ok({ created: [], prices: [] }) },
  ] })
  try {
    await until(() => byName(app.container, 'wizardSource')?.options?.some(option => option.value === '2'), 'source options')
    selectOption(app.container, byName(app.container, 'wizardSource'), '2')
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B']]) {
      fill(app.container, byName(app.container, name), value)
    }
    fill(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'location selected')
    assert.equal(byName(app.container, 'description').value, '', 'description is not copied')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => byName(app.container, 'services.0.unitPrice'), 'service setup')
    assert.equal(byName(app.container, 'services.0.unitPrice').value, '100.000')
    assert.equal(buttonByText(app.container, 'Thêm giá điện'), undefined, 'an existing rate does not need a disabled add button')
    assert.equal(buttonByText(app.container, 'Thêm giá nước'), undefined)
    const electricCard = find(app.container, node => node.tagName === 'FIELDSET' && node.getAttribute('class') === 'building-setup-block building-rate-card' && node.textContent.includes('Giá điện'))[0]
    dispatch(app.container, buttonByText(electricCard, 'Bỏ đơn giá này'), 'click')
    await until(() => buttonByText(app.container, 'Thêm giá điện'), 'removed electric rate can be added again')
    dispatch(app.container, buttonByText(app.container, 'Thêm giá điện'), 'click')
    await until(() => !buttonByText(app.container, 'Thêm giá điện'), 'electric rate restored')
    fill(app.container, byName(app.container, 'services.0.unitPrice'), '150.000')
    assert.equal(byName(app.container, 'settingOverrides.bank_account.accountNo').value, '1111')
    fill(app.container, byName(app.container, 'settingOverrides.bank_account.accountNo'), '2222')
    check(app.container, byName(app.container, 'settingOverrides.contract_template.enabled'), false)
    check(app.container, byName(app.container, 'includeUtilityRates'), false)
    const previous = find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === 'Thông tin tòa')[0]
    assert.ok(previous, 'completed first step can be clicked')
    dispatch(app.container, previous, 'click')
    await until(() => byName(app.container, 'code'), 'returned to first step')
    assert.equal(byName(app.container, 'code').value, 'CG02')
    assert.ok(buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'confirmed location is kept')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => byName(app.container, 'services.0.unitPrice'), 'returned to setup')
    assert.equal(byName(app.container, 'services.0.unitPrice').value, '150.000', 'service edits are kept')
    assert.equal(byName(app.container, 'settingOverrides.bank_account.accountNo').value, '2222', 'setting edits are kept')
    assert.equal(byName(app.container, 'includeUtilityRates').checked, false, 'utility selection is kept')
    assert.equal(byName(app.container, 'settingOverrides.contract_template.enabled').checked, false, 'override selection is kept')
    await enterRoomStep(app)
    await addRoom(app)
    for (const [name, value] of [['code', '101'], ['floor', '1'], ['areaM2', '25']]) fill(app.container, byName(app.container, `rows.0.${name}`), value)
    createFromRoomStep(app)
    await until(() => buttonByText(app.container, 'Thử kiểm tra kết quả'), 'uncertain building result')
    assert.ok(!buttonByText(app.container, 'Thông tin tòa'), 'editing is paused until the previous request is resolved')
    dispatch(app.container, buttonByText(app.container, 'Thử kiểm tra kết quả'), 'click')
    await until(() => app.container.textContent.includes('Đã tạo tòa CG02'), 'building created')
    const createCall = app.calls.find(call => call.method === 'POST' && call.url.endsWith('/buildings'))
    const body = JSON.parse(createCall.body)
    assert.equal(body.services[0].unitPrice, 150000)
    assert.equal(body.utilityRates, undefined)
    assert.equal(body.fromBuildingId, undefined)
    assert.equal(body.latitude, 21.034883)
    assert.equal(body.longitude, 105.787744)
    assert.equal(body.settingOverrides.length, 1)
    assert.equal(body.settingOverrides[0].key, 'bank_account')
    assert.equal(body.settingOverrides[0].value.accountNo, '2222')
    assert.equal(byName(app.container, 'rows.0.code').value, '101', 'room draft survives recovery')
    const stepButton = name => find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === name)[0]
    for (const [edit, name] of [[1, 'Tòa sửa lần một'], [2, 'Tòa sửa lần hai']]) {
      await until(() => stepButton('Thông tin tòa') && !isDisabled(stepButton('Thông tin tòa')), 'step 1 available after creation')
      dispatch(app.container, stepButton('Thông tin tòa'), 'click')
      await until(() => byName(app.container, 'name'), 'edit building')
      fill(app.container, byName(app.container, 'name'), name)
      dispatch(app.container, find(app.container, node => node.tagName === 'FORM' && node.getAttribute('class') === 'buildings-form')[0], 'submit')
      await until(() => app.calls.filter(call => call.method === 'PATCH' && call.url.endsWith('/buildings/9')).length === edit, 'building saved')
      await until(() => stepButton('Thông tin tòa'), 'returned to rooms')
      assert.equal(byName(app.container, 'rows.0.code').value, '101', 'room draft survives building edits')
    }
    const edits = app.calls.filter(call => call.method === 'PATCH' && call.url.endsWith('/buildings/9')).map(call => JSON.parse(call.body))
    assert.equal(edits[0].expectedUpdatedAt, createdBuilding.updatedAt)
    assert.equal(edits[1].expectedUpdatedAt, '2026-01-01T00:00:01.000Z')
    dispatch(app.container, stepButton('Dịch vụ và giá'), 'click')
    await until(() => app.container.textContent.includes('Những thay đổi dưới đây được lưu theo từng mục.'), 'manage setup after creation')
    await until(() => app.calls.some(call => call.method === 'GET' && call.url.includes('/buildings/9/settings')), 'settings use the created building')
    dispatch(app.container, buttonByText(app.container, 'Thêm dịch vụ'), 'click')
    const servicesSection = find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class') === 'buildings-section')[0]
    await until(() => byName(servicesSection, 'name'), 'new service form')
    fill(app.container, byName(servicesSection, 'name'), 'Dọn dẹp')
    selectOption(app.container, byName(servicesSection, 'unit'), 'ROOM')
    dispatch(app.container, find(servicesSection, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'POST' && call.url.endsWith('/services')), 'service created')
    assert.equal(JSON.parse(app.calls.find(call => call.method === 'POST' && call.url.endsWith('/services')).body).buildingId, 9)
    const electric = find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('aria-label') === 'Điện')[0]
    await until(() => buttonByText(electric, 'Sửa'), 'electric price editor')
    dispatch(app.container, buttonByText(electric, 'Sửa'), 'click')
    await until(() => byName(electric, 'effectiveFrom'), 'price form')
    fill(app.container, byName(electric, 'effectiveFrom'), '2099-01-01')
    fill(app.container, byName(electric, 'tiers.0.unitPrice'), '3500')
    dispatch(app.container, find(electric, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'POST' && call.url.endsWith('/rate-plans')), 'price saved')
    const rate = JSON.parse(app.calls.find(call => call.method === 'POST' && call.url.endsWith('/rate-plans')).body)
    assert.equal(rate.buildingId, 9)
    assert.equal(rate.tiers[0].unitPrice, 3500)
    const settingCards = () => find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class') === 'building-setup-block')
    dispatch(app.container, buttonByText(settingCards()[1], 'Sửa'), 'click')
    await until(() => byName(settingCards()[1], 'settingOverrides.contract_template.content'), 'contract setting editor')
    fill(app.container, byName(settingCards()[1], 'settingOverrides.contract_template.content'), 'Mẫu riêng')
    dispatch(app.container, find(settingCards()[1], node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'PATCH' && call.url.endsWith('/buildings/9/settings')), 'setting saved')
    const setting = JSON.parse(app.calls.find(call => call.method === 'PATCH' && call.url.endsWith('/buildings/9/settings')).body)
    assert.equal(setting.key, 'contract_template')
    assert.equal(setting.value.content, 'Mẫu riêng')
    await until(() => !isDisabled(stepButton('Danh sách phòng')), 'setup operations complete')
    dispatch(app.container, stepButton('Danh sách phòng'), 'click')
    await until(() => stepButton('Dịch vụ và giá'), 'returned to rooms')
    assert.equal(byName(app.container, 'rows.0.code').value, '101')
    const roomsForm = () => find(app.container, node => node.tagName === 'FORM' && node.getAttribute('class') === 'staff-bulk-rooms')[0]
    dispatch(app.container, roomsForm(), 'submit')
    await until(() => app.container.textContent.includes('Mã phòng đã có trong tòa'), 'room error')
    assert.ok(app.container.textContent.includes('Giá trị ban công không hợp lệ'))
    assert.ok(byName(app.container, 'rows.0.hasBalcony').getAttribute('aria-describedby'))
    const firstRoomRequest = app.calls.find(call => call.method === 'POST' && call.url.endsWith('/rooms/bulk'))
    dispatch(app.container, stepButton('Dịch vụ và giá'), 'click')
    await until(() => stepButton('Danh sách phòng'), 'setup visible again')
    dispatch(app.container, stepButton('Danh sách phòng'), 'click')
    await until(() => stepButton('Dịch vụ và giá'), 'room form visible again')
    assert.equal(byName(app.container, 'rows.0.code').value, '101', 'failed room draft is retained')
    dispatch(app.container, roomsForm(), 'submit')
    await until(() => finished === true, 'same payload can be retried after navigation')
    const roomCalls = app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/rooms/bulk'))
    assert.equal(firstRoomRequest.headers['Idempotency-Key'], roomCalls[1].headers['Idempotency-Key'])
    const buildingCalls = app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/buildings'))
    assert.equal(buildingCalls.length, 2)
    assert.ok(buildingCalls[0].headers['Idempotency-Key'])
    assert.equal(buildingCalls[0].headers['Idempotency-Key'], buildingCalls[1].headers['Idempotency-Key'])
    assert.equal(app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/rooms/bulk')).length, 2)
  } finally { await app.stop() }
})

test('BLD-11/ROOM-12/UI-09: step 3 validates its draft, preserves it on return and submits the building only once', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  let finished = false
  const app = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose: created => { finished = created } }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings', method: 'POST', handler: () => pending },
    { prefix: '/rooms/bulk', method: 'POST', handler: () => ok({ created: [], prices: [] }) },
  ] })
  try {
    assert.equal(buttonByText(app.container, 'Tạo tòa'), undefined)
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B'], ['ward', 'Phường Cầu Giấy']]) fill(app.container, byName(app.container, name), value)
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'location confirmed')
    dispatch(app.container, wizardForm(app, 'buildings-form'), 'submit')
    await enterRoomStep(app)
    const stepCopies = find(app.container, node => node.getAttribute?.('class') === 'building-wizard-step-copy').map(node => node.textContent)
    assert.deepEqual(stepCopies.map(copy => copy.includes('Đã xong')), [true, true, false])
    assert.ok(stepCopies[2].includes('Đang chọn'))
    assert.ok(app.container.textContent.includes('Quản lý hệ thống / Thêm tòa nhà mới'))
    const dateHintId = byName(app.container, 'effectiveFrom').getAttribute('aria-describedby')
    assert.ok(find(app.container, node => node.getAttribute?.('id') === dateHintId)[0]?.textContent.includes('Để trống là hôm nay'))
    dispatch(app.container, buttonByText(app.container, 'Tạo nhanh theo tầng'), 'click')
    await until(() => buttonByText(app.container, 'Thêm dòng theo tầng'), 'floor builder')
    const quick = find(app.container, node => node.getAttribute?.('class') === 'staff-bulk-quick')[0]
    const [floor, count] = find(quick, node => node.tagName === 'INPUT')
    fill(app.container, floor, '2')
    fill(app.container, count, '1')
    await until(() => !isDisabled(buttonByText(app.container, 'Thêm dòng theo tầng')), 'valid floor and count')
    dispatch(app.container, count, 'keydown', { key: 'Enter', keyCode: 13 })
    await until(() => byName(app.container, 'rows.0.floor')?.value === '2', 'floor filled from the builder')
    assert.equal(createCalls(app).length, 0, 'Enter in the floor builder adds rows without creating the building')
    assert.equal(byName(app.container, 'rows.0.code').value, '')
    createFromRoomStep(app)
    await until(() => app.container.textContent.includes('Mã phòng phải là chuỗi từ 1 đến 10 ký tự'), 'invalid room feedback')
    assert.equal(createCalls(app).length, 0)
    fill(app.container, byName(app.container, 'rows.0.code'), 'P201')
    fill(app.container, byName(app.container, 'rows.0.areaM2'), '25')
    fill(app.container, byName(app.container, 'rows.0.price'), '4.200.000')
    selectOption(app.container, byName(app.container, 'rows.0.hasBalcony'), 'true')
    selectOption(app.container, byName(app.container, 'rows.0.hasWindow'), 'false')
    assert.equal(byName(app.container, 'rows.0.price').value, '4.200.000')
    fill(app.container, byName(app.container, 'effectiveFrom'), '2099-01-01')
    dispatch(app.container, buttonByText(app.container, 'Quay lại'), 'click')
    await enterRoomStep(app)
    assert.equal(byName(app.container, 'rows.0.code').value, 'P201')
    assert.equal(byName(app.container, 'effectiveFrom').value, '2099-01-01')
    createFromRoomStep(app)
    await until(() => createCalls(app).length === 1 && isDisabled(byName(app.container, 'effectiveFrom')), 'pending building')
    createFromRoomStep(app)
    assert.equal(createCalls(app).length, 1)
    assert.equal(app.calls.filter(call => call.url.endsWith('/rooms/bulk')).length, 0)
    release(ok(createdBuilding))
    await until(() => finished, 'room batch follows the building request')
    const rooms = JSON.parse(app.calls.find(call => call.url.endsWith('/rooms/bulk')).body)
    assert.equal(rooms.buildingId, createdBuilding.id)
    assert.equal(rooms.effectiveFrom, '2099-01-01')
    assert.equal(rooms.rows[0].code, 'P201')
    assert.equal(rooms.rows[0].price, 4200000)
    assert.equal(rooms.rows[0].hasBalcony, true)
    assert.equal(rooms.rows[0].hasWindow, false)
    assert.equal(rooms.rows[0].petsAllowed, null)
    assert.equal(createCalls(app).length, 1)
  } finally { release?.(ok(createdBuilding)); await app.stop() }
})

test('BLD-11/API-05: an uncertain create survives closing, checks all pages including locked buildings, and retries the same request', async () => {
  let attempts = 0
  let scanMode = 'missing-page'
  const fillers = Array.from({ length: 101 }, (_, index) => ({ ...sourceBuilding, id: 100 + index, code: `ZZ${index}` }))
  function Harness() {
    const [open, setOpen] = React.useState(true)
    return open ? React.createElement(BuildingWizard, { onClose: () => setOpen(false) })
      : React.createElement('button', { onClick: () => setOpen(true) }, 'Mở lại wizard')
  }
  const app = await mountContractPage(Harness, { path: '/ql/toa-nha', role: 'BOSS', rules: [
    { prefix: '/buildings?', method: 'GET', handler: call => {
      const query = new URL(call.url, 'http://local').searchParams
      if (query.get('includeInactive') !== 'true') return ok([sourceBuilding], { page: 1, limit: 100, total: 1 })
      const page = Number(query.get('page'))
      const rows = page === 1 ? fillers.slice(0, 100)
        : scanMode === 'missing-page' ? [] : scanMode === 'found' ? [{ ...createdBuilding, isActive: false }] : fillers.slice(100)
      return ok(rows, { page, limit: 100, total: 101 })
    } },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings', method: 'POST', handler: () => ++attempts === 1
      ? fail(503, 'INTERNAL_ERROR', 'Không nhận được kết quả') : ok(createdBuilding) },
  ] })
  try {
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B'], ['ward', 'Phường Cầu Giấy']]) fill(app.container, byName(app.container, name), value)
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'location confirmed')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await enterRoomStep(app)
    createFromRoomStep(app)
    await until(() => buttonByText(app.container, 'Thử kiểm tra kết quả'), 'unknown result')
    dispatch(app.container, buttonByText(app.container, 'Kiểm tra danh sách tòa'), 'click')
    await until(() => app.container.textContent.includes('Không tải đủ danh sách tòa.'), 'incomplete page is rejected')
    assert.equal(buttonByText(app.container, 'Bỏ theo dõi yêu cầu và bắt đầu lại'), undefined)
    scanMode = 'not-found'
    dispatch(app.container, buttonByText(app.container, 'Kiểm tra danh sách tòa'), 'click')
    await until(() => app.container.textContent.includes('Yêu cầu cũ vẫn có thể đang xử lý'), 'warns that the first request may still commit')
    scanMode = 'found'
    dispatch(app.container, buttonByText(app.container, 'Kiểm tra danh sách tòa'), 'click')
    await until(() => app.container.textContent.includes('Đã tìm thấy tòa có mã này:'), 'locked building on second page found')
    assert.ok(app.container.textContent.includes('Đã khóa'))
    assert.ok(app.calls.some(call => call.url.includes('includeInactive=true') && call.url.includes('page=2')))
    dispatch(app.container, buttonByText(app.container, 'Đóng để kiểm tra danh sách'), 'click')
    await until(() => buttonByText(app.container, 'Mở lại wizard'), 'wizard closed')
    dispatch(app.container, buttonByText(app.container, 'Mở lại wizard'), 'click')
    await until(() => buttonByText(app.container, 'Thử kiểm tra kết quả'), 'pending create restored')
    dispatch(app.container, buttonByText(app.container, 'Thử kiểm tra kết quả'), 'click')
    await until(() => app.container.textContent.includes('Đã tạo tòa CG02'), 'original response recovered')
    const calls = app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/buildings'))
    assert.equal(calls.length, 2)
    assert.equal(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key'])
    assert.deepEqual(JSON.parse(calls[0].body), JSON.parse(calls[1].body))
  } finally { clearBuildingCreate(12); await app.stop() }
})

test('BLD-11/API-05: recovery metadata excludes private setup values and a reloaded tab does not replay without its body', () => {
  const original = globalThis.sessionStorage
  const entries = new Map()
  globalThis.sessionStorage = { setItem: (key, value) => entries.set(key, value), getItem: key => entries.get(key) ?? null, removeItem: key => entries.delete(key) }
  try {
    const attempt = rememberBuildingCreate(9901, 'key-1', { code: 'TEST', settingOverrides: [{ key: 'bank_account', value: { accountNo: 'private-1111' } }] })
    assert.equal(canReplayBuildingCreate(attempt), true)
    assert.ok(!entries.get('rooms:building-create:9901').includes('private-1111'))
    entries.set('rooms:building-create:9902', JSON.stringify({ actorId: 9902, key: 'key-2', code: 'TEST', startedAt: Date.now() }))
    const reloaded = pendingBuildingCreate(9902)
    assert.equal(reloaded.code, 'TEST')
    assert.equal(canReplayBuildingCreate(reloaded), false)
    assert.equal(canReplayBuildingCreate({ ...attempt, startedAt: Date.now() - 23 * 60 * 60 * 1000 }), false)
  } finally {
    clearBuildingCreate(9901); clearBuildingCreate(9902)
    if (original === undefined) delete globalThis.sessionStorage
    else globalThis.sessionStorage = original
  }
})

test('BLD-11/BLD-12: pending edits are locked and a conflict reload preserves the room draft even if the building was locked elsewhere', async () => {
  let releasePatch
  const pending = new Promise(resolve => { releasePatch = resolve })
  const app = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose() {} }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: call => call.url.includes('buildingId=9')
      ? ok([{ ...createdBuilding, isActive: false, updatedAt: '2026-12-12T12:00:00Z' }], { page: 1, limit: 1, total: 1 })
      : ok([sourceBuilding], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings', method: 'POST', handler: () => ok(createdBuilding) },
    { prefix: '/buildings/9', method: 'PATCH', handler: () => pending },
  ] })
  try {
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B'], ['ward', 'Phường Cầu Giấy']]) fill(app.container, byName(app.container, name), value)
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'location confirmed')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await enterRoomStep(app)
    createFromRoomStep(app)
    await until(() => app.container.textContent.includes('Đã tạo tòa CG02'), 'building created')
    await addRoom(app)
    fill(app.container, byName(app.container, 'rows.0.code'), 'P101')
    const step = name => find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === name)[0]
    dispatch(app.container, step('Thông tin tòa'), 'click')
    await until(() => byName(app.container, 'name'), 'building edit')
    fill(app.container, byName(app.container, 'name'), 'Tòa sửa')
    const form = find(app.container, node => node.tagName === 'FORM' && node.getAttribute('class') === 'buildings-form')[0]
    dispatch(app.container, form, 'submit')
    await until(() => form.getAttribute('aria-busy') === 'true', 'building save pending')
    assert.equal(isDisabled(find(form, node => node.tagName === 'FIELDSET' && node.getAttribute('class') === 'buildings-form-fields')[0]), true)
    assert.equal(isDisabled(step('Danh sách phòng')), true)
    releasePatch(fail(409, 'CONFLICT_STATE', 'Đã thay đổi', { version: 'Tòa đã thay đổi' }))
    await until(() => buttonByText(app.container, 'Tải lại thông tin tòa'), 'conflict recovery')
    dispatch(app.container, buttonByText(app.container, 'Tải lại thông tin tòa'), 'click')
    await until(() => !buttonByText(app.container, 'Tải lại thông tin tòa'), 'building reloaded')
    await until(() => step('Danh sách phòng') && !isDisabled(step('Danh sách phòng')), 'navigation ready')
    dispatch(app.container, step('Danh sách phòng'), 'click')
    await until(() => app.container.textContent.includes('Tòa đang khóa.'), 'locked building notice')
    assert.equal(byName(app.container, 'rows.0.code').value, 'P101')
    const rooms = find(app.container, node => node.tagName === 'FORM' && node.getAttribute('class') === 'staff-bulk-rooms')[0]
    assert.ok(find(rooms, node => node.getAttribute('class') === 'staff-bulk-editor')[0].hasAttribute('hidden'))
    assert.equal(buttonByText(rooms, 'Lưu phòng'), undefined, 'locked building has no room submit action')
  } finally { releasePatch?.(fail(409, 'CONFLICT_STATE', 'Đã thay đổi')); await app.stop() }
})

test('BLD-11/A-71: an image upload prevents leaving or closing the wizard until it completes', async () => {
  const uploadModule = source('features/buildings/upload.ts')
  const originalUpload = uploadModule.uploadBuildingImage
  let releaseUpload, closed = false
  uploadModule.uploadBuildingImage = () => new Promise(resolve => { releaseUpload = resolve })
  const app = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose: () => { closed = true } }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: () => ok([sourceBuilding], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings', method: 'POST', handler: () => ok(createdBuilding) },
  ] })
  try {
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B'], ['ward', 'Phường Cầu Giấy']]) fill(app.container, byName(app.container, name), value)
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'location confirmed')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await enterRoomStep(app)
    createFromRoomStep(app)
    await until(() => app.container.textContent.includes('Đã tạo tòa CG02'), 'building created')
    const step = name => find(app.container, node => node.tagName === 'BUTTON' && node.getAttribute('aria-label') === name)[0]
    dispatch(app.container, step('Thông tin tòa'), 'click')
    await until(() => find(app.container, node => node.getAttribute('aria-label') === 'Chọn ảnh tải lên').length, 'image picker')
    const input = find(app.container, node => node.getAttribute('aria-label') === 'Chọn ảnh tải lên')[0]
    input.files = [new File(['photo'], 'building.jpg', { type: 'image/jpeg' })]
    dispatch(app.container, input, 'change')
    await until(() => releaseUpload && isDisabled(step('Danh sách phòng')), 'upload blocks navigation')
    assert.equal(isDisabled(step('Dịch vụ và giá')), true)
    dispatch(app.container, find(app.container, node => node.getAttribute('aria-label') === 'Đóng biểu mẫu')[0], 'click')
    assert.equal(closed, false)
    releaseUpload({ assetId: 'asset-one', publicId: 'buildings/one', version: 1, format: 'jpg' })
    await until(() => !isDisabled(step('Danh sách phòng')), 'upload completed')
    assert.ok(find(app.container, node => node.getAttribute('aria-label') === 'Xóa ảnh 1').length)
  } finally { releaseUpload?.({ assetId: 'asset-one', publicId: 'buildings/one', version: 1, format: 'jpg' }); uploadModule.uploadBuildingImage = originalUpload; await app.stop() }
})

test('SVC-01/UI-09: service inputs cannot be changed while saving', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const app = await mountContractPage(ServiceForm, { role: 'BOSS', props: { buildingId: 9, onClose() {} }, rules: [
    { prefix: '/services', method: 'POST', handler: () => pending },
  ] })
  try {
    fill(app.container, byName(app.container, 'name'), 'Wifi')
    selectOption(app.container, byName(app.container, 'unit'), 'ROOM')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => isDisabled(byName(app.container, 'name')), 'service saving')
    assert.equal(isDisabled(byName(app.container, 'unit')), true)
    release(ok({ ...service(1, 'Wifi'), buildingId: 9 }))
  } finally { release?.(ok({ ...service(1, 'Wifi'), buildingId: 9 })); await app.stop() }
})

test('RATE-01/UI-09: price, date and tier controls cannot be changed while proposing a rate', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const app = await mountContractPage(RatePlanForm, { role: 'BOSS', props: { buildingId: 9, kind: 'ELECTRIC', services: [], onSaved() {}, onCancel() {} }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: () => ok([createdBuilding], { page: 1, limit: 1, total: 1 }) },
    { prefix: '/rate-plans', method: 'POST', handler: () => pending },
  ] })
  try {
    fill(app.container, byName(app.container, 'effectiveFrom'), '2099-01-01')
    fill(app.container, byName(app.container, 'tiers.0.unitPrice'), '3000')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => isDisabled(byName(app.container, 'tiers.0.unitPrice')), 'rate saving')
    assert.equal(isDisabled(byName(app.container, 'effectiveFrom')), true)
    assert.equal(isDisabled(byName(app.container, 'reason')), true)
    assert.equal(isDisabled(buttonByText(app.container, 'Thêm bậc')), true)
    release(ok(plan(1, 'ELECTRIC', null, '2099-01-01', 3000)))
  } finally { release?.(ok(plan(1, 'ELECTRIC', null, '2099-01-01', 3000))); await app.stop() }
})

test('BLD-12/A-71: a photo stays visible and removable after returning to the first wizard step', async () => {
  const uploadModule = source('features/buildings/upload.ts')
  const originalUpload = uploadModule.uploadBuildingImage
  uploadModule.uploadBuildingImage = async () => ({ assetId: 'asset-one', publicId: 'buildings/one', version: 1, format: 'jpg' })
  const app = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose() {} }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings', method: 'POST', handler: () => ok(createdBuilding) },
  ] })
  try {
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B']]) {
      fill(app.container, byName(app.container, name), value)
    }
    fill(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    const input = find(app.container, node => node.getAttribute('aria-label') === 'Chọn ảnh tải lên')[0]
    input.files = [new File(['photo'], 'building.jpg', { type: 'image/jpeg' })]
    dispatch(app.container, input, 'change')
    await until(() => find(app.container, node => node.getAttribute('aria-label') === 'Xóa ảnh 1').length, 'uploaded image')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => buttonByText(app.container, 'Quay lại'), 'second step')
    dispatch(app.container, buttonByText(app.container, 'Quay lại'), 'click')
    await until(() => find(app.container, node => node.getAttribute('aria-label') === 'Xóa ảnh 1').length, 'restored image')
    assert.match(app.container.textContent, /1\/1 ảnh/)
    dispatch(app.container, find(app.container, node => node.getAttribute('aria-label') === 'Xóa ảnh 1')[0], 'click')
    await until(() => app.container.textContent.includes('Chưa có ảnh mặt tiền'), 'photo removed')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await enterRoomStep(app)
    createFromRoomStep(app)
    await until(() => app.calls.some(call => call.method === 'POST' && call.url.endsWith('/buildings')), 'building submitted')
    const payload = JSON.parse(app.calls.find(call => call.method === 'POST' && call.url.endsWith('/buildings')).body)
    assert.equal(payload.photo, null)
  } finally { await app.stop(); uploadModule.uploadBuildingImage = originalUpload }
})
