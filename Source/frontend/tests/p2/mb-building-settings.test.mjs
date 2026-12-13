import assert from 'node:assert/strict'
import test from 'node:test'
import { source, mountContractPage, ok, until, byName, buttonByText, dispatch, fill, find, isDisabled } from '../p3/contracts-dom.mjs'

const { BuildingSettingsPanel } = source('features/buildings/BuildingSettingsPanel.tsx')
const bank = { bankBin: '970436', bankName: 'VCB', accountNo: '1111', accountName: 'ROOMS' }
const settings = (source, accountNo) => ({
  bank_account: { source, value: { ...bank, accountNo } },
  contract_template: { source: 'GLOBAL', value: null },
  default_contact: { source: 'GLOBAL', value: null },
})

test('BLD-09/UI-13: an unset template and contact do not look like configured defaults', async () => {
  const app = await mountContractPage(BuildingSettingsPanel, { role: 'BOSS', props: { buildingId: 7, detail: true }, rules: [
    { prefix: '/buildings/7/settings', handler: () => ok(settings('GLOBAL', '1111')) },
  ] })
  try {
    await until(() => app.container.textContent.includes('1111'), 'settings loaded')
    const cards = find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class') === 'building-setup-block')
    assert.match(cards[1].textContent, /Chưa nhập/)
    assert.doesNotMatch(cards[1].textContent, /Đang dùng bản chính thức/)
    assert.match(cards[2].textContent, /Điện thoại/)
    assert.match(cards[2].textContent, /Zalo/)
    assert.match(cards[2].textContent, /—/)
  } finally { await app.stop() }
})

test('BLD-09/UI-09: saving and resetting a building account cannot overlap or dismiss a pending edit', async () => {
  let finishSave, finishReset
  const save = new Promise(resolve => { finishSave = resolve })
  const reset = new Promise(resolve => { finishReset = resolve })
  const app = await mountContractPage(BuildingSettingsPanel, { role: 'BOSS', props: { buildingId: 7 }, rules: [
    { prefix: '/buildings/7/settings', method: 'GET', handler: () => ok(settings('BUILDING', '1111')) },
    { prefix: '/buildings/7/settings', method: 'PATCH', handler: () => save },
    { prefix: '/buildings/7/settings/bank_account', method: 'DELETE', handler: () => reset },
  ] })
  try {
    await until(() => app.container.textContent.includes('1111'), 'existing override')
    const card = () => find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class') === 'building-setup-block')[0]
    dispatch(app.container, buttonByText(card(), 'Sửa'), 'click')
    await until(() => byName(app.container, 'settingOverrides.bank_account.accountNo'), 'account editor')
    assert.equal(isDisabled(buttonByText(card(), 'Dùng form chung')), true)
    fill(app.container, byName(app.container, 'settingOverrides.bank_account.accountNo'), '2222')
    const form = find(app.container, node => node.tagName === 'FORM')[0]
    dispatch(app.container, form, 'submit')
    await until(() => form.getAttribute('aria-busy') === 'true', 'saving')
    dispatch(app.container, find(app.container, node => node.getAttribute('aria-label') === 'Đóng biểu mẫu')[0], 'click')
    assert.ok(byName(app.container, 'settingOverrides.bank_account.accountNo'), 'pending editor remains open')
    assert.equal(isDisabled(buttonByText(card(), 'Dùng form chung')), true)
    finishSave(ok(settings('BUILDING', '2222')))
    await until(() => !byName(app.container, 'settingOverrides.bank_account.accountNo'), 'save completed')
    await until(() => card().textContent.includes('2222'), 'saved account displayed')
    dispatch(app.container, buttonByText(card(), 'Dùng form chung'), 'click')
    await until(() => isDisabled(buttonByText(card(), 'Sửa')), 'reset in progress')
    finishReset(ok(settings('GLOBAL', '9999')))
    await until(() => card().textContent.includes('9999'), 'global account restored')
    const changes = app.calls.filter(call => call.method === 'PATCH' || call.method === 'DELETE')
    assert.deepEqual(changes.map(call => call.method), ['PATCH', 'DELETE'])
    assert.equal(JSON.parse(changes[0].body).value.accountNo, '2222')
  } finally { finishSave?.(ok(settings('BUILDING', '2222'))); finishReset?.(ok(settings('GLOBAL', '9999'))); await app.stop() }
})

