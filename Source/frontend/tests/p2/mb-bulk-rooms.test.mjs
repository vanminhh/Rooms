import assert from 'node:assert/strict'
import test from 'node:test'
import { source, mountContractPage, ok, fail, until, byName, buttonByText, dispatch, fill, find, isDisabled } from '../p3/contracts-dom.mjs'

const { BulkRoomsForm } = source('features/rooms/BulkRoomsDialog.tsx')
const { RoomsPage } = source('pages/staff/RoomsPage.tsx')
const { applyFirstRoom, emptyBulkRoom } = source('features/rooms/schemas.ts')

test('ROOM-12: applying the first room preserves every manually entered code and independent arrays', () => {
  const rows = [
    { ...emptyBulkRoom(), code: '101', floor: '1', areaM2: '25', roomTypes: ['STUDIO'], price: '2500000' },
    { ...emptyBulkRoom(), code: '102', areaM2: '30' }, { ...emptyBulkRoom(), code: '103' },
  ]
  const copied = applyFirstRoom(rows)
  assert.deepEqual(copied.map(row => row.code), ['101', '102', '103'])
  assert.deepEqual(copied.map(row => row.areaM2), ['25', '25', '25'])
  copied[1].roomTypes.push('LOFT')
  assert.deepEqual(copied[0].roomTypes, ['STUDIO'])
  assert.deepEqual(copied[2].roomTypes, ['STUDIO'])
})

test('ROOM-12: blank rows, first-room fill and submission preserve codes and optional prices', async () => {
  let saved = false
  const app = await mountContractPage(BulkRoomsForm, { path: '/ql/phong', role: 'BOSS',
    props: { buildingId: 2, onSaved: () => { saved = true }, onCancel() {} },
    rules: [{ prefix: '/rooms/bulk', method: 'POST', handler: () => ok({ created: [], prices: [] }) }] })
  try {
    await until(() => byName(app.container, 'rows.0.code'), 'first row')
    fill(app.container, byName(app.container, 'rows.0.code'), '101')
    fill(app.container, byName(app.container, 'rows.0.floor'), '1')
    fill(app.container, byName(app.container, 'rows.0.areaM2'), '25')
    fill(app.container, byName(app.container, 'rows.0.price'), '2500000')
    dispatch(app.container, buttonByText(app.container, 'Thêm phòng'), 'click')
    await until(() => byName(app.container, 'rows.1.code'), 'second row')
    assert.equal(byName(app.container, 'rows.1.code').value, '')
    assert.equal(byName(app.container, 'rows.1.floor').value, '')
    fill(app.container, byName(app.container, 'rows.1.code'), '102')
    dispatch(app.container, buttonByText(app.container, 'Áp dụng giống phòng đầu'), 'click')
    await until(() => byName(app.container, 'rows.1.areaM2')?.value === '25', 'copied area')
    assert.equal(byName(app.container, 'rows.1.code').value, '102')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => saved, 'saved')
    const body = JSON.parse(app.calls.find(call => call.method === 'POST').body)
    assert.equal(body.buildingId, 2)
    assert.deepEqual(body.rows.map(({ code, floor, areaM2, price }) => ({ code, floor, areaM2, price })), [
      { code: '101', floor: 1, areaM2: 25, price: 2500000 }, { code: '102', floor: 1, areaM2: 25, price: 2500000 },
    ])
  } finally { await app.stop() }
})

