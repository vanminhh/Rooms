import { createHash } from 'node:crypto';
import { BadRequestException, ForbiddenException, InternalServerErrorException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { destroyAuthenticatedAsset, signChatPhoto, signContractUpload, signedContractAssetUrl, signRoomImageUpload, verifyChatPhoto, verifyContractAsset, verifyRoomImage } from './files.service.js';
import { signParams } from './cloudinary.js';

const env = { CLOUDINARY_URL: 'cloudinary://test-key:test-secret@rooms-demo' };
const image = {
  assetId: 'asset-id-immutable-001',
  publicId: 'rooms/7/42/living-room',
  version: 1730612345,
  format: 'jpg',
};
const metadata = {
  asset_id: image.assetId,
  public_id: image.publicId,
  version: image.version,
  format: image.format,
  resource_type: 'image',
  type: 'upload',
};

function dbForRoom() {
  return { room: { findFirst: vi.fn().mockResolvedValue({ id: 42, buildingId: 7 }) } } as never;
}

function cloudinaryResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => vi.unstubAllGlobals());

describe('Private manager chat assets', () => {
  const now = new Date('2026-12-02T12:00:00.000Z');

  it('CHAT-55/56: signs the chat folder, uploader, delivery type and backup policy', async () => {
    const config = vi.fn().mockResolvedValue(cloudinaryResponse({ settings: { folder_mode: 'fixed' } }));
    vi.stubGlobal('fetch', config);
    const result = await signChatPhoto(21, 14, env, now);
    expect(result).toMatchObject({
      folder: 'chat/21', folderParameter: 'folder', publicId: expect.stringMatching(/^photo-14-[a-f0-9-]{36}$/),
      allowedFormats: 'jpg,png,webp', type: 'authenticated', overwrite: false, backup: false, tags: 'rooms-manager-chat-21',
    });
    const payload = [
      'allowed_formats=jpg,png,webp', 'backup=false', 'folder=chat/21', 'overwrite=false',
      `public_id=${result.publicId}`, 'tags=rooms-manager-chat-21', `timestamp=${Math.floor(now.getTime() / 1_000)}`, 'type=authenticated',
    ].join('&');
    expect(result.signature).toBe(createHash('sha1').update(payload + 'test-secret').digest('hex'));
    expect(config).toHaveBeenCalledWith('https://api.cloudinary.com/v1_1/rooms-demo/config?settings=true', expect.any(Object));
  });

  it('CHAT-55: dynamic folders sign the asset folder and a full scoped public ID', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({ settings: { folder_mode: 'dynamic' } })));
    const result = await signChatPhoto(21, 14, { CLOUDINARY_URL: 'cloudinary://test-key:test-secret@dynamic-chat' }, now);
    expect(result).toMatchObject({
      folder: 'chat/21', folderParameter: 'asset_folder', publicId: expect.stringMatching(/^chat\/21\/photo-14-[a-f0-9-]{36}$/),
    });
    expect(result.signature).toBe(signParams({
      asset_folder: 'chat/21', type: 'authenticated', public_id: result.publicId, timestamp: result.timestamp,
      allowed_formats: 'jpg,png,webp', overwrite: 'false', backup: 'false', tags: 'rooms-manager-chat-21',
    }, 'test-secret'));
  });

  it('TEAM-18: team photos sign the team folder and tag of the thread, still private', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({ settings: { folder_mode: 'fixed' } })));
    const result = await signChatPhoto(1, 14, { CLOUDINARY_URL: 'cloudinary://test-key:test-secret@team-fixed' }, now, 'team');
    expect(result).toMatchObject({
      folder: 'team/1', folderParameter: 'folder', publicId: expect.stringMatching(/^photo-14-[a-f0-9-]{36}$/),
      type: 'authenticated', tags: 'rooms-team-1',
    });
    expect(result.signature).toBe(signParams({
      folder: 'team/1', type: 'authenticated', public_id: result.publicId, timestamp: result.timestamp,
      allowed_formats: 'jpg,png,webp', overwrite: 'false', backup: 'false', tags: 'rooms-team-1',
    }, 'test-secret'));
  });

  it('TEAM-18: a manager chat photo cannot be reused as a team photo', async () => {
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    const image = { assetId: 'a1', publicId: `chat/1/photo-14-${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}`, version: 1, format: 'jpg' };
    await expect(verifyChatPhoto(1, 14, image, env, 'team')).rejects.toMatchObject({ response: { fields: { 'image.publicId': 'Ảnh không thuộc hội thoại này' } } });
    expect(provider).not.toHaveBeenCalled();
  });

  it('CHAT-56: destroys by immutable asset ID and succeeds again if the asset is gone', async () => {
    const provider = vi.fn().mockResolvedValueOnce(cloudinaryResponse({ result: 'ok' }))
      .mockResolvedValueOnce(cloudinaryResponse({ result: 'not found' }));
    vi.stubGlobal('fetch', provider);
    await destroyAuthenticatedAsset('chat-asset-id', env, now);
    await destroyAuthenticatedAsset('chat-asset-id', env, now);
    expect(provider).toHaveBeenCalledTimes(2);
    const [url, options] = provider.mock.calls[0] as [string, { method: string; body: URLSearchParams }];
    expect(url).toBe('https://api.cloudinary.com/v1_1/rooms-demo/image/destroy');
    expect(options.method).toBe('POST');
    const timestamp = String(Math.floor(now.getTime() / 1_000));
    const signature = createHash('sha1')
      .update(`asset_id=chat-asset-id&invalidate=true&timestamp=${timestamp}&type=authenticatedtest-secret`)
      .digest('hex');
    expect(Object.fromEntries(options.body)).toEqual({
      asset_id: 'chat-asset-id', type: 'authenticated', invalidate: 'true', signature, timestamp, api_key: 'test-key',
    });
  });

  it('CHAT-56: does not report a successful delete when the provider returns an unknown result', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({ result: 'pending' })));
    await expect(destroyAuthenticatedAsset('chat-asset-id', env, now)).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});

