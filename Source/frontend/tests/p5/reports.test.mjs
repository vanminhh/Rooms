import assert from 'node:assert/strict'
import test from 'node:test'
import { source, mountContractPage, ok, until, find, buttonByText, dispatch, fill, queryOf, isDisabled, fakeDocument } from '../p3/contracts-dom.mjs'

const { ReportsPage } = source('pages/staff/ReportsPage.tsx')
// The test loader compiles TS on demand. Load the chart chunk before measuring DOM updates.
source('features/reports/ReportChart.tsx')
const money = { months: [], outstanding: 135700, overdue: 1200, depositsHeld: 890000 }
const occupancy = { occupied: 7, rooms: 10, percent: 70 }
const invoice = { id: 8, code: 'TT008', type: 'MONTHLY', total: 1200, dueDate: '2026-10-09',
  contract: { building: { name: 'Tòa A' }, room: { code: 'A01' } } }

function mockChartDimensions(t, width) {
  const proto = Object.getPrototypeOf(fakeDocument.createElement('div'))
  proto.getBoundingClientRect = () => ({ width, height: 240, x: 0, y: 0, top: 0, left: 0, right: width, bottom: 240 })
  proto.getElementsByClassName = function (name) { return find(this, n => (n.getAttribute('class') ?? '').split(' ').includes(name)) }
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  t.after(() => { delete proto.getBoundingClientRect; delete proto.getElementsByClassName; delete globalThis.ResizeObserver })
}

test('tenant consumption draws two periods with different units and a missing water reading', async t => {
  mockChartDimensions(t, 360)
  const { TenantOperationsOverview } = source('features/requests/TenantOperationsOverview.tsx')
  const usage = [{ periodNo: 1, periodStart: '2026-09-01', electricKwh: 17, waterM3: null },
    { periodNo: 2, periodStart: '2026-10-01', electricKwh: 10, waterM3: 3 }]
  const app = await mountContractPage(TenantOperationsOverview, { role: 'TENANT', language: 'en', props: { scope: 'tenant', contractId: 31 }, rules: [
    { prefix: '/me/consumption?contractId=31&periods=6', handler: () => ok(usage) },
    { prefix: '/me/notifications?', handler: () => ok([], { page: 1, limit: 10, total: 0, unreadCount: 0 }) },
    { prefix: '/me/requests?', handler: () => ok([], { page: 1, limit: 100, total: 0 }) },
  ] })
  try {
    await until(() => find(app.container, n => n.tagName === 'SVG').length >= 2, 'two consumption charts', 15000)
    assert.ok(app.container.textContent.includes('Electricity used (kWh)'))
    assert.ok(app.container.textContent.includes('Water used (m³)'))
    assert.ok(find(app.container, n => n.getAttribute('href') === '/thue/yeu-cau' && n.getAttribute('aria-label') === 'Open requests: 0').length)
  } finally { await app.stop() }
})

test('UI-13/RPT-01/02/04/06: staff overview shows occupancy and balances for the selected building', async () => {
  const { DashboardCharts } = source('features/reports/DashboardCharts.tsx')
  const app = await mountContractPage(DashboardCharts, { props: { scope: 'manager', buildingId: 2 }, rules: [
    { prefix: '/reports/occupancy?', handler: () => ok(occupancy) },
    { prefix: '/reports/revenue?', handler: c => ok({ ...money, months: [{ month: queryOf(c.url).get('to'), revenue: 45000, costs: 5000, profit: 40000 }] }) },
  ] })
  try {
    await until(() => app.container.textContent.includes('70%') && app.container.textContent.includes('135.700 đ'), 'occupancy and balances')
    assert.match(app.container.textContent, /7\/10 phòng đang thuê/)
    assert.match(app.container.textContent, /Đã thu trong tháng45\.000 đCòn phải thu hiện tại135\.700 đCông nợ quá hạn1\.200 đ/)
    assert.deepEqual(app.calls.map(c => new URL(c.url, 'http://rooms.test').pathname).sort(),
      ['/api/v1/reports/occupancy', '/api/v1/reports/revenue'])
    assert.ok(app.calls.every(c => queryOf(c.url).get('buildingId') === '2'))
  } finally { await app.stop() }
})

