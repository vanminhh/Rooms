import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { draftFirst, loadModule, mount, find } from './public-dom.mjs'

const require = createRequire(import.meta.url)
const React = require('react')
const { RoomsHeader } = loadModule(draftFirst('src/components/Navigation.tsx'))

const currentLinks = container => find(container, node => node.tagName === 'A' && node.getAttribute('aria-current'))

test('UI-21: selecting a header section highlights its fragment destination', async () => {
  const app = await mount(React.createElement(RoomsHeader, {
    currentPath: '/phong/636#lien-he',
    links: [{ label: 'Rooms', href: '/phong' }, { label: 'Contact', href: '/phong/636#lien-he' }],
  }))
  try {
    assert.deepEqual(currentLinks(app.container).map(link => link.textContent), ['Contact'])
  } finally { await app.stop() }
})

test('UI-21: header fragment-only links also reflect the current section', async () => {
  const app = await mount(React.createElement(RoomsHeader, {
    currentPath: '/timphong#lien-he',
    links: [{ label: 'Rooms', href: '/phong' }, { label: 'Contact', href: '#lien-he' }],
  }))
  try {
    assert.equal(currentLinks(app.container)[0]?.textContent, 'Contact')
  } finally { await app.stop() }
})

test('UI-21: shared destinations mark one navigation item as current', async () => {
  const app = await mount(React.createElement(RoomsHeader, {
    currentPath: '/phong',
    links: [{ label: 'Rooms', href: '/phong' }, { label: 'Book a viewing', href: '/phong' }],
  }))
  try {
    assert.deepEqual(currentLinks(app.container).map(link => link.textContent), ['Rooms'])
  } finally { await app.stop() }
})
