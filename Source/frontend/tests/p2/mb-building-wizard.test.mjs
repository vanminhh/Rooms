import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, fail, until, wait, byName, buttonByText, dispatch, fill, find, selectOption, check, isDisabled } from '../p3/contracts-dom.mjs'

const { BuildingWizard } = source('features/buildings/BuildingWizard.tsx')
// The map renderer is an external UI edge in this wizard integration test.
source('features/buildings/BuildingLocationPicker.tsx').BuildingLocationPicker = ({ value, onChange }) =>
  React.createElement('button', { type: 'button', onClick: () => onChange({ latitude: 21.034883, longitude: 105.787744 }) }, value ? 'Đã chọn vị trí kiểm thử' : 'Chọn vị trí kiểm thử')
const { BuildingSetupStep } = source('features/buildings/BuildingSetupStep.tsx')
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

test('BLD-01/D-66: the official Hanoi list contains all current wards and communes', () => {
  assert.equal(HANOI_WARDS.length, 126)
  assert.equal(HANOI_WARDS.filter(item => item.name.startsWith('Phường ')).length, 51)
  assert.equal(HANOI_WARDS.filter(item => item.name.startsWith('Xã ')).length, 75)
  assert.equal(new Set(HANOI_WARDS.map(item => item.code)).size, 126)
  assert.ok(HANOI_WARDS.some(item => item.name === 'Phường Thanh Xuân'))
  assert.ok(HANOI_WARDS.some(item => item.name === 'Xã Đông Anh'))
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
    assert.equal(byName(app.container, 'ward').options.length, 127)
    for (const [name, value] of [['code', 'HN01'], ['name', 'Tòa mới'], ['address', '326 Nguyễn Huy Tưởng']]) {
      fill(app.container, byName(app.container, name), value)
    }
    selectOption(app.container, byName(app.container, 'ward'), 'Phường Thanh Xuân')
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
    selectOption(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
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
    assert.ok(byName(app.container, 'ward').options.some(item => item.value === 'Dịch Vọng'))
    fill(app.container, byName(app.container, 'description'), 'Mới')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'PATCH'), 'old address saved')
    const first = JSON.parse(app.calls.find(call => call.method === 'PATCH').body)
    for (const field of ['address', 'ward', 'district', 'latitude', 'longitude']) {
      assert.equal(Object.hasOwn(first, field), false, `unrelated edit must not overwrite a concurrent ${field} change`)
    }
    assert.equal(first.expectedUpdatedAt, old.updatedAt, 'other stale fields cannot overwrite newer changes')
    selectOption(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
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
    assert.ok(byName(app.container, 'ward').options.some(item => item.value === 'Dịch Vọng'), 'the form keeps its original address')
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
    selectOption(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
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
  const app = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose: value => { finished = value } }, rules: [
    { prefix: '/buildings?', method: 'GET', handler: () => ok([sourceBuilding], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/services?', method: 'GET', handler: () => ok([service(1, 'Wifi')], { page: 1, limit: 100, total: 1 }) },
    { prefix: '/buildings/2/settings', method: 'GET', handler: () => ok({
      bank_account: { source: 'BUILDING', value: { bankBin: '970436', bankName: 'VCB', accountNo: '1111', accountName: 'ROOMS' } },
      contract_template: { source: 'BUILDING', value: { content: 'Mẫu {{contract.code}}', isDraft: true } },
      default_contact: { source: 'GLOBAL', value: { phone: '0900000001' } },
    }) },
    { prefix: '/rate-plans?', method: 'GET', handler: () => ok([
      plan(1, 'SERVICE', 1, '2020-01-01', 90000), plan(2, 'SERVICE', 1, '2024-01-01', 100000),
      plan(3, 'ELECTRIC', null, '2024-01-01', 3000), plan(4, 'WATER', null, '2024-01-01', 15000),
    ], { page: 1, limit: 100, total: 4 }) },
    { prefix: '/buildings', method: 'POST', handler: () => ++buildingAttempts === 1
      ? fail(503, 'INTERNAL_ERROR', 'Tạm lỗi, thử lại') : ok(createdBuilding) },
    { prefix: '/rooms/bulk', method: 'POST', handler: () => ++roomAttempts === 1
      ? fail(400, 'VALIDATION_FAILED', 'Kiểm tra lại', { 'rows[0].code': 'Mã phòng đã có trong tòa' })
      : ok({ created: [], prices: [] }) },
  ] })
  try {
    await until(() => byName(app.container, 'wizardSource')?.options?.some(option => option.value === '2'), 'source options')
    selectOption(app.container, byName(app.container, 'wizardSource'), '2')
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B']]) {
      fill(app.container, byName(app.container, name), value)
    }
    selectOption(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
    await wait(30)
    dispatch(app.container, buttonByText(app.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(app.container, 'Đã chọn vị trí kiểm thử'), 'location selected')
    assert.equal(byName(app.container, 'description').value, '', 'description is not copied')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => byName(app.container, 'services.0.unitPrice'), 'service setup')
    assert.equal(byName(app.container, 'services.0.unitPrice').value, '100000')
    fill(app.container, byName(app.container, 'services.0.unitPrice'), '150000')
    assert.equal(byName(app.container, 'settingOverrides.bank_account.accountNo').value, '1111')
    fill(app.container, byName(app.container, 'settingOverrides.bank_account.accountNo'), '2222')
    check(app.container, byName(app.container, 'settingOverrides.contract_template.enabled'), false)
    check(app.container, byName(app.container, 'includeUtilityRates'), false)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.container.textContent.includes('Tạm lỗi, thử lại'), 'building request failed')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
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
    for (const [name, value] of [['code', '101'], ['floor', '1'], ['areaM2', '25']]) fill(app.container, byName(app.container, `rows.0.${name}`), value)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.container.textContent.includes('Mã phòng đã có trong tòa'), 'room error')
    fill(app.container, byName(app.container, 'rows.0.code'), '102')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => finished === true, 'finished')
    const buildingCalls = app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/buildings'))
    assert.equal(buildingCalls.length, 2)
    assert.ok(buildingCalls[0].headers['Idempotency-Key'])
    assert.equal(buildingCalls[0].headers['Idempotency-Key'], buildingCalls[1].headers['Idempotency-Key'])
    assert.equal(app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/rooms/bulk')).length, 2)
  } finally { await app.stop() }
})

