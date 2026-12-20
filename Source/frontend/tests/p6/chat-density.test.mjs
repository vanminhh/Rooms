import assert from 'node:assert/strict'
import test from 'node:test'
import { draftFirst, loadModule } from '../p2/public-dom.mjs'

const mod = path => loadModule(draftFirst('src/' + path))
const { chatRuns } = mod('features/public/chat-runs.ts')
const { readPosition, restorePosition } = mod('app/chat-scroll.ts')

const at = minutes => new Date(Date.UTC(2026, 11, 20, 3, minutes)).toISOString()
const day = Date.UTC(2026, 11, 20, 0, 0) - 7 * 3_600_000

test('CHAT-61, TEAM-23: messages of one sender within 5 minutes share a run; another sender or a longer gap starts a new one', () => {
  const runs = chatRuns([
    { createdAt: at(0), sender: 'a' }, { createdAt: at(1), sender: 'a' }, { createdAt: at(2), sender: 'b' },
    { createdAt: at(3), sender: 'b' }, { createdAt: at(9), sender: 'b' },
  ], day)
  assert.deepEqual(runs, [false, true, false, true, false])
})

test('CHAT-61: a run never spans more than 20 minutes and never crosses midnight in Hà Nội', () => {
  const steady = Array.from({ length: 8 }, (_, i) => ({ createdAt: at(i * 4), sender: 'a' }))
  assert.deepEqual(chatRuns(steady, day).map(Number), [0, 1, 1, 1, 1, 0, 1, 1])
  const midnight = [{ createdAt: '2026-12-20T16:58:00Z', sender: 'a' }, { createdAt: '2026-12-20T17:01:00Z', sender: 'a' }]
  assert.deepEqual(chatRuns(midnight, day), [false, false])
})

function box({ top = 0, client = 100, scrollHeight = 400, scrollTop = 0, items = [] }) {
  return { scrollTop, clientHeight: client, scrollHeight, getBoundingClientRect: () => ({ top }), querySelectorAll: () => items }
}

test('CHAT-09: expanding keeps the latest message in view and keeps an older message where it was', () => {
  const bottom = box({ scrollTop: 300 })
  assert.equal(readPosition(bottom).atBottom, true)
  const moved = box({ scrollHeight: 700, client: 300 })
  restorePosition(moved, readPosition(bottom))
  assert.equal(moved.scrollTop, 700)

  const item = { isConnected: true, offset: -20, getBoundingClientRect() { return { top: this.offset, bottom: this.offset + 40 } } }
  const reading = readPosition(box({ scrollTop: 100, items: [item] }))
  assert.deepEqual([reading.atBottom, reading.anchor === item, reading.offset], [false, true, -20])
  const wider = box({ scrollTop: 0, client: 300, scrollHeight: 500 })
  item.offset = 35 // the same message now sits 55px lower than before
  restorePosition(wider, reading)
  assert.equal(wider.scrollTop, 55)
})

test('CHAT-09: with nothing remembered the list opens at the latest message, not at the top', () => {
  const list = box({ scrollHeight: 900 })
  restorePosition(list, undefined)
  assert.equal(list.scrollTop, 900)
})
