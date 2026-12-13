import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, ok, fail, until, wait, buttonByText, dispatch, find, byName, fill, selectOption } from '../p3/contracts-dom.mjs'

const { BuildingDeleteControl } = source('features/buildings/BuildingDeleteControl.tsx')
const { BuildingLockControl } = source('features/buildings/BuildingLockControl.tsx')
const { BuildingDetailPage } = source('pages/staff/BuildingDetailPage.tsx')
const { HomeViewingInvitation } = source('features/public/HomeViewingInvitation.tsx')
const { PublicContactPage } = source('pages/public/PublicContactPage.tsx')
const building = { id: 5, code: 'B5', name: 'Tòa 5', address: 'Phố A', ward: 'Phường Ba Đình', district: '',
  isActive: true, managerId: null, manager: null, amenities: [], legacyAmenities: [], waterMode: 'PER_M3', dueDays: 5,
  pendingViewingCount: 0, floorCount: null, plannedRoomCount: null, internalNote: null, description: null }
const counts = { rooms: 3, viewings: 2, publicInquiries: 1, tasks: 2, privateTasks: 1, inquiryTasksToStop: 1, survivingTasksToDetach: 0,
  announcements: 1, meterReadings: 0, chatConversations: 0, roomImages: 3, roomPrices: 2, ratePlans: 3, services: 1, overrides: 0,
  meterPhotos: 0, chatPhotos: 0, exteriorPhotos: 1 }

test('BLD-13/D-71: Boss sees the irreversible consequences before the only DELETE', async () => {
  const app = await mountContractPage(BuildingDeleteControl, { path: '/ql/toa-nha/5', role: 'BOSS', props: { building }, rules: [
    { prefix: '/buildings/5/deletion-preview', handler: () => ok({ hasContractHistory: false, isActive: true, counts }) },
    { prefix: '/buildings/5', method: 'DELETE', handler: () => ok({ id: 5, code: 'B5', cleanupPending: true }) },
  ] })
  try {
    await until(() => buttonByText(app.container, 'Xóa tòa vĩnh viễn'), 'delete button')
    assert.equal(app.calls.filter(call => call.method === 'DELETE').length, 0)
    dispatch(app.container, buttonByText(app.container, 'Xóa tòa vĩnh viễn'), 'click')
    await until(() => buttonByText(app.container, 'Xác nhận xóa'), 'delete confirmation')
    assert.match(app.container.textContent, /Không thể khôi phục sau khi xóa/)
    assert.match(app.container.textContent, /3 phòng/)
    assert.match(app.container.textContent, /2 lịch xem/)
    assert.match(app.container.textContent, /Công việc giao từ yêu cầu tư vấn sẽ được dừng và giữ lịch sử/)
    assert.equal(app.calls.filter(call => call.method === 'DELETE').length, 0)
    dispatch(app.container, buttonByText(app.container, 'Xác nhận xóa'), 'click')
    await until(() => app.router.state.location.pathname === '/ql/toa-nha', 'returned to building list')
    assert.equal(app.calls.filter(call => call.method === 'DELETE').length, 1)
    assert.equal(app.router.state.location.state.deletedBuildingCode, 'B5')
  } finally { await app.stop() }
})

test('BLD-13: contract history shows archive guidance and provides no delete button', async () => {
  const app = await mountContractPage(BuildingDeleteControl, { role: 'BOSS', props: { building }, rules: [
    { prefix: '/buildings/5/deletion-preview', handler: () => ok({ hasContractHistory: true, isActive: true, counts }) },
  ] })
  try {
    await until(() => app.container.textContent.includes('chỉ có thể lưu trữ và khôi phục'), 'archive guidance')
    assert.equal(buttonByText(app.container, 'Xóa tòa vĩnh viễn'), undefined)
  } finally { await app.stop() }
})

test('BLD-13: failed deletion remains visible and never navigates away', async () => {
  const app = await mountContractPage(BuildingDeleteControl, { path: '/ql/toa-nha/5', role: 'BOSS', props: { building }, rules: [
    { prefix: '/buildings/5/deletion-preview', handler: () => ok({ hasContractHistory: false, isActive: true, counts }) },
    { prefix: '/buildings/5', method: 'DELETE', handler: () => fail(409, 'CONFLICT_STATE', 'Không thể xóa tòa') },
  ] })
  try {
    await until(() => buttonByText(app.container, 'Xóa tòa vĩnh viễn'), 'delete button')
    dispatch(app.container, buttonByText(app.container, 'Xóa tòa vĩnh viễn'), 'click')
    await until(() => buttonByText(app.container, 'Xác nhận xóa'), 'delete confirmation')
    dispatch(app.container, buttonByText(app.container, 'Xác nhận xóa'), 'click')
    await until(() => app.container.textContent.includes('Không thể xóa tòa'), 'conflict message')
    assert.equal(app.router.state.location.pathname, '/ql/toa-nha/5')
  } finally { await app.stop() }
})

