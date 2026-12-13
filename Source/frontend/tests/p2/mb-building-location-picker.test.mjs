import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { draftFirst, runTestModule } from '../draft-root.mjs'
import { React, source, mountContractPage, until, wait, buttonByText, dispatch, isDisabled } from '../p3/contracts-dom.mjs'

const require = createRequire(import.meta.url)

class FakeBuildingMapError extends Error {
  constructor(reason) { super(reason); this.reason = reason }
}

// Map rendering and geocoding are external edges; the picker runs unchanged.
function pickerFixture(search, failure) {
  const maps = []
  const api = {
    BuildingMapError: FakeBuildingMapError,
    async createGeoapifyBuildingMap(_element, initial, callbacks) {
      if (failure) throw new FakeBuildingMapError(failure)
      const map = { initial, callbacks, moves: [], destroyed: false,
        setPoint(point) { this.moves.push(point) }, destroy() { this.destroyed = true } }
      maps.push(map)
      return map
    },
  }
  const mod = { exports: {} }
  runTestModule(draftFirst('src/features/buildings/BuildingLocationPicker.tsx'), mod, id => {
    if (id === '../../components') return source('components/index.ts')
    if (id === '../../shared/i18n/staff') return source('shared/i18n/staff.ts')
    if (id === './building-location') return { findBuildingPoint: search }
    if (id === './geoapify-building-map') return api
    return require(id)
  })
  return { Picker: mod.exports.BuildingLocationPicker, maps }
}

const click = (app, label) => dispatch(app.container, buttonByText(app.container, label), 'click')

test('BLD-12: an entered address is located automatically, then a dragged pin is confirmed', async () => {
  let resolveSearch; const queries = []; const chosen = []
  const fixture = pickerFixture(query => { queries.push(query); return new Promise(resolve => { resolveSearch = resolve }) })
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Xuân Thủy, Cầu Giấy, Hà Nội', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'Google map created')
    fixture.maps[0].callbacks.onReady()
    await until(() => queries.length === 1, 'address found automatically')
    assert.deepEqual(queries, ['Xuân Thủy, Cầu Giấy, Hà Nội'])
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'the search must finish before confirmation')
    resolveSearch({ latitude: 21.034883, longitude: 105.787744 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'located position ready')
    assert.deepEqual(fixture.maps[0].moves.at(-1), { latitude: 21.034883, longitude: 105.787744 })
    fixture.maps[0].callbacks.onMoveStart()
    fixture.maps[0].callbacks.onMove({ latitude: 21.0349, longitude: 105.7878 })
    // Confirm immediately: React may not have committed the drag render yet.
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.0349, longitude: 105.7878 }])
    await until(() => fixture.maps[0].destroyed, 'map disposed after confirmation')
  } finally { await app.stop() }
})

test('BLD-12/D-68: a different map ward warns without blocking confirmation and applies the map address', async () => {
  const chosen = []
  const fixture = pickerFixture(async () => ({ latitude: 21.01, longitude: 105.82,
    normalizedAddress: '185 Phố Trích Sài', mapWard: 'Phường Tây Hồ' }))
  const app = await mountContractPage(fixture.Picker, { props: { address: '185 trích sài tây hồ hà nội, Phường Ba Đình, Hà Nội',
    ward: 'Phường Ba Đình', value: null, onChange: (point, address) => chosen.push({ point, address }) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'map opened')
    fixture.maps[0].callbacks.onReady()
    await until(() => app.container.textContent.includes('Phường/xã bản đồ tìm được khác phường/xã đã chọn:'), 'ward warning')
    assert.ok(app.container.textContent.includes('Phường Tây Hồ'))
    assert.ok(app.container.textContent.includes('185 Phố Trích Sài'))
    assert.equal(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), false)
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ point: { latitude: 21.01, longitude: 105.82 }, address: '185 Phố Trích Sài' }])
  } finally { await app.stop() }
})

