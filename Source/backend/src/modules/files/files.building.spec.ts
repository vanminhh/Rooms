import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { signParams } from './cloudinary.js';
import { SignUploadDto } from './dto/sign.dto.js';
import { signBuildingImageUpload, verifyBuildingImage } from './files.service.js';

const env = { CLOUDINARY_URL: 'cloudinary://test-key:test-secret@rooms-test' };
const image = { assetId: 'asset-1', publicId: 'buildings/facade', version: 123, format: 'webp' };
const metadata = { asset_id: image.assetId, public_id: image.publicId, asset_folder: 'buildings', version: image.version,
  format: image.format, resource_type: 'image', type: 'upload' };

describe('BLD-12 / FILE-01/02 building exterior', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('FILE-01: Boss signs the fixed building folder without a building id', async () => {
    const dto = plainToInstance(SignUploadDto, { purpose: 'BUILDING_IMAGE' });
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
    const signed = signBuildingImageUpload({ role: 'BOSS' }, env, new Date('2026-12-12T00:00:00Z'));
    expect(signed).toMatchObject({ folder: 'buildings', allowedFormats: 'jpg,png,webp', transformation: 'c_limit,w_1920,h_1920' });
    expect(signed.signature).toBe(signParams({ timestamp: signed.timestamp, folder: signed.folder,
      allowed_formats: signed.allowedFormats, transformation: signed.transformation }, 'test-secret'));
  });

  it('FILE-01: rejects another role, missing configuration and irrelevant ids', async () => {
    expect(() => signBuildingImageUpload({ role: 'MANAGER' }, env)).toThrow('FORBIDDEN');
    expect(() => signBuildingImageUpload({ role: 'BOSS' }, {})).toThrow('UPLOAD_NOT_CONFIGURED');
    const dto = plainToInstance(SignUploadDto, { purpose: 'BUILDING_IMAGE', roomId: 4, contractId: 5 });
    expect((await validate(dto)).map(item => item.property)).toEqual(expect.arrayContaining(['roomId', 'contractId']));
  });

  it('FILE-02: verifies the immutable asset and builds the Cloudinary URL server-side', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(metadata), { status: 200 })));
    await expect(verifyBuildingImage(image, env)).resolves.toEqual({ assetId: 'asset-1', publicId: 'buildings/facade',
      url: 'https://res.cloudinary.com/rooms-test/image/upload/v123/buildings/facade.webp' });
  });

  it('FILE-02: rejects an asset in another folder or with mismatched metadata', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ...metadata, asset_folder: 'rooms/1/2' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(verifyBuildingImage(image, env)).rejects.toMatchObject({ status: 400, response: {
      code: 'VALIDATION_FAILED', fields: { publicId: 'Ảnh không thuộc thư mục ảnh tòa' },
    } });
    await expect(verifyBuildingImage({ ...image, publicId: 'rooms/1/2/facade' }, env)).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