const contract = { id: 42, buildingId: 7 };
const contractDb = (row: typeof contract | null = contract) => ({
  contract: { findUnique: vi.fn().mockResolvedValue(row) },
});
const privateImage = {
  assetId: 'contract-asset-id',
  publicId: 'contracts/7/42/contract-scan-fixture',
  version: 1730612345,
  format: 'pdf',
};
const privateMetadata = {
  asset_id: privateImage.assetId,
  public_id: privateImage.publicId,
  version: privateImage.version,
  format: 'pdf',
  resource_type: 'image',
  type: 'authenticated',
  asset_folder: 'contracts/7/42',
};

describe('BE-P3-04: private contract assets', () => {
  const now = new Date('2026-11-03T03:04:05.750Z');

  it.each([
    ['CONTRACT_SCAN', 'jpg,png,webp,pdf', 'contract-scan-', [7]],
    ['ID_PHOTO', 'jpg,png,webp', 'id-photo-', null],
  ] as const)('FILE-01 / D-37: signs authenticated fields and purpose for %s', async (purpose, formats, prefix, buildingIds) => {
    const db = contractDb();
    const signed = await signContractUpload(db as never, { buildingIds: buildingIds ? [...buildingIds] : null }, purpose, 42, env, now);
    const timestamp = Math.floor(now.getTime() / 1_000);
    expect(signed.publicId).toMatch(new RegExp('^' + prefix + '[a-f0-9-]{36}$'));
    const signature = createHash('sha1')
      .update(`allowed_formats=${formats}&folder=contracts/7/42&overwrite=false&public_id=${signed.publicId}&timestamp=${timestamp}&type=authenticatedtest-secret`)
      .digest('hex');
    expect(signed).toEqual({
      cloudName: 'rooms-demo', apiKey: 'test-key',
      uploadUrl: 'https://api.cloudinary.com/v1_1/rooms-demo/image/upload',
      folder: 'contracts/7/42', type: 'authenticated', allowedFormats: formats, timestamp, signature,
      publicId: signed.publicId, overwrite: false,
    });
    expect(db.contract.findUnique).toHaveBeenCalledWith({
      where: { id: 42 }, select: { id: true, buildingId: true },
    });
  });

  it('FILE-01 / SCOPE-02: enforces building scope and refuses a missing contract', async () => {
    await expect(signContractUpload(contractDb() as never, { buildingIds: [9] }, 'ID_PHOTO', 42, env, now))
      .rejects.toMatchObject({ status: 403, response: { message: 'OUT_OF_SCOPE' } });
    await expect(signContractUpload(contractDb(null) as never, { buildingIds: null }, 'CONTRACT_SCAN', 42, env, now))
      .rejects.toMatchObject({ status: 404, response: { message: 'NOT_FOUND' } });
  });

  it('FILE-01: missing Cloudinary configuration gives UPLOAD_NOT_CONFIGURED', async () => {
    const db = contractDb();
    await expect(signContractUpload(db as never, { buildingIds: null }, 'ID_PHOTO', 42, {}, now))
      .rejects.toMatchObject({ status: 503, response: { message: 'UPLOAD_NOT_CONFIGURED' } });
    expect(db.contract.findUnique).not.toHaveBeenCalled();
  });

  it('FILE-02 / CON-06: verifies an authenticated PDF by asset ID and returns the ID for storage', async () => {
    const fetchMock = vi.fn().mockResolvedValue(cloudinaryResponse(privateMetadata));
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyContractAsset(contractDb() as never, 42, 'CONTRACT_SCAN', privateImage, env))
      .resolves.toBe(privateImage.assetId);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://api.cloudinary.com/v1_1/rooms-demo/resources/contract-asset-id',
      expect.objectContaining({
        method: 'GET', headers: { authorization: 'Basic ' + Buffer.from('test-key:test-secret').toString('base64') },
      }),
    );
  });

  it.each([
    ['type', 'upload'], ['type', 'private'], ['resource_type', 'raw'],
    ['asset_id', 'wrong-id'], ['public_id', 'contracts/7/43/scan'],
    ['asset_folder', 'contracts/9/42'], ['version', 1730612346], ['format', 'png'],
  ])('FILE-02 / D-37: rejects mismatched private asset metadata %s=%s', async (field, value) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({ ...privateMetadata, [field]: value })));
    await expect(verifyContractAsset(contractDb() as never, 42, 'CONTRACT_SCAN', privateImage, env))
      .rejects.toMatchObject({ status: 400, response: { code: 'VALIDATION_FAILED' } });
  });

  it.each([
    ['ID_PHOTO', 'CONTRACT_SCAN', 'id-photo', 'contract-scan'],
    ['CONTRACT_SCAN', 'ID_PHOTO', 'contract-scan', 'id-photo'],
  ] as const)('CON-06 / CON-16: rejects an image uploaded for %s when verified as %s', async (_uploadedAs, requestedAs, uploadedPrefix, requestedPrefix) => {
    const upload = {
      ...privateImage, format: 'jpg', publicId: 'contracts/7/42/' + uploadedPrefix + '-fixture',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({
      ...privateMetadata, format: 'jpg', public_id: upload.publicId,
    })));
    await expect(verifyContractAsset(contractDb() as never, 42, requestedAs, upload, env))
      .rejects.toMatchObject({ status: 400, response: { code: 'VALIDATION_FAILED' } });
    const spoofed = { ...upload, publicId: 'contracts/7/42/' + requestedPrefix + '-fixture' };
    await expect(verifyContractAsset(contractDb() as never, 42, requestedAs, spoofed, env))
      .rejects.toMatchObject({ status: 400, response: { code: 'VALIDATION_FAILED' } });
  });

  it.each([
    ['CONTRACT_SCAN', { ...privateImage, publicId: 'contracts/7/43/scan' }, 'publicId'],
    ['CONTRACT_SCAN', { ...privateImage, publicId: 'contracts/7/42/extra/scan' }, 'publicId'],
    ['CONTRACT_SCAN', { ...privateImage, publicId: 'contracts/7/42/scan' }, 'publicId'],
    ['CONTRACT_SCAN', { ...privateImage, assetId: '..' }, 'assetId'],
    ['CONTRACT_SCAN', { ...privateImage, version: 0 }, 'version'],
    ['ID_PHOTO', privateImage, 'format'],
  ] as const)('FILE-02 / D-37: rejects invalid %s metadata before requesting Cloudinary (%j)', async (purpose, input, field) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyContractAsset(contractDb() as never, 42, purpose, input, env))
      .rejects.toMatchObject({ status: 400, response: { code: 'VALIDATION_FAILED', fields: { [field]: expect.any(String) } } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('CON-16 / D-37: signs the expiry and immutable asset ID in an inline download URL valid for at most 300 seconds', () => {
    const { url, expiresAt } = signedContractAssetUrl(privateImage.assetId, env, now);
    const parsed = new URL(url);
    const timestamp = Math.floor(now.getTime() / 1_000);
    const expiry = timestamp + 300;
    expect(parsed.origin + parsed.pathname).toBe('https://api.cloudinary.com/v1_1/rooms-demo/asset/download');
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      asset_id: privateImage.assetId,
      api_key: 'test-key',
      timestamp: String(timestamp),
      expires_at: String(expiry),
      signature: createHash('sha1')
        .update(`asset_id=contract-asset-id&expires_at=${expiry}&timestamp=${timestamp}test-secret`)
        .digest('hex'),
    });
    expect(expiresAt).toBe(new Date(expiry * 1_000).toISOString());
    expect(Date.parse(expiresAt) - now.getTime()).toBeLessThanOrEqual(300_000);
  });
});