test('BLD-12/D-68: reopening a normalized confirmed address keeps the chosen pin without another search', async () => {
  const queries = []
  const fixture = pickerFixture(async query => {
    queries.push(query)
    return { latitude: 21.01, longitude: 105.82, normalizedAddress: '185 Phố Trích Sài', mapWard: 'Phường Tây Hồ' }
  })
  function Form() {
    const [street, setStreet] = React.useState('185 trích sài tây hồ hà nội')
    const [value, setValue] = React.useState(null)
    return React.createElement(fixture.Picker, { address: `${street}, Phường Tây Hồ, Hà Nội`, ward: 'Phường Tây Hồ', value,
      onChange: (point, normalized) => { setStreet(normalized); setValue(point) } })
  }
  const app = await mountContractPage(Form)
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'first map')
    fixture.maps[0].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'first search done')
    click(app, 'Xác nhận vị trí')
    await until(() => fixture.maps[0].destroyed, 'picker closed')
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 2, 'map reopened')
    fixture.maps[1].callbacks.onReady()
    await wait(1150)
    assert.equal(queries.length, 1)
    assert.deepEqual(fixture.maps[1].initial, { latitude: 21.01, longitude: 105.82 })
  } finally { await app.stop() }
})

test('BLD-12/D-68: cancelling a new search cannot apply its address to the previously confirmed pin', async () => {
  const chosen = []
  const position = { latitude: 21.03, longitude: 105.78 }
  const fixture = pickerFixture(async () => ({ latitude: 21.01, longitude: 105.82,
    normalizedAddress: '185 Phố Trích Sài', mapWard: 'Phường Tây Hồ' }))
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Địa chỉ đã chọn, Hà Nội', value: position,
    onChange: (point, address) => chosen.push({ point, address }) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'first map')
    fixture.maps[0].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Tìm trên bản đồ')), 'manual search available')
    click(app, 'Tìm trên bản đồ')
    await until(() => app.container.textContent.includes('185 Phố Trích Sài'), 'different search result')
    click(app, 'Hủy')
    await until(() => fixture.maps[0].destroyed, 'cancelled map closed')
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 2, 'map reopened')
    fixture.maps[1].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'old point ready')
    assert.deepEqual(fixture.maps[1].initial, position)
    assert.ok(!app.container.textContent.includes('185 Phố Trích Sài'))
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ point: position, address: undefined }])
  } finally { await app.stop() }
})

test('BLD-12: an existing confirmed location is not replaced when its picker opens', async () => {
  const queries = []; const chosen = []; const position = { latitude: 21.03, longitude: 105.78 }
  const fixture = pickerFixture(async query => { queries.push(query); return null })
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Địa chỉ cũ, Hà Nội', value: position, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'Google map created')
    assert.deepEqual(fixture.maps[0].initial, position)
    fixture.maps[0].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'existing position ready')
    await wait(1150)
    assert.deepEqual(queries, [])
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [position])
  } finally { await app.stop() }
})

test('BLD-12/D-66: reopening after an address change searches again even when the old text is restored', async () => {
  const pending = []; const queries = []; let setForm
  const fixture = pickerFixture(query => { queries.push(query); return new Promise(resolve => { pending.push(resolve) }) })
  function Form() {
    const [state, update] = React.useState({ address: 'A, Hà Nội', value: null })
    setForm = update
    return React.createElement(fixture.Picker, { ...state, onChange: value => update(current => ({ ...current, value })) })
  }
  const app = await mountContractPage(Form)
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'first map')
    fixture.maps[0].callbacks.onReady()
    await until(() => pending.length === 1, 'first address search')
    pending[0]({ latitude: 21.03, longitude: 105.78 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'first location ready')
    click(app, 'Xác nhận vị trí')
    await until(() => fixture.maps[0].destroyed, 'first map closed')
    setForm({ address: 'B, Hà Nội', value: null })
    await wait(30)
    setForm({ address: 'A, Hà Nội', value: null })
    await wait(30)
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 2, 'second map')
    fixture.maps[1].callbacks.onReady()
    await until(() => pending.length === 2, 'restored address searched again')
    assert.deepEqual(queries, ['A, Hà Nội', 'A, Hà Nội'])
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')))
    pending[1]({ latitude: 21.03, longitude: 105.78 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'revalidated location ready')
    assert.deepEqual(fixture.maps[1].moves.at(-1), { latitude: 21.03, longitude: 105.78 })
  } finally { await app.stop() }
})

