import assert from 'node:assert/strict'
import test from 'node:test'
import { source, mountContractPage, byName, fill, selectOption, dispatch, find, until, isDisabled, buttonByText, ok, fail } from '../p3/contracts-dom.mjs'

const { ServiceInquiryDialog } = source('features/public/ServiceInquiryDialog.tsx')
const { RequestsPage } = source('pages/staff/RequestsPage.tsx')

async function complete(app, note = 'Please call to arrange cleaning') {
  const root = app.container
  fill(root, byName(root, 'customerName'), 'Nguyen An')
  fill(root, byName(root, 'phone'), '0900000004')
  selectOption(root, byName(root, 'buildingCode'), 'CG01')
  fill(root, byName(root, 'roomCode'), '203')
  if (note) fill(root, byName(root, 'note'), note)
}
const form = app => find(app.container, node => node.tagName === 'FORM')[0]
const send = app => buttonByText(app.container, 'Send support request')

test('SVC-01/05: popup requires every field and sends the chosen service through the API without email', async () => {
  const app = await mountContractPage(ServiceInquiryDialog, {
    path: '/dich-vu', language: 'en', props: { initialService: 'cleaning', onClose() {} },
    rules: [{ prefix: '/public/service-inquiries', method: 'POST', handler: () => ok({ received: true, reference: 12 }) }],
  })
  try {
    assert.ok(isDisabled(send(app)))
    assert.equal(byName(app.container, 'roomCode').hasAttribute('required'), true)
    await complete(app, '')
    assert.ok(isDisabled(send(app)), 'a missing note must keep Send disabled')
    dispatch(app.container, form(app), 'submit')
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.equal(app.calls.length, 0)
    fill(app.container, byName(app.container, 'note'), 'Please call to arrange cleaning')
    await until(() => !isDisabled(send(app)), 'complete form enables submit')
    dispatch(app.container, form(app), 'submit')
    await until(() => app.container.textContent.includes('Request DV12'), 'stored acknowledgement')
    assert.equal(app.calls.length, 1)
    assert.equal(app.calls[0].url, '/api/v1/public/service-inquiries')
    assert.deepEqual(JSON.parse(app.calls[0].body), {
      serviceKey: 'cleaning', customerName: 'Nguyen An', phone: '0900000004', buildingCode: 'CG01', roomCode: '203', note: 'Please call to arrange cleaning',
    })
    assert.equal(find(app.container, node => node.tagName === 'A' && node.getAttribute('href')?.startsWith('mailto:')).length, 0)
  } finally { await app.stop() }
})

test('SVC-01/05: phone mismatch preserves the form and permits correction and retry', async () => {
  let mismatch = true
  const app = await mountContractPage(ServiceInquiryDialog, {
    path: '/dich-vu', language: 'en', props: { initialService: 'drains', onClose() {} },
    rules: [{ prefix: '/public/service-inquiries', handler: () => mismatch
      ? fail(400, 'SERVICE_ROOM_PHONE_MISMATCH', 'Số điện thoại không khớp với phòng') : ok({ received: true, reference: 13 }) }],
  })
  try {
    await complete(app)
    await until(() => !isDisabled(send(app)), 'complete form')
    dispatch(app.container, form(app), 'submit')
    await until(() => app.container.textContent.includes('The phone number does not match this room'), 'localized mismatch')
    assert.equal(byName(app.container, 'customerName').value, 'Nguyen An')
    assert.equal(app.container.textContent.includes('Support request received'), false)
    mismatch = false
    fill(app.container, byName(app.container, 'phone'), '0900000005')
    await until(() => !isDisabled(send(app)), 'retry enabled')
    dispatch(app.container, form(app), 'submit')
    await until(() => app.container.textContent.includes('Request DV13'), 'corrected request stored')
    assert.equal(JSON.parse(app.calls[1].body).phone, '0900000005')
  } finally { await app.stop() }
})

test('SVC-05: pending submit disables the popup and success waits for persistence', async () => {
  let finish
  const app = await mountContractPage(ServiceInquiryDialog, {
    path: '/dich-vu', language: 'en', props: { initialService: 'furniture', onClose() {} },
    rules: [{ prefix: '/public/service-inquiries', handler: () => new Promise(resolve => { finish = resolve }) }],
  })
  try {
    await complete(app)
    await until(() => !isDisabled(send(app)), 'complete form')
    dispatch(app.container, form(app), 'submit')
    await until(() => finish && form(app)?.getAttribute('aria-busy') === 'true', 'pending submission')
    assert.equal(app.container.textContent.includes('Support request received'), false)
    assert.ok(isDisabled(buttonByText(app.container, 'Sending request…')))
    finish(ok({ received: true, reference: 14 }))
    await until(() => app.container.textContent.includes('Request DV14'), 'saved result')
  } finally { await app.stop() }
})

test('SVC-03/04: staff service inbox keeps building scope, offers a phone call and records contact', async () => {
  let status = 'NEW'
  const row = { id: 12, serviceKey: 'cleaning', customerName: 'Nguyen An', phone: '0900000004', roomLabel: '203', note: 'Please call',
    createdAt: '2026-12-01T09:00:00Z', contactedAt: null, completedAt: null, building: { id: 2, code: 'CG01', name: 'Building 2' } }
  const app = await mountContractPage(RequestsPage, { path: '/ql/yeu-cau', language: 'en', rules: [
    { prefix: '/requests?', handler: () => ok([], { page: 1, limit: 20, total: 0 }) },
    { prefix: '/service-inquiries?', handler: () => ok([{ ...row, status }], { page: 1, limit: 20, total: 1 }) },
    { prefix: '/service-inquiries/12', method: 'PATCH', handler: call => { status = JSON.parse(call.body).status; return ok({ ...row, status }) } },
  ] })
  try {
    dispatch(app.container, buttonByText(app.container, 'At-home services'), 'click')
    await until(() => app.container.textContent.includes('Nguyen An'), 'service inbox')
    assert.ok(app.calls.some(call => call.url === '/api/v1/service-inquiries?page=1&limit=20&buildingId=2'))
    assert.ok(find(app.container, node => node.tagName === 'A' && node.getAttribute('href') === 'tel:0900000004').length)
    dispatch(app.container, buttonByText(app.container, 'Contacted'), 'click')
    await until(() => app.calls.some(call => call.method === 'PATCH'), 'contact status persisted')
    assert.deepEqual(JSON.parse(app.calls.find(call => call.method === 'PATCH').body), { expectedStatus: 'NEW', status: 'CONTACTED' })
    await until(() => !!buttonByText(app.container, 'Completed'), 'completion action after refetch')
  } finally { await app.stop() }
})
