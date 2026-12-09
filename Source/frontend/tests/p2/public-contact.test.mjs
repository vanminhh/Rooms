import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { source, mountContractPage, byName, fill, selectOption, dispatch, find, until, buttonByText, ok, fail } from '../p3/contracts-dom.mjs'

const { PublicContactPage } = source('pages/public/PublicContactPage.tsx')
const { PublicLayout } = source('layouts/PublicLayout.tsx')
const { publicBuildingLocations } = source('features/public/building-locations.ts')
const { publicContactEmail } = source('features/auth/usePublicContact.ts')
const phone = '0912345678'
const nativeAssign = window.location.assign
before(() => { window.location.assign = href => { window.location.href = href } })
after(() => { window.location.assign = nativeAssign })
const contactRules = [{ prefix: '/public/contact', handler: () => ok({ phone, zaloUrl: null, facebookUrl: null }) }]
const openPage = rules => mountContractPage(PublicContactPage, { path: '/lien-he', language: 'en', rules: rules ?? contactRules })
const form = app => find(app.container, node => node.tagName === 'FORM')[0]
const linksTo = (root, href) => find(root, node => node.tagName === 'A' && node.getAttribute('href') === href)

test('UI-25/LOC-01: contact page renders four support topics using the existing Rooms phone and three real building locations', async () => {
  const app = await openPage()
  try {
    await until(() => linksTo(app.container, `tel:${phone}`).length === 4, 'four contact phone links')
    for (const title of ['Rental advice & Viewings', 'Technical support & Maintenance', 'Contracts & Invoices', 'Suggestions & Service feedback']) assert.ok(app.container.textContent.includes(title))
    assert.equal(find(app.container, node => node.getAttribute('class')?.split(/\s+/).includes('public-contact-department')).length, 4)
    assert.ok(linksTo(app.container, `mailto:${publicContactEmail}`).length)
    assert.ok(publicBuildingLocations.every(location => app.container.textContent.includes(location.name)))
    assert.doesNotMatch(app.container.textContent, /1900 6828|concierge@|24\/7|Phan Kế Bính/)
  } finally { await app.stop() }
})

test('UI-25: inquiry prepares an encoded email draft with name, phone, email, topic and message, without creating a booking or a server request', async () => {
  const app = await openPage()
  const previous = window.location.href
  try {
    fill(app.container, byName(app.container, 'fullName'), '  An & Bình  ')
    fill(app.container, byName(app.container, 'phone'), phone)
    fill(app.container, byName(app.container, 'email'), '  an@example.com  ')
    selectOption(app.container, byName(app.container, 'topic'), 'feedback')
    fill(app.container, byName(app.container, 'message'), 'Room & support?\nThank you!')
    dispatch(app.container, form(app), 'submit')
    await until(() => window.location.href.startsWith('mailto:'), 'mail draft prepared')
    const draft = new URL(window.location.href)
    assert.equal(draft.pathname, publicContactEmail)
    assert.equal(draft.searchParams.get('subject'), 'Rooms advice enquiry - Suggestions & Service feedback')
    const body = draft.searchParams.get('body')
    for (const text of ['An & Bình', phone, 'an@example.com', 'Suggestions & Service feedback', 'Room & support?\nThank you!']) assert.ok(body.includes(text), text)
    assert.equal(app.calls.some(call => call.method !== 'GET'), false)
    assert.equal(app.container.textContent.includes('Support request received'), false)
  } finally { window.location.href = previous; await app.stop() }
})

test('UI-25/UI-05: invalid required data or email cannot open a draft; email and message are optional', async () => {
  const app = await openPage()
  const previous = window.location.href
  window.location.href = 'http://localhost/lien-he'
  try {
    fill(app.container, byName(app.container, 'fullName'), ' ')
    fill(app.container, byName(app.container, 'phone'), '123')
    fill(app.container, byName(app.container, 'email'), 'invalid')
    dispatch(app.container, form(app), 'submit')
    await until(() => find(app.container, node => node.getAttribute('aria-invalid') === 'true').length >= 3, 'field validation')
    assert.equal(window.location.href, 'http://localhost/lien-he')
    fill(app.container, byName(app.container, 'fullName'), 'Nguyen An')
    fill(app.container, byName(app.container, 'phone'), phone)
    fill(app.container, byName(app.container, 'email'), '')
    dispatch(app.container, form(app), 'submit')
    await until(() => window.location.href.startsWith('mailto:'), 'optional fields can be blank')
    assert.ok(new URL(window.location.href).searchParams.get('body').includes('Not provided'))
  } finally { window.location.href = previous; await app.stop() }
})

test('UI-25: each building selector switches to the supplied Google map embed', async () => {
  const app = await openPage()
  try {
    const iframe = () => find(app.container, node => node.tagName === 'IFRAME')[0]
    assert.equal(iframe().getAttribute('src'), publicBuildingLocations[0].src)
    for (const location of publicBuildingLocations.slice(1)) {
      dispatch(app.container, buttonByText(app.container, location.name), 'click')
      await until(() => iframe().getAttribute('src') === location.src, `map for ${location.code}`)
      assert.ok(iframe().getAttribute('title').includes(location.name))
    }
  } finally { await app.stop() }
})

test('UI-25/UI-03: unavailable public contact keeps the email form usable and allows retry for the phone', async () => {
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