test('ROOM-12/UI-05: server marks the affected row and preserves the entered data', async () => {
  const app = await mountContractPage(BulkRoomsForm, { path: '/ql/phong', role: 'BOSS',
    props: { buildingId: 2, onSaved() {}, onCancel() {} }, rules: [{ prefix: '/rooms/bulk', method: 'POST',
      handler: () => fail(400, 'VALIDATION_FAILED', 'Kiểm tra lại', { 'rows[1].code': 'Mã phòng đã có trong tòa' }) }] })
  try {
    await until(() => byName(app.container, 'rows.0.code'), 'first row')
    for (const [name, value] of [['code', '101'], ['floor', '1'], ['areaM2', '25']]) fill(app.container, byName(app.container, `rows.0.${name}`), value)
    dispatch(app.container, buttonByText(app.container, 'Thêm phòng'), 'click')
    await until(() => byName(app.container, 'rows.1.code'), 'second row')
    fill(app.container, byName(app.container, 'rows.1.code'), '102')
    dispatch(app.container, buttonByText(app.container, 'Áp dụng giống phòng đầu'), 'click')
    await until(() => byName(app.container, 'rows.1.areaM2')?.value === '25', 'copied row')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => app.container.textContent.includes('Mã phòng đã có trong tòa'), 'row error')
    assert.equal(byName(app.container, 'rows.1.code').getAttribute('aria-invalid'), 'true')
    assert.equal(byName(app.container, 'rows.1.code').value, '102')
  } finally { await app.stop() }
})

test('ROOM-12: bulk creation is visible to Boss and hidden from managers', async () => {
  for (const role of ['BOSS', 'MANAGER']) {
    const app = await mountContractPage(RoomsPage, { path: '/ql/phong', role, selection: 2,
      rules: [{ prefix: '/rooms?', handler: () => ok([], { page: 1, limit: 20, total: 0 }) }] })
    try { assert.equal(!!buttonByText(app.container, 'Tạo nhiều phòng'), role === 'BOSS') }
    finally { await app.stop() }
  }
})

test('ROOM-12/UI-09: the effective date cannot change while the batch is being saved', async () => {
  let release
  const pending = new Promise(resolve => { release = resolve })
  const app = await mountContractPage(BulkRoomsForm, { path: '/ql/phong', role: 'BOSS',
    props: { buildingId: 2, onSaved() {}, onCancel() {} },
    rules: [{ prefix: '/rooms/bulk', method: 'POST', handler: () => pending }] })
  try {
    await until(() => byName(app.container, 'rows.0.code'), 'first row')
    for (const [name, value] of [['code', '101'], ['floor', '1'], ['areaM2', '25']]) fill(app.container, byName(app.container, `rows.0.${name}`), value)
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => isDisabled(byName(app.container, 'effectiveFrom')), 'pending date')
    release(ok({ created: [], prices: [] }))
  } finally { release?.(ok({ created: [], prices: [] })); await app.stop() }
})

test('API-05: a retry of the same rooms keeps its key and an edited batch gets a new key', async () => {
  let attempts = 0, saved = false
  const app = await mountContractPage(BulkRoomsForm, { path: '/ql/phong', role: 'BOSS',
    props: { buildingId: 2, onSaved: () => { saved = true }, onCancel() {} },
    rules: [{ prefix: '/rooms/bulk', method: 'POST', handler: () => ++attempts < 3
      ? fail(503, 'INTERNAL_ERROR', 'Tạm lỗi, thử lại') : ok({ created: [], prices: [] }) }] })
  try {
    await until(() => byName(app.container, 'rows.0.code'), 'first row')
    for (const [name, value] of [['code', '101'], ['floor', '1'], ['areaM2', '25']]) fill(app.container, byName(app.container, `rows.0.${name}`), value)
    const submit = () => dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    submit()
    await until(() => attempts === 1 && app.container.textContent.includes('Tạm lỗi, thử lại'), 'first failure')
    submit()
    await until(() => attempts === 2 && app.container.textContent.includes('Tạm lỗi, thử lại'), 'second failure')
    fill(app.container, byName(app.container, 'rows.0.code'), '102')
    submit()
    await until(() => saved, 'saved edited batch')
    const posts = app.calls.filter(call => call.method === 'POST' && call.url.endsWith('/rooms/bulk'))
    assert.ok(posts[0].headers['Idempotency-Key'])
    assert.equal(posts[0].headers['Idempotency-Key'], posts[1].headers['Idempotency-Key'])
    assert.notEqual(posts[1].headers['Idempotency-Key'], posts[2].headers['Idempotency-Key'])
  } finally { await app.stop() }
})