test('UI-13/BLD-13: Boss can reach the archive and delete confirmations from the redesigned building detail', async () => {
  const app = await mountContractPage(BuildingDetailPage, { path: '/ql/toa-nha/5', routePath: '/ql/toa-nha/:id', role: 'BOSS', rules: [
    { prefix: '/buildings?', handler: () => ok([building], { page: 1, limit: 1, total: 1 }) },
    { prefix: '/buildings/5/deletion-preview', handler: () => ok({ hasContractHistory: false, isActive: true, counts }) },
    { prefix: '/buildings/5/settings', handler: () => ok({
      bank_account: { source: 'GLOBAL', value: null }, contract_template: { source: 'GLOBAL', value: null },
      default_contact: { source: 'GLOBAL', value: null },
    }) },
    { prefix: '/services?', handler: () => ok([], { page: 1, limit: 20, total: 0 }) },
  ] })
  try {
    await until(() => buttonByText(app.container, 'Xóa tòa vĩnh viễn'), 'Boss actions')
    const header = find(app.container, node => node.getAttribute?.('class') === 'building-detail-header')[0]
    assert.ok(buttonByText(header, 'Sửa thông tin tòa'))
    assert.ok(buttonByText(header, 'Lưu trữ tòa'))
    assert.ok(buttonByText(header, 'Xóa tòa vĩnh viễn'))
    assert.ok(app.container.textContent.includes('Thông tin tòa nhà'))
    assert.ok(app.container.textContent.includes('Cài đặt riêng cho tòa'))
    dispatch(app.container, buttonByText(header, 'Lưu trữ tòa'), 'click')
    await until(() => app.container.textContent.includes('Lưu trữ tòa này?'), 'archive confirmation')
    dispatch(app.container, buttonByText(app.container, 'Hủy'), 'click')
    dispatch(app.container, buttonByText(header, 'Xóa tòa vĩnh viễn'), 'click')
    await until(() => app.container.textContent.includes('Không thể khôi phục sau khi xóa'), 'deletion confirmation')
    assert.equal(app.calls.filter(call => call.method === 'DELETE').length, 0)
  } finally { await app.stop() }
})

test('BLD-13/SCOPE-02: managers do not see or request destructive building controls', async () => {
  const app = await mountContractPage(BuildingDetailPage, { path: '/ql/toa-nha/5', routePath: '/ql/toa-nha/:id', role: 'MANAGER', rules: [
    { prefix: '/buildings?', handler: () => ok([building], { page: 1, limit: 1, total: 1 }) },
    { prefix: '/services?', handler: () => ok([], { page: 1, limit: 20, total: 0 }) },
  ] })
  try {
    await until(() => app.container.textContent.includes('Tòa 5'), 'building detail')
    await wait(20)
    assert.equal(find(app.container, node => node.tagName === 'BUTTON' && /Xóa tòa|Lưu trữ tòa/.test(node.textContent)).length, 0)
    assert.equal(app.calls.some(call => call.url.includes('deletion-preview')), false)
  } finally { await app.stop() }
})

test('BLD-06/D-71: an open archive confirmation keeps its original version and reports a concurrent change', async () => {
  let changeBuilding
  const initial = { ...building, updatedAt: '2026-12-01T00:00:00.000Z' }
  function Harness() {
    const [current, setCurrent] = React.useState(initial)
    changeBuilding = setCurrent
    return React.createElement(BuildingLockControl, { building: current })
  }
  const app = await mountContractPage(Harness, { role: 'BOSS', rules: [
    { prefix: '/buildings/5', method: 'PATCH', handler: () => fail(409, 'CONFLICT_STATE', 'Thông tin tòa đã thay đổi') },
  ] })
  try {
    dispatch(app.container, buttonByText(app.container, 'Lưu trữ tòa'), 'click')
    await until(() => app.container.textContent.includes('Lưu trữ tòa này?'), 'archive confirmation')
    changeBuilding({ ...initial, isActive: false, updatedAt: '2026-12-02T00:00:00.000Z' })
    await wait(20)
    const buttons = find(app.container, node => node.tagName === 'BUTTON' && node.textContent.trim() === 'Lưu trữ tòa')
    dispatch(app.container, buttons.at(-1), 'click')
    await until(() => app.container.textContent.includes('Thông tin tòa đã thay đổi'), 'stale version error')
    const body = JSON.parse(app.calls.find(call => call.method === 'PATCH').body)
    assert.deepEqual(body, { isActive: false, expectedUpdatedAt: initial.updatedAt })
  } finally { await app.stop() }
})

for (const [Page, path, field, label] of [
  [HomeViewingInvitation, '/', 'building', 'quick viewing'],
  [PublicContactPage, '/lien-he', 'buildingCode', 'contact'],
]) {
  test(`INQ-03/D-71: ${label} requires a fresh choice if the selected building disappears`, async () => {
    const original = { id: 1, code: 'DD01', name: 'Tòa gốc', address: 'A', ward: 'P', district: '', latitude: null, longitude: null }
    const replacement = { ...original, id: 99, name: 'Tòa thay thế' }
    const app = await mountContractPage(Page, { path, role: 'GUEST', rules: [
      { prefix: '/public/buildings', handler: () => ok([original]) },
      { prefix: '/public/contact', handler: () => ok(null) },
      { prefix: '/public/inquiries', method: 'POST', handler: () => ok({ received: true }) },
    ] })
    try {
      await until(() => byName(app.container, field)?.options?.some(option => option.value === '1'), 'original building')
      fill(app.container, byName(app.container, 'fullName'), 'Nguyễn An')
      fill(app.container, byName(app.container, 'phone'), '0912345678')
      selectOption(app.container, byName(app.container, field), '1')
      app.client.setQueryData(['public', 'buildings'], [replacement])
      await until(() => app.container.textContent.includes('Tòa đã chọn không còn trong danh sách'), 'choose again warning')
      dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
      await wait(50)
      assert.equal(app.calls.filter(call => call.method === 'POST').length, 0)
      selectOption(app.container, byName(app.container, field), '99')
      dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
      await until(() => app.calls.some(call => call.method === 'POST'), 'new inquiry')
      const body = JSON.parse(app.calls.find(call => call.method === 'POST').body)
      assert.equal(body.buildingId, 99)
      assert.equal(body.buildingCode, 'DD01')
    } finally { await app.stop() }
  })
}