for (const role of ['MANAGER', 'BOSS']) test('building reports and overdue actions for ' + role, async t => {
  mockChartDimensions(t, role === 'MANAGER' ? 320 : 960)
  const writes = []
  const app = await mountContractPage(ReportsPage, { path: '/ql/bao-cao', role, rules: [
    { prefix: '/reports/revenue?', handler: call => {
      const month = queryOf(call.url).get('to')
      const totals = { ...money, months: [{ month, revenue: 45000, costs: 68000, profit: -23000 }] }
      return ok({ ...totals, comparison: [{ ...totals, name: 'Tòa A', buildingId: 2 }] })
    } },
    { prefix: '/reports/occupancy?', handler: () => ok({ ...occupancy, comparison: [{ ...occupancy, buildingId: 2, name: 'Tòa A' }] }) },
    { prefix: '/invoices?', handler: () => ok(writes.length ? [] : [invoice], { page: 1, limit: 20, total: writes.length ? 0 : 1 }) },
    { prefix: '/invoices/8/cancel', method: 'POST', handler: c => { writes.push(JSON.parse(c.body)); return ok({ id: 8 }) } },
  ] })
  const root = app.container
  try {
    await until(() => root.textContent.includes('135.700') && root.textContent.includes('7/10'), 'API balances and occupancy', 15000)
    assert.ok(root.textContent.includes('-23.000'))
    assert.ok(find(root, n => n.tagName === 'LI' && n.getAttribute('data-selected') === 'true' && n.textContent.includes('45.000 đ')).length, 'selected revenue bar')
    if (role === 'BOSS') {
      assert.ok(find(root, n => n.tagName === 'PROGRESS' && Number(n.getAttribute('value')) === 70).length, 'building occupancy from the API')
    } else {
      await until(() => find(root, n => n.tagName === 'FIGURE' && n.textContent.includes('Chưa cho thuê')).length, 'manager occupancy chart')
    }
    const side = () => find(root, n => n.tagName === 'DIALOG' && n.getAttribute('data-placement') === 'side')[0]
    async function inspect(opener, expected) {
      dispatch(root, opener, 'click')
      await until(() => side()?.textContent.includes(expected), 'report detail drawer')
      dispatch(root, find(side(), n => n.getAttribute('aria-label') === 'Đóng chi tiết')[0], 'click')
      await until(() => !side(), 'return to reports')
    }
    await inspect(buttonByText(root, 'Chi tiết 12 tháng và số dư hiện tại'), 'Công nợ và tiền cọc hiện tại')
    if (role === 'BOSS') {
      await inspect(find(root, n => n.getAttribute('aria-label')?.startsWith('Xem chi tiết '))[0], 'Tòa A')
    }
    assert.equal(root.textContent.includes('So sánh theo tòa'), role === 'BOSS')
    assert.ok(app.calls.every(c => queryOf(c.url).get('buildingId') === '2'))
    if (role === 'MANAGER') {
      assert.equal(app.calls.some(c => c.url.includes('/invoices?')), false)
      return
    }
    await until(() => buttonByText(root, 'Cất'), 'overdue item')
    dispatch(root, buttonByText(root, 'Cất'), 'click')
    await until(() => buttonByText(root, 'Hủy'), 'archive confirmation')
    dispatch(root, buttonByText(root, 'Hủy'), 'click')
    assert.equal(app.calls.some(c => c.method === 'POST'), false)
    dispatch(root, buttonByText(root, 'Xóa'), 'click')
    await until(() => buttonByText(root, 'Tiếp tục'), 'reason form')
    assert.ok(isDisabled(buttonByText(root, 'Tiếp tục')))
    fill(root, find(root, n => n.tagName === 'INPUT' && n.type !== 'month').at(-1), '  Sai kỳ  ')
    dispatch(root, find(root, n => n.tagName === 'FORM')[0], 'submit')
    const dialog = () => find(root, n => n.attributes.role === 'dialog')[0]
    await until(dialog, 'confirm cancellation')
    dispatch(root, buttonByText(dialog(), 'Xóa'), 'click')
    await until(() => root.textContent.includes('Không có hóa đơn quá hạn'), 'refreshed list')
    assert.deepEqual(writes, [{ reason: 'Sai kỳ' }])
  } finally { await app.stop() }
})

test('RPT-01/04/06: the CSV joins buildings by ID and exports scoped figures, zero, and negative profit', () => {
  const { buildingReports, reportCsv } = source('features/reports/report-summary.ts')
  const month = '2026-11'
  const totals = { ...money, months: [{ month, revenue: 0, costs: 12000, profit: -12000 }] }
  const income = { ...totals, comparison: [
    { ...totals, buildingId: 7, name: 'Tòa "A", Đông' }, { ...totals, buildingId: 8, name: '=B' },
  ] }
  const rooms = { ...occupancy, comparison: [{ ...occupancy, buildingId: 8 }] }
  const rows = buildingReports(income, rooms, month, [])
  assert.equal(rows[0].occupancy, undefined)
  assert.equal(rows[1].occupancy.occupied, 7)
  const csv = reportCsv(s => s, month, 'Tất cả tòa', income, rooms, rows)
  assert.ok(csv.startsWith('\uFEFF'))
  assert.ok(csv.includes('"2026-11",0,12000,-12000'))
  assert.ok(csv.includes('"Tòa ""A"", Đông","","",0,-12000'))
  assert.ok(csv.includes('"\'=B",10,7,0,-12000'))
  assert.doesNotMatch(reportCsv(s => s, month, 'Các tòa phụ trách', totals, occupancy, []), /Tòa ""A""|Chi tiết doanh thu và công nợ theo tòa/)
})