test('BLD-11/UI-09: utility prices and inclusion cannot change while building creation is pending', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const app = await mountContractPage(BuildingSetupStep, { path: '/ql/toa-nha', role: 'BOSS', props: {
    initial: { services: [], includeUtilityRates: true, utilityRates: [{ kind: 'ELECTRIC', tiers: [{ upTo: '', unitPrice: '3000' }] }] },
    onBack() {}, onCreate: () => pending,
  } })
  try {
    await until(() => byName(app.container, 'utilityRates.0.tiers.0.unitPrice'), 'rate field')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => isDisabled(byName(app.container, 'utilityRates.0.tiers.0.unitPrice')), 'pending rate')
    assert.equal(isDisabled(byName(app.container, 'includeUtilityRates')), true)
    assert.equal(isDisabled(buttonByText(app.container, 'Thêm bậc')), true)
    release()
  } finally { release?.(); await app.stop() }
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
    selectOption(app.container, byName(app.container, 'ward'), 'Phường Cầu Giấy')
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
    await until(() => app.container.textContent.includes('Chưa có ảnh.'), 'photo removed')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => buttonByText(app.container, 'Tạo tòa'), 'second step again')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.calls.some(call => call.method === 'POST' && call.url.endsWith('/buildings')), 'building submitted')
    const payload = JSON.parse(app.calls.find(call => call.method === 'POST' && call.url.endsWith('/buildings')).body)
    assert.equal(payload.photo, null)
  } finally { await app.stop(); uploadModule.uploadBuildingImage = originalUpload }
})
