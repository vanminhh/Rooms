import assert from 'node:assert/strict'
import test from 'node:test'
import { draftFirst, fakeFetch, loadModule, ok } from '../p2/public-dom.mjs'

const api = loadModule(draftFirst('src/features/team/team-api.ts'))
const { setAccessToken } = loadModule(draftFirst('src/shared/api.ts'))
const { currentLang, setStoredLang } = loadModule(draftFirst('src/shared/i18n/core.ts'))
const signature = { type: 'authenticated', overwrite: false, backup: false, publicId: 'team/private', folderParameter: 'asset_folder',
  folder: 'team', allowedFormats: 'jpg,png,webp', tags: 'team', timestamp: 42, apiKey: 'fixture', signature: 'fixture', uploadUrl: 'https://media.invalid/upload' }

test('TEAM-03/05/10/11/13/15/18/19: REST contract for history, group, DM, members, cards and task actions', async () => {
  const calls = fakeFetch([{ prefix: '/staff/', handler: () => ok({ ok: true }) }])
  const asset = { assetId: 'asset-1', publicId: 'private-1', version: 1, format: 'jpg' }
  const input = { assigneeId: 2, title: 'Kiểm tra đèn', repeat: 'DAILY', dueDate: '2027-01-02' }
  const clear = { buildingId: null, dueDate: null }
  setAccessToken('team-test-token')
  try {
    await api.getThreads()
    await api.getHistory(8)
    await api.getHistory(8, 50)
    await api.readThread(8)
    await api.sendGroup('Lời nhắc')
    await api.sendGroup('', asset)
    await api.sendGroup('Kiểm tra', asset)
    await api.sendGroup('🌿 @An', asset, undefined, [{ userId: 7, start: 3 }])
    await api.sendDm(9, 'Có việc gì?')
    await api.getPhoto(42)
    await api.decideProposal(30, 'confirm')
    await api.decideProposal(31, 'cancel')
    await api.getMembers()
    await api.changeMember(7, 'add')
    await api.changeMember(7, 'remove')
    await api.listTasks()
    await api.listTasks({ assigneeId: 2, view: 'today' })
    await api.createTask(input)
    await api.editTask(47, clear)
    for (const action of ['done', 'undone', 'stop']) await api.changeTask(47, action)
    const expected = [
      ['GET', '/staff/team/threads?includeDirect=true'], ['GET', '/staff/team/threads/8/messages'],
      ['GET', '/staff/team/threads/8/messages?beforeId=50'], ['POST', '/staff/team/threads/8/read'],
      ['POST', '/staff/team/messages', { body: 'Lời nhắc' }], ['POST', '/staff/team/messages', { image: asset }],
      ['POST', '/staff/team/messages', { body: 'Kiểm tra', image: asset }],
      ['POST', '/staff/team/messages', { body: '🌿 @An', image: asset, mentions: [{ userId: 7, start: 3 }] }],
      ['POST', '/staff/team/threads/9/messages', { body: 'Có việc gì?' }],
      ['GET', '/staff/team/messages/42/image'], ['POST', '/staff/team/proposals/30/confirm'], ['POST', '/staff/team/proposals/31/cancel'],
      ['GET', '/staff/team/members'], ['POST', '/staff/team/members/7'], ['POST', '/staff/team/members/7/remove'],
      ['GET', '/staff/tasks'], ['GET', '/staff/tasks?assigneeId=2&view=today'], ['POST', '/staff/tasks', input],
      ['PATCH', '/staff/tasks/47', clear], ['POST', '/staff/tasks/47/done'], ['POST', '/staff/tasks/47/undone'], ['POST', '/staff/tasks/47/stop'],
    ]
    assert.deepEqual(calls.map(c => [c.method, c.url.slice('/api/v1'.length), ...(c.body ? [JSON.parse(c.body)] : [])]), expected)
    assert.ok(calls.every(c => c.headers.Authorization === 'Bearer team-test-token'))
    assert.notDeepEqual(api.teamKeys.messages('1:BOSS:', 8), api.teamKeys.messages('2:MANAGER:5', 8))
    assert.notDeepEqual(api.teamKeys.messages('1:BOSS:', 8), api.teamKeys.messages('1:BOSS:', 9))
    assert.notDeepEqual(api.teamKeys.list('1:BOSS:', {}), api.teamKeys.list('1:BOSS:', { assigneeId: 2 }))
  } finally { setAccessToken(null) }
})