test('BLD-12/D-66: cancelling a located address and reopening cannot confirm the Hanoi fallback without searching', async () => {
  const pending = []; const queries = []
  const fixture = pickerFixture(query => { queries.push(query); return new Promise(resolve => { pending.push(resolve) }) })
  const app = await mountContractPage(fixture.Picker, { props: { address: 'B, Hà Nội', value: null, onChange() {} } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'first map')
    fixture.maps[0].callbacks.onReady()
    await until(() => pending.length === 1, 'first search')
    pending[0]({ latitude: 21.04, longitude: 105.79 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'first location ready')
    click(app, 'Hủy')
    await until(() => fixture.maps[0].destroyed, 'first map closed')
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 2, 'second map')
    fixture.maps[1].callbacks.onReady()
    await until(() => pending.length === 2, 'address searched again after cancellation')
    assert.deepEqual(queries, ['B, Hà Nội', 'B, Hà Nội'])
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')))
    pending[1]({ latitude: 21.04, longitude: 105.79 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'second location ready')
    assert.deepEqual(fixture.maps[1].moves.at(-1), { latitude: 21.04, longitude: 105.79 })
  } finally { await app.stop() }
})

test('BLD-12/D-66: clearing the address while the map is open still allows cancelling', async () => {
  let setComplete
  const fixture = pickerFixture(async () => ({ latitude: 21.04, longitude: 105.79 }))
  function Form() {
    const [complete, update] = React.useState(true)
    setComplete = update
    return React.createElement(fixture.Picker, { address: complete ? 'B, Hà Nội' : '', canOpen: complete, value: null, onChange() {} })
  }
  const app = await mountContractPage(Form)
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'map opened')
    fixture.maps[0].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'located address')
    setComplete(false)
    await wait(30)
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')))
    assert.equal(isDisabled(buttonByText(app.container, 'Hủy')), false)
    click(app, 'Hủy')
    await until(() => fixture.maps[0].destroyed, 'map closed')
  } finally { await app.stop() }
})

test('BLD-12/KIT-05: directional buttons move the pin and confirmation uses the adjusted point', async () => {
  const chosen = []
  const fixture = pickerFixture(async () => ({ latitude: 21.04, longitude: 105.79 }))
  const app = await mountContractPage(fixture.Picker, { props: { address: 'B, Hà Nội', value: null, onChange: point => chosen.push(point) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'map opened')
    fixture.maps[0].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'located address')
    click(app, '↑')
    await wait(30)
    click(app, '→')
    await wait(30)
    assert.deepEqual(fixture.maps[0].moves.at(-1), { latitude: 21.04001, longitude: 105.79001 })
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.04001, longitude: 105.79001 }])
  } finally { await app.stop() }
})

test('BLD-12: a late search from a closed picker cannot move the new map', async () => {
  const pending = []; const chosen = []
  const fixture = pickerFixture(() => new Promise(resolve => { pending.push(resolve) }))
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Hà Nội', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'first map')
    fixture.maps[0].callbacks.onReady()
    await until(() => pending.length === 1, 'first search')
    click(app, 'Hủy')
    await until(() => buttonByText(app.container, 'Chọn vị trí trên bản đồ'), 'picker closed')
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 2, 'new map')
    fixture.maps[1].callbacks.onReady()
    await until(() => pending.length === 2, 'new search')
    pending[0]({ latitude: 42, longitude: 100 })
    await wait(20)
    assert.deepEqual(fixture.maps[1].moves, [])
    pending[1]({ latitude: 21.04, longitude: 105.8 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'new search ready')
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.04, longitude: 105.8 }])
  } finally { await app.stop() }
})

test('BLD-12: dragging while an address search is pending keeps the chosen location', async () => {
  let resolveSearch; const chosen = []
  const fixture = pickerFixture(() => new Promise(resolve => { resolveSearch = resolve }))
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Hà Nội', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'Google map')
    fixture.maps[0].callbacks.onReady()
    await until(() => resolveSearch, 'search in progress')
    fixture.maps[0].callbacks.onMoveStart()
    fixture.maps[0].callbacks.onMove({ latitude: 21.1, longitude: 105.9 })
    resolveSearch({ latitude: 22, longitude: 106 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'manual location ready')
    assert.deepEqual(fixture.maps[0].moves, [])
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.1, longitude: 105.9 }])
  } finally { await app.stop() }
})

