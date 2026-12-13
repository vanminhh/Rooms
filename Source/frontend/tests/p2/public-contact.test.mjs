import assert from 'node:assert/strict'
import test from 'node:test'
import { source, mountContractPage, byName, fill, selectOption, dispatch, find, until, buttonByText, ok, fail } from '../p3/contracts-dom.mjs'

const { PublicContactPage } = source('pages/public/PublicContactPage.tsx')
const { PublicLayout } = source('layouts/PublicLayout.tsx')
import { PUBLIC_BUILDINGS_FIXTURE as publicBuildingLocations } from './building-fixtures.mjs'
const { mapEmbed } = source('features/public/usePublicBuildings.ts')
const { publicContactEmail } = source('features/auth/usePublicContact.ts')
const phone = '0912345678'
const contactRules = [{ prefix: '/public/contact', handler: () => ok({ phone, zaloUrl: null, facebookUrl: null }) }]
const openPage = rules => mountContractPage(PublicContactPage, { path: '/lien-he', language: 'en', rules: rules ?? contactRules })
const form = app => find(app.container, node => node.tagName === 'FORM')[0]
const linksTo = (root, href) => find(root, node => node.tagName === 'A' && node.getAttribute('href') === href)

test('UI-25/LOC-01: contact page renders four support topics using the existing Rooms phone and three real building locations', async () => {
  const app = await openPage()
  try {
    await until(() => linksTo(app.container, `tel:${phone}`).length === 4, 'four contact phone links')
    await until(() => publicBuildingLocations.every(location => app.container.textContent.includes(location.name)), 'building directory')
    for (const title of ['Rental advice & Viewings', 'Technical support & Maintenance', 'Contracts & Invoices', 'Suggestions & Service feedback']) assert.ok(app.container.textContent.includes(title))
    assert.equal(find(app.container, node => node.getAttribute('class')?.split(/\s+/).includes('public-contact-department')).length, 4)
    assert.ok(linksTo(app.container, `mailto:${publicContactEmail}`).length)
    assert.ok(publicBuildingLocations.every(location => app.container.textContent.includes(location.name)))
    assert.doesNotMatch(app.container.textContent, /1900 6828|concierge@|24\/7|Phan Kế Bính/)
  } finally { await app.stop() }
})

test('INQ-01: contact submits all fields and retries unchanged data with the same key', async () => {
  let attempts = 0
  const app = await openPage([...contactRules, { prefix: '/public/inquiries', method: 'POST',
    handler: () => ++attempts === 1 ? fail(503, 'NETWORK_ERROR', 'Temporarily unavailable') : ok({ received: true }) }])
  try {
    fill(app.container, byName(app.container, 'fullName'), '  Nguyen An  ')
    fill(app.container, byName(app.container, 'phone'), phone)
    fill(app.container, byName(app.container, 'email'), '  an@example.com  ')
    await until(() => publicBuildingLocations.every(location => app.container.textContent.includes(location.name)), 'building directory')
    for (const [name, value] of [['topic', 'feedback'], ['buildingCode', String(publicBuildingLocations.find(item => item.code === 'TX01').id)]]) {
      const select = byName(app.container, name)
      select.name = name
      selectOption(app.container, select, value)
    }
    fill(app.container, byName(app.container, 'message'), 'Room & support?')
    dispatch(app.container, form(app), 'submit')
    await until(() => find(form(app), n => n.getAttribute('role') === 'alert').length > 0, 'failed response')
    assert.equal(find(app.container, n => n.tagName === 'DIALOG' && n.textContent.includes('Consultation request sent')).length, 0)
    assert.equal(byName(app.container, 'email').value.trim(), 'an@example.com')
    dispatch(app.container, form(app), 'submit')
    await until(() => app.container.textContent.includes('Rooms has received your enquiry'), 'received')
    const receipt = find(app.container, n => n.tagName === 'DIALOG' && n.textContent.includes('Consultation request sent'))[0]
    assert.ok(receipt.textContent.includes('Nguyen An') && receipt.textContent.includes(phone))
    assert.ok(linksTo(receipt, '/timphong#phong-trong').length)
    dispatch(app.container, buttonByText(receipt, 'Close'), 'click')
    await until(() => !app.container.textContent.includes('Consultation request sent'), 'dismissed')
    const bodies = app.calls.filter(call => call.method === 'POST').map(call => JSON.parse(call.body))
    assert.equal(bodies.length, 2)
    assert.deepEqual(bodies[0], bodies[1])
    const { submissionKey, ...fields } = bodies[0]
    assert.match(submissionKey, /^[a-f0-9-]{36}$/)
    assert.deepEqual(fields, { source: 'CONTACT', customerName: 'Nguyen An', phone, email: 'an@example.com',
      topic: 'feedback', buildingCode: 'TX01', buildingId: publicBuildingLocations.find(item => item.code === 'TX01').id, message: 'Room & support?' })
  } finally { await app.stop() }
})

