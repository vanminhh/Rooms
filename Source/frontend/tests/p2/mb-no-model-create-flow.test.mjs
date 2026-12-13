import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, until, wait, byName, buttonByText, dispatch, fill, find, selectOption } from '../p3/contracts-dom.mjs'

// The map renderer is external to this test; the wizard and public explorer are real components.
source('features/buildings/BuildingLocationPicker.tsx').BuildingLocationPicker = ({ value, onChange }) =>
  React.createElement('button', { type: 'button', onClick: () => onChange({ latitude: 21.03, longitude: 105.8 }) }, value ? 'Đã chọn vị trí kiểm thử' : 'Chọn vị trí kiểm thử')
source('features/public/HomeModelCanvas.tsx').HomeModelCanvas = () => React.createElement('div', { 'data-test-model': 'canvas' })
const { BuildingWizard } = source('features/buildings/BuildingWizard.tsx')
const { HomeModelExplorer } = source('features/public/HomeModelExplorer.tsx')
const isBuildingDirectory = url => ['/api/v1/public/buildings', '/api/v1/public/buildings/live-directory'].includes(new URL(url, 'http://local').pathname)

test('BLD-11/ROOM-12/PUB-08: completing step 3 makes the created building and eligible room available to the public explorer', async () => {
  let building
  let createdRooms = []
  let setup
  let finished = false
  const now = '2026-12-12T10:00:00.000Z'
  const rules = [
    { prefix: '/managers?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings?', method: 'GET', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
    { prefix: '/buildings', method: 'POST', handler: call => {
      const input = JSON.parse(call.body)
      setup = input.utilityRates
      building = { ...input, id: 42, district: '', managerId: null, manager: null, legacyAmenities: [],
        photoUrl: '/images/new-building.jpg', roomCount: 0, pendingViewingCount: 0, createdAt: now, updatedAt: now, isActive: true }
      return ok(building)
    } },
    { prefix: '/rooms/bulk', method: 'POST', handler: call => {
      const input = JSON.parse(call.body)
      assert.equal(input.buildingId, 42)
      createdRooms = input.rows.map((row, index) => ({ ...row, id: 100 + index, buildingId: 42, buildingCode: building.code,
        buildingName: building.name, district: '', ward: building.ward, imageUrl: null, buildingAmenities: [], roomTypes: [], roomType: null,
        hasBalcony: null, hasWindow: null, petsAllowed: null, maxOccupants: row.maxOccupants ?? 2 }))
      return ok({ created: createdRooms, prices: [] })
    } },
    { prefix: '/public/buildings', method: 'GET', handler: call => isBuildingDirectory(call.url)
      ? ok([{ id: building.id, code: building.code, name: building.name, address: building.address, ward: building.ward,
        district: '', latitude: building.latitude, longitude: building.longitude, photoUrl: building.photoUrl }])
      : ok({ ...building, rooms: createdRooms, unavailableRooms: [], rates: {}, upcomingRates: [], contact: null }) },
  ]
  const staff = await mountContractPage(BuildingWizard, { path: '/ql/toa-nha', role: 'BOSS', props: { onClose: () => { finished = true } }, rules })
  try {
    for (const [name, value] of [['code', 'NEW01'], ['name', 'Tòa thử'], ['address', '1 Phố Mới'], ['ward', 'Phường Cầu Giấy']]) fill(staff.container, byName(staff.container, name), value)
    fill(staff.container, byName(staff.container, 'floorCount'), '4')
    selectOption(staff.container, byName(staff.container, 'waterMode'), 'PER_M3')
    await wait(30)
    dispatch(staff.container, buttonByText(staff.container, 'Chọn vị trí kiểm thử'), 'click')
    await until(() => buttonByText(staff.container, 'Đã chọn vị trí kiểm thử'), 'confirmed position')
    dispatch(staff.container, find(staff.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => buttonByText(staff.container, 'Thêm giá điện'), 'building setup')
    dispatch(staff.container, buttonByText(staff.container, 'Thêm giá điện'), 'click')
    dispatch(staff.container, buttonByText(staff.container, 'Thêm giá nước'), 'click')
    await until(() => byName(staff.container, 'utilityRates.1.tiers.0.unitPrice'), 'two utility rates')
    fill(staff.container, byName(staff.container, 'utilityRates.0.tiers.0.unitPrice'), '3500')
    fill(staff.container, byName(staff.container, 'utilityRates.1.tiers.0.unitPrice'), '20000')
    dispatch(staff.container, find(staff.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => buttonByText(staff.container, 'Thêm 1 phòng'), 'room step')
    assert.equal(setup, undefined, 'step 2 does not create the building')
    dispatch(staff.container, buttonByText(staff.container, 'Thêm 1 phòng'), 'click')
    await until(() => byName(staff.container, 'rows.0.code'), 'room row')
    for (const [name, value] of [['code', '201'], ['floor', '2'], ['areaM2', '25'], ['price', '3000000']]) fill(staff.container, byName(staff.container, `rows.0.${name}`), value)
    const form = find(staff.container, node => node.tagName === 'FORM' && node.getAttribute('class') === 'staff-bulk-rooms')[0]
    dispatch(staff.container, form, 'submit')
    await until(() => finished, 'room creation completed')
    assert.deepEqual(setup.map(item => item.kind), ['ELECTRIC', 'WATER'])
    assert.equal(createdRooms[0].code, '201')
  } finally { await staff.stop() }

  const visitor = await mountContractPage(HomeModelExplorer, { path: '/timphong', role: 'GUEST', rules })
  try {
    const selector = () => find(visitor.container, node => node.tagName === 'SELECT')[0]
    await until(() => selector()?.options?.some(option => option.value === 'NEW01'), 'public building option')
    selectOption(visitor.container, selector(), 'NEW01')
    await until(() => visitor.container.textContent.includes('Tòa này hiện chưa có mô hình 3D'), 'no-model layout')
    await until(() => buttonByText(visitor.container, 'Phòng 201'), 'new room visible')
    assert.ok(visitor.container.textContent.includes('3.000.000'))
    assert.ok(visitor.container.textContent.includes('4 tầng'))
    assert.ok(find(visitor.container, node => node.tagName === 'IMG' && node.getAttribute('src') === '/images/new-building.jpg').length)
    assert.ok(visitor.calls.some(call => call.url.includes('/public/buildings/42?includeInventory=true')))
  } finally { await visitor.stop() }
})
