// P2 fixes from the UI review of 10/11/2026 (docs/phase-ui/feature_ui-mockup.md, Nhật ký lỗi):
// "Hôm nay" closes after the last slot started (VIEW-08), phone booking bar, startup screen, minimum text sizes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after } from 'node:test'
import { draftFirst, loadModule, mount, find, buttonByText, isDisabled } from './public-dom.mjs'

const nodeRequire = createRequire(import.meta.url)
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref() })

// Same clock mock as fe-p2-17: zero-argument `new Date()` returns a fixed instant (Hà Nội is UTC+7, no DST).
const HANOI_OFFSET_MS = 7 * 3600_000
function hanoiInstant(day, hour, minute = 0) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + (hour * 60 + minute) * 60_000 - HANOI_OFFSET_MS)
}
function installFixedNow(ms) {
  const RealDate = globalThis.Date
  class FixedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) return new RealDate(ms)
      return new RealDate(...args)
    }
  }
  globalThis.Date = FixedDate
  return () => { globalThis.Date = RealDate }
}

async function mountViewingCalendar(nowMs, hours) {
  const restore = installFixedNow(nowMs)
  const React = nodeRequire('react')
  const { ViewingCalendar } = loadModule(draftFirst('src/features/public/ViewingCalendar.tsx'))
  const app = await mount(React.createElement(ViewingCalendar, { days: [{ date: '2026-11-10', hours }, { date: '2026-11-11', hours: ['2026-11-11T03:00:00Z'] }], selectedDay: '', onSelectDay() {} }))
  return { app, async stop() { await app.stop(); restore() } }
}
const calendarDay = (container, day) => find(container, n => n.attributes?.['aria-label']?.startsWith(day))[0]
test('VIEW-08/21: at 19:00 the API returns no remaining hour today; calendar keeps today visible and disabled', async () => {
  const { app, stop } = await mountViewingCalendar(hanoiInstant('2026-11-10', 19).getTime(), [])
  try { assert.ok(isDisabled(calendarDay(app.container, '2026-11-10'))); assert.ok(!isDisabled(calendarDay(app.container, '2026-11-11'))) } finally { await stop() }
})
test('VIEW-08/21: a remaining 19:00 hour keeps today available, after the old evening slot has started', async () => {
  const { app, stop } = await mountViewingCalendar(hanoiInstant('2026-11-10', 18, 30).getTime(), ['2026-11-10T12:00:00Z'])
  try { assert.ok(!isDisabled(calendarDay(app.container, '2026-11-10'))) } finally { await stop() }
})

test('UI-24: the phone booking bar is rendered hidden and stays hidden without IntersectionObserver', async () => {
  const React = nodeRequire('react')
  const { BookingJumpBar } = loadModule(draftFirst('src/features/public/BookingJumpBar.tsx'))
  const app = await mount(React.createElement(BookingJumpBar, { target: { current: null }, roomCode: '201', priceLabel: '2.800.000 đ' }))
  const bar = find(app.container, n => n.attributes.class === 'public-booking-jump')[0]
  assert.ok(bar, 'bar exists')
  assert.ok(bar.hasAttribute('hidden'), 'hidden until the observer reports the card is below the viewport')
  assert.ok(buttonByText(app.container, 'Đặt lịch xem phòng 201'))
  await app.stop()
})

const read = rel => readFileSync(draftFirst(rel), 'utf8')

test('UI-24: the phone booking bar is hidden on wide screens and honours the hidden attribute', () => {
  const css = read('src/features/public/booking-panel.css')
  assert.match(css, /\.public-booking-jump\[hidden\]\s*\{\s*display:\s*none/)
  assert.match(css, /@media \(min-width: 980px\)\s*\{\s*\.rooms-theme \.public-booking-jump\s*\{\s*display:\s*none/)
  assert.match(css, /\.public-booking-jump button\s*\{[^}]*min-height:\s*44px/)
})

test('UI-13: the session check screen fills the viewport with the sand theme instead of a white page', () => {
  assert.match(read('src/app/RequireAuth.tsx'), /className="rooms-theme layout-startup"/)
  const rule = read('src/layouts/layouts.css').match(/\.rooms-theme\.layout-startup\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(rule, /min-height:\s*100vh/)
  assert.match(rule, /min-height:\s*100dvh/)
})

test('UI-11: no kit text below 9 px; eyebrows, search labels and the footer bottom line are at least 11 px', () => {
  const sizes = css => [...css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]))
  for (const file of ['src/components/Navigation.css', 'src/components/rooms.css']) {
    const tooSmall = sizes(read(file)).filter(px => px < 9)
    assert.deepEqual(tooSmall, [], `${file} has font sizes below 9 px`)
  }
  const kit = read('src/components/rooms.css')
  assert.match(kit, /\.rooms-eyebrow \{[^}]*font-size: var\(--rooms-type-eyebrow\)/)
  assert.match(kit, /--rooms-type-eyebrow:\s*var\(--rooms-type-caption\)/)
  assert.match(kit, /--rooms-type-caption:\s*\.75rem;/)
  assert.match(kit, /\.rooms-search label \{[^}]*font-size: 11px;/)
  const footerSize = read('src/components/Navigation.css').match(/\.rooms-footer-bottom \{[^}]*font-size: (\d+(?:\.\d+)?)px;/)
  assert.ok(footerSize && Number(footerSize[1]) >= 11, 'footer bottom text must be at least 11 px')
})