test('TEAM-18: an image is uploaded as an authenticated asset with the team signature and no Rooms credentials', async t => {
  const asset = { asset_id: 'sample', public_id: 'team/private', version: 4, format: 'jpg' }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init])
    return Response.json(calls.length === 1 ? { data: signature } : asset)
  })
  const signal = new AbortController().signal
  const result = await api.uploadGroupPhoto(new File(['photo'], 'anh.jpg', { type: 'image/jpeg' }), signal)
  assert.deepEqual(result, { assetId: 'sample', publicId: 'team/private', version: 4, format: 'jpg' })
  assert.deepEqual(calls.map(([path, init]) => [path, init.method]), [['/api/v1/staff/team/photo-sign', 'POST'], [signature.uploadUrl, 'POST']])
  const [, post] = calls[1]
  assert.equal(post.credentials, 'omit')
  assert.equal(post.headers, undefined)
  assert.equal(post.body.get('type'), 'authenticated')
  assert.equal(post.body.get('public_id'), 'team/private')
  assert.equal(post.body.get('backup'), 'false')
  assert.equal(post.signal, signal)
})

test('TEAM-18: prepare the group photo as a JPEG with longest edge 1568 and preserve its aspect ratio', async t => {
  const { prepareChatPhoto } = loadModule(draftFirst('src/features/public/chat.ts'))
  const originalBitmap = globalThis.createImageBitmap
  const calls = []
  const bitmap = { width: 1200, height: 2400, close: () => calls.push('close') }
  globalThis.createImageBitmap = async () => bitmap
  const canvas = { getContext: () => ({ drawImage: (...args) => calls.push(args.slice(1)) }),
    toBlob(callback, type) { callback(new Blob(['image'], { type })) } }
  const create = document.createElement.bind(document)
  t.mock.method(document, 'createElement', node => node === 'canvas' ? canvas : create(node))
  try {
    const prepared = await prepareChatPhoto(new File(['input'], 'sample.png', { type: 'image/png' }))
    assert.deepEqual([canvas.width, canvas.height], [784, 1568])
    assert.deepEqual(calls, [[0, 0, 784, 1568], 'close'])
    assert.equal(prepared.type, 'image/jpeg')
  } finally {
    if (originalBitmap) globalThis.createImageBitmap = originalBitmap
    else delete globalThis.createImageBitmap
  }
})

test('TEAM-18/LOC-01: image decode, drawing and encoding failures are reported in Vietnamese in the group', async t => {
  const { prepareChatPhoto } = loadModule(draftFirst('src/features/public/chat.ts'))
  const previousLang = currentLang()
  const originalBitmap = globalThis.createImageBitmap
  const closed = t.mock.fn()
  const canvas = { getContext: () => ({ drawImage() {} }), toBlob: t.mock.fn(callback => callback(null)) }
  t.mock.method(document, 'createElement', () => canvas)
  const file = new File(['input'], 'sample.png')
  const expected = { name: 'Error', message: 'Không đọc được ảnh này. Vui lòng chọn ảnh khác.' }
  try {
    setStoredLang('en')
    globalThis.createImageBitmap = async () => { throw new DOMException('Image decode failed', 'InvalidStateError') }
    await assert.rejects(prepareChatPhoto(file), expected)
    globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close: closed })
    await assert.rejects(prepareChatPhoto(file), expected)
    canvas.getContext = () => null
    await assert.rejects(prepareChatPhoto(file), expected)
    assert.equal(canvas.toBlob.mock.callCount(), 1, 'skip encoding when the canvas cannot draw')
    assert.equal(closed.mock.callCount(), 2)
    const aborted = new DOMException('Cancelled', 'AbortError')
    globalThis.createImageBitmap = async () => { throw aborted }
    await assert.rejects(prepareChatPhoto(file), error => error === aborted)
  } finally {
    setStoredLang(previousLang)
    if (originalBitmap) globalThis.createImageBitmap = originalBitmap
    else delete globalThis.createImageBitmap
  }
})

test('TEAM-18/LOC-01: provider failure has a Vietnamese photo message and an aborted upload keeps its reason', async t => {
  const previousLang = currentLang()
  const file = new File(['image'], 'sample.jpg', { type: 'image/jpeg' })
  const controller = new AbortController()
  const aborted = new DOMException('Cancelled', 'AbortError')
  let cancel = false
  t.mock.method(globalThis, 'fetch', async url => {
    if (url !== signature.uploadUrl) return Response.json({ data: signature })
    if (cancel) {
      controller.abort(aborted)
      throw aborted
    }
    return new Response(null, { status: 503 })
  })
  try {
    setStoredLang('en')
    await assert.rejects(api.uploadGroupPhoto(file, controller.signal), { message: 'Tải ảnh lên không thành công. Vui lòng thử lại.' })
    cancel = true
    await assert.rejects(api.uploadGroupPhoto(file, controller.signal), error => error === aborted)
  } finally { setStoredLang(previousLang) }
})
