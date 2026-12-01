import assert from 'node:assert/strict'
import test from 'node:test'
import { mainRoot, loadModule } from '../draft-root.mjs'

const { formatDisplayMoney } = loadModule(`${mainRoot}/src/features/public/display-currency.ts`)

test('UI-21: USD uses the owner-approved 26000 VND rate and rounds only the display', () => {
  assert.match(formatDisplayMoney(2_600_000, 'USD'), /^USD\s100\.00$/)
  assert.match(formatDisplayMoney(3_500, 'USD'), /^USD\s0\.13$/)
  assert.match(formatDisplayMoney(0, 'USD'), /^USD\s0\.00$/)
})

test('UI-21: VND keeps integer dong formatting after switching back', () => {
  assert.equal(formatDisplayMoney(2_600_000, 'VND'), '2.600.000 đ')
})

test('UI-21: invalid API amounts are never converted into a quoted price', () => {
  for (const value of [NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(formatDisplayMoney(value, 'USD'), '-')
    assert.equal(formatDisplayMoney(value, 'VND'), '-')
  }
})
