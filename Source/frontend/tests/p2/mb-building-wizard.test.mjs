import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, fail, until, byName, buttonByText, dispatch, fill, find, selectOption, check, isDisabled } from '../p3/contracts-dom.mjs'

const { BuildingWizard } = source('features/buildings/BuildingWizard.tsx')
// The map renderer is an external UI edge in this wizard integration test.
source('features/buildings/BuildingLocationPicker.tsx').BuildingLocationPicker = ({ value, onChange }) =>
  React.createElement('button', { type: 'button', onClick: () => onChange({ latitude: 21.034883, longitude: 105.787744 }) }, value ? 'Đã chọn vị trí kiểm thử' : 'Chọn vị trí kiểm thử')
const { BuildingSetupStep } = source('features/buildings/BuildingSetupStep.tsx')
const { setupFromSource } = source('features/buildings/building-setup.ts')
const sourceBuilding = { id: 2, code: 'CG01', name: 'Tòa nguồn', address: 'A', district: 'Cầu Giấy', ward: 'Dịch Vọng',
  waterMode: 'PER_M3', dueDays: 5, managerId: null, manager: null, amenities: ['PARKING'], legacyAmenities: [],
  description: 'Không sao chép', isActive: true, floorCount: 5, plannedRoomCount: 20, internalNote: null, roomCount: 3,
  pendingViewingCount: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const createdBuilding = { ...sourceBuilding, id: 9, code: 'CG02', name: 'Tòa mới', amenities: [] }
const plan = (id, kind, serviceId, effectiveFrom, unitPrice) => ({ id, kind, serviceId, status: 'APPROVED', effectiveFrom,
  tiers: [{ tierNo: 1, upTo: null, unitPrice }] })
const service = (id, name, isActive = true) => ({ id, name, unit: 'ROOM', isActive, buildingId: 2, hasCurrentRate: true })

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
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B'], ['district', 'Cầu Giấy'], ['ward', 'Dịch Vọng']]) {
      fill(app.container, byName(app.container, name), value)
    }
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
    for (const [name, value] of [['code', 'CG02'], ['name', 'Tòa mới'], ['address', 'Phố B'], ['district', 'Cầu Giấy'], ['ward', 'Dịch Vọng']]) {
      fill(app.container, byName(app.container, name), value)
    }
    selectOption(app.container, byName(app.container, 'waterMode'), 'PER_M3')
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