describe('FILE-01 / SCOPE-02: signed room image upload', () => {
  // Prisma room lookup is the only outside edge; the real signer and scope checks run directly.
  const uploadEnv = { CLOUDINARY_URL: 'cloudinary://test-key:test-secret@rooms-demo' };
  const now = new Date('2026-11-03T03:04:05.000Z');
  const dto = { purpose: 'ROOM_IMAGE', roomId: 42 };
  const roomDb = (room: { id: number; buildingId: number; isActive: boolean } | null) => ({
    room: { findFirst: vi.fn().mockResolvedValue(room) },
  }) as never;

  it('FILE-01: fixes folder, allowed formats, incoming transformation, timestamp and signed upload URL without exposing the API secret', async () => {
    const result = await signRoomImageUpload(roomDb({ id: 42, buildingId: 7, isActive: true }), { buildingIds: [7] }, dto, uploadEnv, now);

    expect(result).toMatchObject({
      cloudName: 'rooms-demo',
      apiKey: 'test-key',
      uploadUrl: 'https://api.cloudinary.com/v1_1/rooms-demo/image/upload',
      timestamp: Math.floor(now.getTime() / 1000),
      folder: 'rooms/7/42',
      allowedFormats: 'jpg,png,webp',
      transformation: 'c_limit,w_1920,h_1920',
    });
    expect(result.signature).toBe(signParams({
      timestamp: result.timestamp,
      folder: 'rooms/7/42',
      allowed_formats: 'jpg,png,webp',
      transformation: 'c_limit,w_1920,h_1920',
    }, 'test-secret'));
    expect(JSON.stringify(result)).not.toContain('test-secret');
    expect(result).not.toHaveProperty('apiSecret');
  });

  it('FILE-01 / SCOPE-02: Boss can sign for an active room in any building', async () => {
    const result = await signRoomImageUpload(roomDb({ id: 42, buildingId: 7, isActive: true }), { buildingIds: null }, dto, uploadEnv, now);
    expect(result.folder).toBe('rooms/7/42');
  });

  it('FILE-01 / SCOPE-02: manager outside the room building receives 403 OUT_OF_SCOPE', async () => {
    try {
      await signRoomImageUpload(roomDb({ id: 42, buildingId: 7, isActive: true }), { buildingIds: [9] }, dto, uploadEnv, now);
      throw new Error('Expected out-of-scope room to reject');
    } catch (error) {
      expect((error as ForbiddenException).getStatus()).toBe(403);
      expect((error as ForbiddenException).getResponse()).toMatchObject({ message: 'OUT_OF_SCOPE' });
    }
  });

  it.each([
    ['missing room', null],
    ['inactive room', { id: 42, buildingId: 7, isActive: false }],
  ] as const)('FILE-01: %s returns 404 and cannot be signed', async (_label, room) => {
    await expect(signRoomImageUpload(roomDb(room), { buildingIds: null }, dto, uploadEnv, now)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('FILE-01: missing Cloudinary configuration returns 503 before querying the room', async () => {
    const db = roomDb({ id: 42, buildingId: 7, isActive: true }) as { room: { findFirst: ReturnType<typeof vi.fn> } };
    await expect(signRoomImageUpload(db as never, { buildingIds: [7] }, dto, {}, now)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(db.room.findFirst).not.toHaveBeenCalled();
  });
});

describe('FILE-02: Cloudinary asset metadata verification', () => {
  // The room lookup is an outside DB edge; Cloudinary is an outside HTTP edge. Both are stubbed, while verifyRoomImage runs directly.
  it('FILE-02: verifies immutable asset ID with Basic Auth and returns a BE-built URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(cloudinaryResponse(metadata));
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyRoomImage(dbForRoom(), 42, image, env)).resolves.toEqual({
      assetId: image.assetId,
      publicId: image.publicId,
      url: 'https://res.cloudinary.com/rooms-demo/image/upload/v1730612345/rooms/7/42/living-room.jpg',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [requestUrl, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestUrl).toBe('https://api.cloudinary.com/v1_1/rooms-demo/resources/asset-id-immutable-001');
    expect(request?.method).toBe('GET');
    expect(request?.headers).toEqual({ authorization: `Basic ${Buffer.from('test-key:test-secret').toString('base64')}` });
  });

  it.each([
    ['asset_id', 'another-asset-id'],
    ['public_id', 'rooms/7/42/renamed'],
    ['version', 1730612346],
    ['format', 'png'],
    ['resource_type', 'video'],
    ['type', 'private'],
  ])('FILE-02: rejects Cloudinary metadata mismatch in %s as VALIDATION_FAILED', async (field, actual) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({ ...metadata, [field]: actual })));
    try {
      await verifyRoomImage(dbForRoom(), 42, image, env);
      throw new Error('Expected metadata mismatch to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getStatus()).toBe(400);
      expect((error as BadRequestException).getResponse()).toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });

  it('FILE-02: rejects an unknown Cloudinary asset ID as VALIDATION_FAILED', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(cloudinaryResponse({ error: { message: 'not found' } }, 404)));
    await expect(verifyRoomImage(dbForRoom(), 42, image, env)).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED', fields: { assetId: expect.any(String) } },
      status: 400,
    });
  });

  it.each([
    ['missing assetId', { ...image, assetId: '' }, 'assetId'],
    ['publicId outside the room folder', { ...image, publicId: 'rooms/7/99/other' }, 'publicId'],
    ['path traversal', { ...image, publicId: 'rooms/7/42/../other' }, 'publicId'],
    ['GIF format', { ...image, format: 'gif' }, 'format'],
    ['SVG format', { ...image, format: 'svg' }, 'format'],
    ['zero version', { ...image, version: 0 }, 'version'],
  ])('FILE-02: rejects %s before contacting Cloudinary', async (_case, invalidInput, field) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyRoomImage(dbForRoom(), 42, invalidInput, env)).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED', fields: { [field]: expect.any(String) } },
      status: 400,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('FILE-02: reports missing Cloudinary configuration as UPLOAD_NOT_CONFIGURED without querying the room', async () => {
    const db = dbForRoom();
    await expect(verifyRoomImage(db, 42, image, {})).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(verifyRoomImage(db, 42, image, {})).rejects.toMatchObject({
      status: 503,
      response: { message: 'UPLOAD_NOT_CONFIGURED', statusCode: 503 },
    });
    expect((db as { room: { findFirst: ReturnType<typeof vi.fn> } }).room.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    ['5xx response', () => cloudinaryResponse({ error: { message: 'test-secret' } }, 503)],
    ['network timeout', () => { throw new Error('test-secret request failed'); }],
  ])('FILE-02: maps Cloudinary %s to generic INTERNAL_ERROR without exposing credentials', async (_case, respond) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(respond));
    try {
      await verifyRoomImage(dbForRoom(), 42, image, env);
      throw new Error('Expected Cloudinary failure to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(InternalServerErrorException);
      expect((error as InternalServerErrorException).getStatus()).toBe(500);
      const exposed = JSON.stringify((error as InternalServerErrorException).getResponse());
      expect(exposed).toContain('INTERNAL_ERROR');
      expect(exposed).not.toContain('test-key');
      expect(exposed).not.toContain('test-secret');
    }
  });
});
