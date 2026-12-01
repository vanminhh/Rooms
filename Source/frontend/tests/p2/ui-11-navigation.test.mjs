import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

function findRoot(start) {
  let current = start
  for (;;) {
    if (existsSync(join(current, 'src', 'components', 'Navigation.tsx'))) return current
    const parent = dirname(current)
    if (parent === current) throw new Error('Không tìm thấy thư mục gốc UI-11')
    current = parent
  }
}

const root = findRoot(dirname(fileURLToPath(import.meta.url)))
const read = path => readFileSync(join(root, path), 'utf8')
const navigation = read('src/components/Navigation.tsx')
const css = read('src/components/Navigation.css')
const publicLayout = read('src/layouts/PublicLayout.tsx')

test('UI-07/UI-13/KIT-16: guest and tenant headers and content share the public gutter at every screen width', () => {
  const layouts = read('src/layouts/layouts.css')
  const functional = read('src/layouts/functional.css')
  for (const shell of [publicLayout, read('src/layouts/TenantLayout.tsx'), read('src/layouts/GuestLayout.tsx')]) {
    assert.match(shell, /['"][^'"\n]*\blayout-site\b[^'"\n]*['"]/)
  }
  assert.match(layouts, /--page-gutter:\s*clamp\(24px, 3\.5vw, 64px\)/)
  assert.match(layouts, /@media screen and \(max-width: 700px\)\s*\{\s*\.layout-site\s*\{\s*--page-gutter:\s*16px/)
  assert.match(layouts, /\.layout-site > :is\(\.rooms-header, \.layout-main\)\s*\{\s*padding-inline:\s*var\(--page-gutter\)/)
  assert.doesNotMatch(layouts + functional, /(?:\.layout-main|\.workspace-tools)\s*\{[^}]*\b(?:max-width:\s*\d+px|width:\s*min\(100%,\s*\d+px\))/)
})

test('UI-11/KIT-10: header renders the approved ROOMS / APARTMENTS HANOI wordmark', () => {
  assert.match(navigation, />ROOMS</)
  assert.match(navigation, />APARTMENTS HANOI</)
  assert.match(navigation, /rooms-brand-mark/)
})

test('UI-11/UI-08: compact menu exposes expanded state, controlled panel and Escape focus return', () => {
  assert.match(navigation, /aria-expanded=\{open\}/)
  assert.match(navigation, /aria-controls=\{panelId\}/)
  assert.match(navigation, /event\.key === 'Escape'/)
  assert.match(navigation, /toggle\.current\?\.focus\(\)/)
  assert.match(css, /@media \(max-width: 1120px\)/)
  assert.match(css, /min-height: 44px/)
})

test('UI-11/UI-01: public header maps every approved item and separates the account action', () => {
  assert.ok(publicLayout.includes("choice: 'entry'"))
  assert.ok(publicLayout.includes("{ label: t('nav.area'), href: '/khu-vuc' }"))
  assert.match(publicLayout, /label: t\('nav.contact'\), href: '#lien-he'/)
  assert.ok(publicLayout.includes("account={status === 'loading' ? undefined : <AccountMenu ")) // KIT-17
})

test('KIT-17/UI-08: the account menu opens on click only, closes on Escape and outside pointerdown, and stays beside the compact toggle', () => {
  const menu = read('src/components/AccountMenu.tsx')
  const menuCss = read('src/components/AccountMenu.css')
  assert.doesNotMatch(menu, /onMouseEnter|onPointerEnter|onMouseOver/)
  for (const needle of ['aria-expanded={open}', "document.addEventListener('pointerdown', closeOutside)", "event.key !== 'Escape'", 'button.current?.focus()']) {
    assert.ok(menu.includes(needle), needle)
  }
  assert.doesNotMatch(menuCss, /:hover[^{]*rooms-account-menu-list/, 'never opened by hover')
  assert.ok(menuCss.includes('max-width: calc(100vw - 32px)'), '360 px: the menu never overflows the viewport')
  assert.ok(menuCss.includes('min-height: 44px'))
  assert.ok(navigation.includes('<div className="rooms-header-account">{account}</div>'))
  assert.match(css, /\.rooms-header-account \{\s*order: 2;/)
})

test('UI-11/AUTH-10: FAQ footer has four desktop columns and API-backed contact', () => {
  assert.match(css, /\.rooms-footer\s*\{[^}]*grid-template-columns:\s*(?:minmax\(0, [\d.]+fr\)\s*){4};/)
  assert.match(publicLayout, /usePublicContact\(\)/)
  assert.match(publicLayout, /ContactInfo contact=\{contact\.data \?\? null\}/)
  assert.doesNotMatch(navigation + publicLayout, /0900\d{6}/)
})

test('UI-11/KIT-05: navigation has 360px-safe stacking and reduced-motion treatment', () => {
  assert.match(css, /@media \(max-width: 560px\)[\s\S]*grid-template-columns: 1fr/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(css, /[;{]\s*min-width:\s*[4-9]\d\dpx/)
})

test('UI-11/KIT-09: header hover stays readable on sand and white hover is footer-only', () => {
  assert.match(css, /\.rooms-nav a:hover\s*\{[^}]*color:\s*var\(--rooms-gold-text\)/)
  assert.match(css, /\.rooms-nav \.rooms-account-link:hover\s*\{[^}]*background:\s*#153d3608[^}]*color:\s*var\(--rooms-ink\)/)
  assert.match(css, /\.rooms-footer a:hover\s*\{[^}]*color:\s*var\(--rooms-paper\)/)
  assert.doesNotMatch(css, /\.rooms-nav a:hover\s*,\s*\.rooms-footer a:hover/)
})

test('KIT-15/UI-08: nav groups open on click (not hover), expose expanded state, close on Escape/outside/link and mark the current group', () => {
  assert.match(navigation, /export type RoomsLinkGroup = \{ label: string; links: RoomsLink\[\]; choice\?/)
  assert.match(navigation, /className="rooms-nav-group-toggle"[^\n]*aria-expanded=\{open\} aria-controls=\{listId\} onClick=\{onToggle\}/)
  assert.match(navigation, /hidden=\{!open\}/)
  assert.match(navigation, /event\.key === 'Escape' && openGroup !== null/)
  assert.match(navigation, /addEventListener\('pointerdown'/)
  assert.match(navigation, /'rooms-nav-group is-current'/)
  assert.doesNotMatch(navigation + css, /mouseenter|onMouseEnter|\.rooms-nav-group:hover\s+\.rooms-nav-group-list/)
  assert.match(css, /@media \(max-width: 1120px\)[\s\S]*\.rooms-nav-group-list \{[^}]*position: static/)
})
