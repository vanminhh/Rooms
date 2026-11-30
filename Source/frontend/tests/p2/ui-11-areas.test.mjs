import assert from 'node:assert/strict'
import test from 'node:test'
import { draftFirst, loadModule, fakeFetch, ok, fail, queryOf } from './public-dom.mjs'

const { listAreaBuildings, matchAreaBuildings, areaPins } = loadModule(draftFirst('src/features/public/area-buildings.ts'))
const court = { id: 17, name: 'Tòa Mộc', code: 'CG02', address: '8 Xuân Thủy', district: 'Cầu Giấy', ward: 'Dịch Vọng Hậu' }
const park = { id: 29, name: 'Tòa An', code: 'CG03', address: '14 Trần Thái Tông', district: 'Cầu Giấy', ward: 'Dịch Vọng' }
const newArea = { id: 33, name: 'Tòa Mới', code: 'LB02', address: '18 Ngọc Lâm', district: 'Long Biên', ward: 'Ngọc Lâm' }

test('UI-11/BLD-05/PUB-02: reads every public room page, deduplicates buildings by id and omits a newly private building', async () => {
  const calls = fakeFetch([
    { prefix: '/public/rooms?', handler: ({ url }) => {
      const page = Number(queryOf(url).get('page'))
      return ok((page === 1 ? [17, 17] : [29, 41]).map(buildingId => ({ buildingId })), { page, limit: 2, total: 4 })
    } },
    { prefix: '/public/buildings/17', handler: () => ok(court) },
    { prefix: '/public/buildings/29', handler: () => ok(park) },
    { prefix: '/public/buildings/41', handler: () => fail(404, 'NOT_FOUND', 'Gone') },
  ])
  assert.deepEqual((await listAreaBuildings()).map(item => item.id), [29, 17])
  assert.equal(calls.filter(call => call.url.endsWith('/buildings/17')).length, 1)
})

test('UI-11: address and area filters intersect, including Vietnamese without accents', () => {
  assert.deepEqual(matchAreaBuildings([court, park], 'Cầu Giấy', 'thuy xuan'), [court])
  assert.deepEqual(matchAreaBuildings([court, park], 'Đống Đa', 'thuy xuan'), [])
  assert.deepEqual(matchAreaBuildings([court, park], '', 'dich vong'), [court, park])
})

test('UI-11: neighbouring buildings share one district pin, unpositioned areas remain in the directory', () => {
  assert.deepEqual(areaPins([court, park, newArea]), [{ district: 'Cầu Giấy', center: [105.79109, 21.02935] }])
  assert.deepEqual(matchAreaBuildings([newArea], '', 'ngoc lam'), [newArea])
})