test('INQ-01: invalid details block submission; building, email and message are optional', async () => {
  const app = await openPage([...contactRules, { prefix: '/public/inquiries', handler: () => ok({ received: true }) }])
  try {
    fill(app.container, byName(app.container, 'fullName'), ' ')
    fill(app.container, byName(app.container, 'phone'), '123')
    fill(app.container, byName(app.container, 'email'), 'invalid')
    dispatch(app.container, form(app), 'submit')
    await until(() => find(app.container, node => node.getAttribute('aria-invalid') === 'true').length >= 3, 'field validation')
    assert.equal(app.calls.some(c => c.method === 'POST'), false)
    fill(app.container, byName(app.container, 'fullName'), 'Nguyen An')
    fill(app.container, byName(app.container, 'phone'), phone)
    fill(app.container, byName(app.container, 'email'), '')
    dispatch(app.container, form(app), 'submit')
    await until(() => app.container.textContent.includes('Rooms has received your enquiry'), 'acknowledgement')
    const { submissionKey, ...fields } = JSON.parse(app.calls.find(c => c.method === 'POST').body)
    assert.ok(submissionKey)
    assert.deepEqual(fields, { source: 'CONTACT', topic: 'rent', customerName: 'Nguyen An', phone })
  } finally { await app.stop() }
})

test('UI-25: each building selector switches to the supplied Google map embed', async () => {
  const app = await openPage()
  try {
    const iframe = () => find(app.container, node => node.tagName === 'IFRAME')[0]
    await until(() => !!iframe(), 'building map')
    assert.equal(iframe().getAttribute('src'), mapEmbed(publicBuildingLocations[0], 'en'))
    for (const location of publicBuildingLocations.slice(1)) {
      dispatch(app.container, buttonByText(app.container, location.name), 'click')
      await until(() => iframe().getAttribute('src') === mapEmbed(location, 'en'), `map for ${location.code}`)
      assert.ok(iframe().getAttribute('title').includes(location.name))
    }
  } finally { await app.stop() }
})

test('UI-25/UI-03: unavailable public contact keeps the inquiry form usable and allows retry for the phone', async () => {
  let failing = true
  const app = await openPage([{ prefix: '/public/contact', handler: () => failing ? fail(503, 'NETWORK_ERROR', 'Unavailable') : ok({ phone }) }])
  try {
    await until(() => !!buttonByText(app.container, 'Try again'), 'retry action')
    assert.ok(form(app))
    assert.equal(find(app.container, node => node.tagName === 'A' && node.getAttribute('href')?.startsWith('tel:')).length, 0)
    assert.equal(linksTo(app.container, '#tu-van').length, 4)
    failing = false
    dispatch(app.container, buttonByText(app.container, 'Try again'), 'click')
    await until(() => linksTo(app.container, `tel:${phone}`).length === 4, 'phone loaded after retry')
  } finally { await app.stop() }
})

test('UI-25/UI-21: the header marks Contact or Book a viewing as current on its destination', async () => {
  const app = await mountContractPage(PublicLayout, { path: '/lien-he', routePath: '*', language: 'en', rules: contactRules })
  try {
    const header = () => find(app.container, node => node.tagName === 'HEADER')[0]
    const contact = () => linksTo(header(), '/lien-he').find(link => link.getAttribute('aria-label') === 'Contact')
    const booking = () => linksTo(header(), '/timphong#dat-lich')[0]
    assert.equal(contact()?.getAttribute('aria-current'), 'page')
    assert.equal(booking()?.getAttribute('aria-label'), 'Book a viewing')
    assert.equal(booking().getAttribute('aria-current'), null)
    await app.router.navigate('/timphong#dat-lich')
    await until(() => booking()?.getAttribute('aria-current') === 'location', 'quick viewing section marked current')
    assert.equal(contact().getAttribute('aria-current'), null)
  } finally { await app.stop() }
})
