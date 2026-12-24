import assert from 'node:assert/strict'
import test from 'node:test'
import { React, source, mountContractPage, until, find, dispatch, buttonByText } from '../p3/contracts-dom.mjs'

// WebGL is external to this test: the stub stands for one attempt at the approved Blender model.
let attempts = 0
let fail
source('features/public/ApprovedModelCanvas.tsx').ApprovedModelCanvas = ({ onFallback }) => {
  React.useEffect(() => { attempts++ }, [])
  fail = onFallback
  return React.createElement('div', { 'data-test-model': 'approved' })
}
const { HomeModelCanvas } = source('features/public/HomeModelCanvas.tsx')
const reload = 'Tải lại mô hình 3D'

for (const [buildingId, name] of [['DD01', 'Đống Đa keeps its fallback view'], ['ha-dong', 'Hà Đông shows the notice']]) {
  test(`UI-21: a failed 3D model reloads once by itself, then ${name} with a reload button`, async () => {
    attempts = 0
    const app = await mountContractPage(HomeModelCanvas, { path: '/timphong', role: 'GUEST', rules: [], props: {
      buildingId, floor: null, roomId: null, side: 'iso', roomStatuses: new Map(), onPickBuilding() {}, onPickRoom() {},
    } })
    const approved = () => find(app.container, node => node.getAttribute?.('data-test-model') === 'approved').length
    try {
      await until(() => attempts === 1, 'first attempt')
      fail()
      await until(() => attempts === 2, 'automatic reload')
      assert.equal(approved(), 1)
      assert.ok(!buttonByText(app.container, reload), 'no button while the automatic reload runs')

      fail()
      await until(() => buttonByText(app.container, reload), 'reload button')
      assert.equal(approved(), 0)

      dispatch(app.container, buttonByText(app.container, reload), 'click')
      await until(() => attempts === 3 && approved() === 1, 'manual reload')
      assert.ok(!buttonByText(app.container, reload))
    } finally {
      await app.stop()
    }
  })
}