test('BLD-12: changing the address while the map is open starts a new search and ignores the old result', async () => {
  const pending = []; const queries = []; const chosen = []; let setAddress
  const fixture = pickerFixture(query => { queries.push(query); return new Promise(resolve => { pending.push(resolve) }) })
  function Form() {
    const [address, updateAddress] = React.useState('Địa chỉ cũ, Hà Nội')
    setAddress = updateAddress
    return React.createElement(fixture.Picker, { address, value: null, onChange: value => chosen.push(value) })
  }
  const app = await mountContractPage(Form)
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'Google map')
    fixture.maps[0].callbacks.onReady()
    await until(() => pending.length === 1, 'first address search')
    setAddress('Địa chỉ mới, Hà Nội')
    await until(() => pending.length === 2, 'new address search')
    pending[0]({ latitude: 22, longitude: 106 })
    await wait(20)
    assert.deepEqual(fixture.maps[0].moves, [])
    pending[1]({ latitude: 21.04, longitude: 105.8 })
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'new address ready')
    assert.deepEqual(queries, ['Địa chỉ cũ, Hà Nội', 'Địa chỉ mới, Hà Nội'])
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.04, longitude: 105.8 }])
  } finally { await app.stop() }
})

test('BLD-12/LOC-01: missing configuration or map load failure prevents confirmation', async () => {
  for (const reason of ['CONFIG', 'LOAD']) {
    const fixture = pickerFixture(async () => null, reason === 'CONFIG' ? reason : undefined)
    const app = await mountContractPage(fixture.Picker, { language: 'en', props: { address: '', value: null, onChange() {} } })
    try {
      click(app, 'Choose a location on the map')
      if (reason === 'LOAD') {
        await until(() => fixture.maps.length === 1, 'Geoapify map')
        fixture.maps[0].callbacks.onReady()
        await until(() => !isDisabled(buttonByText(app.container, 'Confirm location')), 'map ready')
        fixture.maps[0].callbacks.onError('LOAD')
      }
      await until(() => app.container.textContent.includes(reason === 'CONFIG' ? 'The map is not configured.' : 'Could not load the map.'), 'map error')
      assert.ok(isDisabled(buttonByText(app.container, 'Confirm location')))
      assert.ok(buttonByText(app.container, 'Retry'))
    } finally { await app.stop() }
  }
})

test('BLD-12: a failed map cannot confirm until the tiles recover', async () => {
  const fixture = pickerFixture(async () => null)
  const app = await mountContractPage(fixture.Picker, { props: { address: '', value: null, onChange() {} } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'Google map')
    fixture.maps[0].callbacks.onError('LOAD')
    await until(() => app.container.textContent.includes('Không thể tải bản đồ'), 'map load error')
    assert.ok(isDisabled(buttonByText(app.container, 'Xác nhận vị trí')))
    fixture.maps[0].callbacks.onReady()
    await until(() => !isDisabled(buttonByText(app.container, 'Xác nhận vị trí')), 'map recovered')
  } finally { await app.stop() }
})

test('BLD-12: moving or zooming a located map does not repeatedly search the same address', async () => {
  const queries = []; const fixture = pickerFixture(async query => { queries.push(query); return { latitude: 21.03, longitude: 105.8 } })
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Xuân Thủy, Hà Nội', value: null, onChange() {} } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'map created')
    fixture.maps[0].callbacks.onReady()
    await until(() => fixture.maps[0].moves.length === 1, 'address search completed')
    fixture.maps[0].callbacks.onPending()
    fixture.maps[0].callbacks.onReady()
    await wait(1200)
    assert.deepEqual(queries, ['Xuân Thủy, Hà Nội'])
  } finally { await app.stop() }
})

test('BLD-12: when the address is not found, the user can select a position manually', async () => {
  const chosen = []; const fixture = pickerFixture(async () => null)
  const app = await mountContractPage(fixture.Picker, { props: { address: 'Địa chỉ không có', value: null, onChange: value => chosen.push(value) } })
  try {
    click(app, 'Chọn vị trí trên bản đồ')
    await until(() => fixture.maps.length === 1, 'Google map')
    fixture.maps[0].callbacks.onReady()
    await until(() => app.container.textContent.includes('Không tìm thấy địa chỉ'), 'not found message')
    fixture.maps[0].callbacks.onMove({ latitude: 21.02, longitude: 105.85 })
    await wait(20)
    click(app, 'Xác nhận vị trí')
    assert.deepEqual(chosen, [{ latitude: 21.02, longitude: 105.85 }])
  } finally { await app.stop() }
})
