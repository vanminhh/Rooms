import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { destroyDeletedMeterPhoto, listDeletedMeterPhotoAssets, listDeletedRoomPhotoAssets } from './files.service.js';

const env = { CLOUDINARY_URL: 'cloudinary://test-key:test-secret@test-cloud' };
const url = 'https://res.cloudinary.com/test-cloud/image/upload/v1700000000/meters/10/100/photo.jpg';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const database = (referenced = false) => ({ meterReading: { findFirst: vi.fn(async () => referenced ? { id: 5 } : null) } }) as unknown as Pick<PrismaClient, 'meterReading'>;

afterEach(() => vi.unstubAllGlobals());

describe('BLD-13/D-71 Cloudinary cleanup boundaries', () => {
  it('paginates only assets in the deleted room folder', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({ resources: [{ asset_id: 'a1', public_id: 'rooms/10/100/a' }], next_cursor: 'page-2' }))
      .mockResolvedValueOnce(json({ resources: [{ asset_id: 'a2', public_id: 'rooms/10/100/b' }] }));
    vi.stubGlobal('fetch', fetch);
    await expect(listDeletedRoomPhotoAssets(10, 100, env)).resolves.toEqual(['a1', 'a2']);
    const second = new URL(String(fetch.mock.calls[1][0]));
    expect(second.searchParams.get('prefix')).toBe('rooms/10/100/');
    expect(second.searchParams.get('next_cursor')).toBe('page-2');
  });

  it.each(['rooms/10/101/other', 'rooms/10/100/nested/other'])('refuses a provider response outside the exact room folder: %s', async publicId => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ resources: [{ asset_id: 'a1', public_id: publicId }] })));
    await expect(listDeletedRoomPhotoAssets(10, 100, env)).rejects.toBeDefined();
  });

  it('inventories late meter uploads only under the deleted meter folder', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ resources: [{ asset_id: 'm1', public_id: 'meters/10/100/new' }] }));
    vi.stubGlobal('fetch', fetch);
    await expect(listDeletedMeterPhotoAssets(10, 100, env)).resolves.toEqual([{ assetId: 'm1', publicId: 'meters/10/100/new' }]);
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('prefix')).toBe('meters/10/100/');
  });

  it('destroys a versioned meter photo only after verifying cloud metadata and checking for references', async () => {
    const db = database();
    const fetch = vi.fn().mockResolvedValueOnce(json({ public_id: 'meters/10/100/photo', asset_id: 'm1',
      version: 1700000000, format: 'jpg', resource_type: 'image', type: 'upload' }))
      .mockResolvedValueOnce(json({ result: 'ok' }));
    vi.stubGlobal('fetch', fetch);
    await expect(destroyDeletedMeterPhoto(db, 10, 100, url, env)).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    const body = fetch.mock.calls[1][1].body as URLSearchParams;
    expect(body.get('asset_id')).toBe('m1');
  });

  it('leaves a missing version, mismatched metadata, or referenced asset pending', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ public_id: 'meters/10/100/photo', asset_id: 'm1',
      version: 1700000001, format: 'jpg', resource_type: 'image', type: 'upload' }));
    vi.stubGlobal('fetch', fetch);
    await expect(destroyDeletedMeterPhoto(database(), 10, 100, url.replace('/v1700000000', ''), env)).resolves.toBe(false);
    await expect(destroyDeletedMeterPhoto(database(true), 10, 100, url, env)).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await expect(destroyDeletedMeterPhoto(database(), 10, 100, url, env)).resolves.toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('accepts an already-missing asset and retries provider errors', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({}, 404)).mockResolvedValueOnce(json({}, 503));
    vi.stubGlobal('fetch', fetch);
    await expect(destroyDeletedMeterPhoto(database(), 10, 100, url, env)).resolves.toBe(true);
    await expect(destroyDeletedMeterPhoto(database(), 10, 100, url, env)).rejects.toBeDefined();
  });
});