test('BLD-09/UI-09: a late response for another setting cannot restore stale bank details in the panel', async () => {
  let finishReset
  const pendingReset = new Promise(resolve => { finishReset = resolve })
  const initial = { ...settings('BUILDING', '1111'), contract_template: { source: 'BUILDING', value: { content: 'Mẫu riêng', isDraft: true } } }
  const afterSave = { ...initial, bank_account: { source: 'BUILDING', value: { ...bank, accountNo: '2222' } } }
  const staleResetResponse = { ...settings('BUILDING', '1111'), contract_template: { source: 'GLOBAL', value: null } }
  const app = await mountContractPage(BuildingSettingsPanel, { role: 'BOSS', props: { buildingId: 7 }, rules: [
    { prefix: '/buildings/7/settings', method: 'GET', handler: () => ok(initial) },
    { prefix: '/buildings/7/settings', method: 'PATCH', handler: () => ok(afterSave) },
    { prefix: '/buildings/7/settings/contract_template', method: 'DELETE', handler: () => pendingReset },
  ] })
  try {
    await until(() => app.container.textContent.includes('1111'), 'initial settings')
    const cards = () => find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class') === 'building-setup-block')
    dispatch(app.container, buttonByText(cards()[1], 'Dùng form chung'), 'click')
    await until(() => isDisabled(buttonByText(cards()[1], 'Sửa')), 'template reset pending')
    dispatch(app.container, buttonByText(cards()[0], 'Sửa'), 'click')
    await until(() => byName(app.container, 'settingOverrides.bank_account.accountNo'), 'bank editor')
    fill(app.container, byName(app.container, 'settingOverrides.bank_account.accountNo'), '2222')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => cards()[0].textContent.includes('2222'), 'new bank saved')
    finishReset(ok(staleResetResponse))
    await until(() => cards()[1].textContent.includes('Đang dùng cài đặt mặc định toàn hệ thống.'), 'template reset completed')
    assert.ok(cards()[0].textContent.includes('2222'))
    assert.ok(!cards()[0].textContent.includes('1111'))
  } finally { finishReset?.(ok(staleResetResponse)); await app.stop() }
})

test('BLD-09/UI-09: a late settings refresh cannot overwrite a saved account', async () => {
  let finishRefresh
  const refresh = new Promise(resolve => { finishRefresh = resolve })
  let reads = 0
  const app = await mountContractPage(BuildingSettingsPanel, { role: 'BOSS', props: { buildingId: 7 }, rules: [
    { prefix: '/buildings/7/settings', method: 'GET', handler: () => ++reads === 1 ? ok(settings('BUILDING', '1111')) : refresh },
    { prefix: '/buildings/7/settings', method: 'PATCH', handler: () => ok(settings('BUILDING', '2222')) },
  ] })
  try {
    await until(() => app.container.textContent.includes('1111'), 'initial settings')
    void app.client.refetchQueries({ queryKey: ['buildings', 7, 'settings'], exact: true })
    await until(() => reads === 2, 'old refresh pending')
    const card = () => find(app.container, node => node.tagName === 'SECTION' && node.getAttribute('class') === 'building-setup-block')[0]
    dispatch(app.container, buttonByText(card(), 'Sửa'), 'click')
    await until(() => byName(app.container, 'settingOverrides.bank_account.accountNo'), 'account editor')
    fill(app.container, byName(app.container, 'settingOverrides.bank_account.accountNo'), '2222')
    dispatch(app.container, find(app.container, node => node.tagName === 'FORM')[0], 'submit')
    await until(() => card().textContent.includes('2222'), 'new account saved')
    finishRefresh(ok(settings('BUILDING', '1111')))
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.ok(card().textContent.includes('2222'))
    assert.ok(!card().textContent.includes('1111'))
  } finally { finishRefresh?.(ok(settings('BUILDING', '1111'))); await app.stop() }
})
