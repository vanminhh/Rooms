import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { approvedLayer, approvedRoomFootprint, hasApprovedRoomPosition } from '../../src/features/public/home-approved-layout.ts'
import { findModelBuilding, isHiddenGroundModelRoom, modelBuildings } from '../../src/features/public/model-catalog.ts'
import { modelListings } from '../../src/features/public/home-model-inventory.ts'

test('UI-21 red only indicates an explicitly rented room, and updates from the latest inventory', () => {
  assert.deepEqual(modelListings(undefined), [])
  const snapshot = {
    rooms: [{ code: '201' }],
    unavailableRooms: [
      { code: '202', status: 'Đang thuê' },
      { code: '203', status: 'Đã cọc' },
      { code: '204', status: 'Bảo trì' },
      { code: '205', status: 'Chưa mở thuê' },
    ],
  }
  assert.deepEqual(modelListings(snapshot).map(({ code, modelStatus }) => [code, modelStatus]), [
    ['201', 'available'], ['202', 'rented'],
  ])
  assert.deepEqual(modelListings({ rooms: [], unavailableRooms: [{ code: '201', status: 'Đang thuê' }] })
    .map(({ code, modelStatus }) => [code, modelStatus]), [['201', 'rented']])
})

test('UI-21 uses separate exterior and cutaway assets while retaining the existing basement', () => {
  assert.equal(approvedLayer(null), 'exterior')
  assert.equal(approvedLayer(0), null)
  assert.equal(approvedLayer(1), 'ground')
  assert.equal(approvedLayer(6), 'typical')
})

test('UI-21 approved spatial targets do not invent a position for published Cầu Giấy ground rooms', () => {
  const cg = modelBuildings.find(item => item.id === 'CG03')
  assert.equal(cg.rooms.some(item => item.floor === 1), false)
  assert.equal(cg.rooms.filter(item => hasApprovedRoomPosition(cg.id, item)).length, 20)
  assert.equal(approvedRoomFootprint(cg.id, { id: 'CG03-101', code: '101', floor: 1, row: 0, col: 0 }), null)
  const hm = modelBuildings.find(item => item.id === 'HM02')
  assert.equal(hm.rooms.filter(item => hasApprovedRoomPosition(hm.id, item)).length, 21)
  assert.ok(approvedRoomFootprint(hm.id, hm.rooms.find(item => item.code === '101')))
  const dd = modelBuildings.find(item => item.id === 'DD01')
  assert.equal(dd.rooms.some(item => item.floor === 1), false)
  assert.equal(dd.rooms.filter(item => hasApprovedRoomPosition(dd.id, item)).length, 12)
})

test('UI-21 hides only the removed ground-floor room links in Đống Đa and Cầu Giấy', () => {
  for (const id of ['DD01', 'CG03']) {
    assert.equal(isHiddenGroundModelRoom(id, { floor: 1, code: '101' }), true)
    assert.equal(isHiddenGroundModelRoom(id, { floor: 1, code: '102' }), true)
    assert.equal(isHiddenGroundModelRoom(id, { floor: 1, code: '103' }), false)
    assert.equal(isHiddenGroundModelRoom(id, { floor: 2, code: '201' }), false)
  }
  assert.equal(isHiddenGroundModelRoom('HM02', { floor: 1, code: '101' }), false)
})

test('UI-21 front and back affordances map to the selected room layout rather than public listing IDs', () => {
  for (const building of modelBuildings) {
    const front = approvedRoomFootprint(building.id, building.rooms.find(room => room.code === '201'))
    const rear = approvedRoomFootprint(building.id, building.rooms.find(room => room.code === '204'))
    assert.ok(front.x < 0 && front.z > 0, building.id)
    assert.ok(rear.x > 0 && rear.z < 0, building.id)
  }
})

async function inspectModel(name) {
  const packed = await readFile(new URL('../../src/assets/building-models/' + name + '.glb.gz', import.meta.url))
  const data = gunzipSync(packed)
  assert.ok(packed.length < 900_000, name)
  assert.equal(data.subarray(0, 4).toString('ascii'), 'glTF', name)
  assert.equal(data.readUInt32LE(4), 2, name)
  assert.equal(data.readUInt32LE(8), data.length, name)
  const info = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'))
  assert.ok(info.meshes.length > 15, name)
  return info
}

test('UI-21 the existing tower views continue to ship as valid GLBs under 900 KB', async () => {
  for (const building of ['cau-giay', 'dong-da', 'hoang-mai']) {
    for (const layer of ['exterior', 'ground', 'typical']) await inspectModel(building + '-' + layer)
  }
})

test('UI-21 Hà Đông has three aligned single-storey rooms and separate contextual model views', async () => {
  const building = findModelBuilding('ha-dong')
  assert.equal(building.code, 'HD01')
  assert.equal(building.floors, 1)
  assert.deepEqual(building.rooms.map(room => [room.code, room.floor]), [['101', 1], ['102', 1], ['103', 1]])
  assert.deepEqual(building.rooms.map(room => approvedRoomFootprint(building.id, room).x), [-6.1, 0, 6.1])
  for (const layer of ['exterior', 'ground']) {
    const model = await inspectModel('ha-dong-' + layer)
    assert.ok(model.nodes.some(node => node.name?.startsWith('Context_Opposite')), layer)
    for (const { code, assetSlot } of building.rooms) {
      assert.ok(model.nodes.some(node => node.name?.startsWith('Room_' + assetSlot)), layer + ' ' + code)
      assert.ok(model.nodes.some(node => node.name?.startsWith('Loft_' + assetSlot)), layer + ' loft ' + code)
    }
  }
})

test('UI-21 Thanh Xuan has one separate furnished apartment per floor and glazing on its approved facade', async () => {
  const building = findModelBuilding('thanh-xuan')
  assert.equal(building.code, 'TX01')
  assert.equal(building.floors, 5)
  const glb = await inspectModel('thanh-xuan')
  for (const [index, code] of ['101', '102', '103', '104', '105'].entries()) {
    const room = building.rooms[index]
    assert.equal(room.code, code)
    assert.equal(room.floor, index + 1)
    assert.ok(hasApprovedRoomPosition(building.id, room))
    for (const part of ['bed_base', 'counter', 'toilet', 'step']) {
      assert.ok(glb.nodes.some(node => node.name.startsWith('F' + room.assetSlot + '_' + part)))
    }
  }
  assert.ok(glb.nodes.some(node => node.name === 'XC_balcony_slab'))
  assert.ok(glb.nodes.some(node => node.name.startsWith('XA_door_jamb')))
  assert.ok(glb.nodes.some(node => node.name.startsWith('Context_neighbor')))
})
