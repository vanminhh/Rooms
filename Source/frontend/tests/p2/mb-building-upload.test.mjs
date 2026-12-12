import assert from 'node:assert/strict'
import test from 'node:test'
import { source } from '../p3/contracts-dom.mjs'

const { uploadBuildingImage } = source('features/buildings/upload.ts')

test('BLD-12/FILE-01: rejects an oversized building photo before requesting a signature', async () => {
  const previous = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls++; throw new Error('unexpected network request') }
  try {
    await assert.rejects(uploadBuildingImage({ type: 'image/jpeg', size: 5_000_001 }), /5 MB/)
    assert.equal(calls, 0)
  } finally { globalThis.fetch = previous }
})

test('BLD-12/FILE-01: signs without an id and uploads once to Cloudinary without credentials', async () => {
  const previous = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    const data = String(url).startsWith('/api/v1/')
      ? { data: { cloudName: 'rooms-test', apiKey: 'test-key', uploadUrl: 'https://api.cloudinary.com/test',
        timestamp: 123, folder: 'buildings', allowedFormats: 'jpg,png,webp', transformation: 'c_limit,w_1920,h_1920', signature: 'signature' } }
      : { asset_id: 'asset-1', public_id: 'buildings/facade', version: 123, format: 'webp' }
    return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const image = await uploadBuildingImage(new File(['image'], 'facade.webp', { type: 'image/webp' }))
    assert.deepEqual(image, { assetId: 'asset-1', publicId: 'buildings/facade', version: 123, format: 'webp' })
    assert.deepEqual(JSON.parse(calls[0].init.body), { purpose: 'BUILDING_IMAGE' })
    assert.equal(calls[1].init.credentials, 'omit')
    assert.equal(calls[1].init.body.get('folder'), 'buildings')
    assert.equal(calls.length, 2)
  } finally { globalThis.fetch = previous }
})
