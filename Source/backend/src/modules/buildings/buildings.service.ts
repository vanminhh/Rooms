import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Building, Prisma as PrismaTypes } from '@prisma/client';
import { AuditService } from '../audit/audit.service.js';
import { splitAmenities } from '../../common/catalog/catalog.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { pageParams, paginated } from '../../common/pagination.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { lockAdvisoryKey } from '../../common/prisma/advisory-lock.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { syncRoomPrices } from '../pricing/room-price-sync.js';
import { hashNestedRequest, runIdempotent } from '../pricing/pricing-idempotency.js';
import { destroyRoomImageByAssetId, verifyBuildingImage } from '../files/files.service.js';
import { assertBuildingPatchFields } from './building-write.guard.js';
import { createBuildingSetup } from './building-setup.js';
import type { BuildingSetupResult } from './building-setup.js';
import { assertAssignableManager } from './manager-assignment.js';
import type { BuildingDeletionPreview, BuildingView } from './buildings.types.js';
import type { BuildingsQueryDto, CreateBuildingDto, UpdateBuildingDto } from './dto/buildings.dto.js';
import { HANOI_WARD_NAMES } from './hanoi-wards.js';
import { LEGACY_ORIGIN_KEY, LEGACY_ORIGINS } from '../../common/building-deletion/legacy-layout.js';
import { buildingReplayExists } from '../pricing/deletion-replay.js';
import { BUILDING_CLEANUP_PREFIX, classifyBuildingTasks, deleteBuildingWithoutContracts } from './building-deletion.js';
import { deletedBuildingCodeKey } from '../../common/building-deletion/markers.js';

const STAFF_BUILDING_FIELDS = { floorCount: false, plannedRoomCount: false, internalNote: false } as const;
const BUILDING_INCLUDE = {
  _count: { select: { rooms: true } },
  manager: { select: { id: true, fullName: true, isActive: true } },
} satisfies PrismaTypes.BuildingInclude;

type BuildingRecord = PrismaTypes.BuildingGetPayload<{ include: typeof BUILDING_INCLUDE }>;

const PENDING_VIEWING_STATUSES = ['NEW', 'CONFIRMED'] as const;

function assertCurrentAddress(ward: string, district: string): void {
  const fields: Record<string, string> = {};
  if (!HANOI_WARD_NAMES.has(ward.trim())) fields.ward = 'Vui lòng chọn phường/xã hiện hành của Hà Nội.';
  if (district.trim()) fields.district = 'Địa chỉ mới không dùng quận/huyện.';
  if (Object.keys(fields).length) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields });
}

function isBuildingCodeUniqueError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const dbError = error as { code?: unknown; meta?: { target?: unknown } };
  if (dbError.code !== 'P2002') return false;
  const target = dbError.meta?.target;
  return target === 'buildings_code_key' || target === 'code' ||
    (Array.isArray(target) && (target.includes('buildings_code_key') || target.includes('code')));
}

function throwBuildingCodeConflict(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002' &&
      JSON.stringify((error as { meta?: { target?: unknown } }).meta?.target).includes('photo_asset_id')) {
    throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { photo: 'Ảnh đã được dùng cho tòa khác' } });
  }
  if (isBuildingCodeUniqueError(error)) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      // [ASSUMPTION] Vietnamese wording; the contract fixes the code and field.
      fields: { code: 'Mã tòa đã được sử dụng' },
    });
  }
  throw error;
}

@Injectable()
export class BuildingsService {
  private readonly logger = new Logger(BuildingsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser, query: BuildingsQueryDto) {
    const { page, limit, skip, take } = pageParams(query);
    const buildingScope = this.listScope(user, query);
    const activeFilter = user.role === 'BOSS' && query.includeInactive === true ? {} : { isActive: true };
    const where: Prisma.BuildingWhereInput = { ...buildingScope, ...activeFilter };
    const orderBy = this.orderBy(query.sort);

    const [rows, total] = await Promise.all([
      this.prisma.building.findMany({
        where,
        include: BUILDING_INCLUDE,
        omit: STAFF_BUILDING_FIELDS,
        orderBy,
        skip,
        take,
      }),
      this.prisma.building.count({ where }),
    ]);
    const pendingCounts = await this.pendingViewingCounts(rows.map((row) => row.id));
    return paginated(
      rows.map((row) => this.toView(row, pendingCounts.get(row.id) ?? 0)),
      page,
      limit,
      total,
    );
  }

  // BLD-13: this preview contains counts only; deletion must recheck under locks.
  async deletionPreview(user: AuthUser, id: number): Promise<BuildingDeletionPreview> {
    if (user.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
    return this.prisma.$transaction(async tx => {
      const building = await tx.building.findUnique({ where: { id }, select: { isActive: true, photoAssetId: true } });
      if (!building) throw new NotFoundException(ErrorCode.NOT_FOUND);
      const [contracts, rooms, viewings, publicInquiries, tasks, announcements, meterReadings, chatConversations, roomImages,
        roomPrices, ratePlans, services, overrides, meterPhotos, chatPhotos] = await Promise.all([
        tx.contract.count({ where: { buildingId: id } }),
        tx.room.count({ where: { buildingId: id } }),
        tx.viewing.count({ where: { room: { buildingId: id } } }),
        tx.publicInquiry.count({ where: { buildingId: id } }),
        tx.task.count({ where: { buildingId: id } }),
        tx.announcement.count({ where: { buildingId: id } }),
        tx.meterReading.count({ where: { room: { buildingId: id } } }),
        tx.chatConversation.count({ where: { buildingId: id } }),
        tx.roomImage.count({ where: { room: { buildingId: id } } }),
        tx.roomPrice.count({ where: { room: { buildingId: id } } }),
        tx.ratePlan.count({ where: { buildingId: id } }),
        tx.service.count({ where: { buildingId: id } }),
        tx.buildingSetting.count({ where: { buildingId: id, key: { in: ['bank_account', 'contract_template', 'default_contact'] } } }),
        tx.meterReading.count({ where: { room: { buildingId: id }, photoUrl: { not: null } } }),
        tx.chatMessage.count({ where: { conversation: { buildingId: id }, imageAssetId: { not: null } } }),
      ]);
      const inquiryRows = await tx.publicInquiry.findMany({ where: { buildingId: id }, select: { id: true, taskId: true } });
      const taskImpact = await classifyBuildingTasks(tx, id, inquiryRows);
      return { hasContractHistory: contracts > 0, isActive: building.isActive,
        counts: { rooms, viewings, publicInquiries, tasks, announcements, meterReadings, chatConversations, roomImages,
          roomPrices, ratePlans, services, overrides, meterPhotos, chatPhotos, exteriorPhotos: building.photoAssetId ? 1 : 0,
          privateTasks: taskImpact.privateTasks, inquiryTasksToStop: taskImpact.stopIds.length,
          survivingTasksToDetach: taskImpact.survivingTasksToDetach } };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async delete(user: AuthUser, id: number, ip?: string) {
    return deleteBuildingWithoutContracts(this.prisma, user, id, ip);
  }

  async deletionCleanups(user: AuthUser) {
    if (user.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
    const rows = await this.prisma.setting.findMany({ where: { key: { startsWith: BUILDING_CLEANUP_PREFIX } },
      select: { value: true }, orderBy: { updatedAt: 'desc' } });
    return rows.flatMap(({ value }) => {
      if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.buildingId !== 'number' ||
          typeof value.code !== 'string' || typeof value.recheckAfter !== 'string' || !Array.isArray(value.meterPhotos)) return [];
      return [{ buildingId: value.buildingId, code: value.code, recheckAfter: value.recheckAfter,
        meterPhotoCount: value.meterPhotos.length + (Array.isArray(value.meterAssets) ? value.meterAssets.length : 0) }];
    });
  }

  async create(user: AuthUser, dto: CreateBuildingDto, ip?: string, idempotencyKey?: string): Promise<BuildingView & { setup?: BuildingSetupResult }> {
    if (user.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
    const managerId = dto.managerId ?? null;
    try {
      return await this.prisma.$transaction(tx => runIdempotent(tx,
        { actorId: user.id, route: 'POST /buildings', key: idempotencyKey, statusCode: 201,
          replayExists: value => buildingReplayExists(tx, value) },
        hashNestedRequest(dto), async () => {
      assertCurrentAddress(dto.ward, dto.district ?? '');
      if (dto.isActive === false && managerId !== null) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      if (managerId !== null) await assertAssignableManager(tx, managerId);
      const photo = dto.photo ? await this.lockAndVerifyPhoto(tx, dto.photo) : null;
      const building = await tx.building.create({
        data: {
          code: dto.code.toUpperCase(),
          isActive: dto.isActive,
          name: dto.name,
          address: dto.address,
          district: dto.district?.trim() ?? '',
          ward: dto.ward.trim(),
          waterMode: dto.waterMode,
          dueDays: dto.dueDays ?? 5,
          managerId,
          amenities: splitAmenities(dto.amenities).codes as Prisma.InputJsonValue,
          description: dto.description ?? null,
          floorCount: dto.floorCount,
          plannedRoomCount: dto.plannedRoomCount,
          internalNote: dto.internalNote?.trim() || null,
          latitude: dto.latitude === undefined ? undefined : new Prisma.Decimal(dto.latitude),
          longitude: dto.longitude === undefined ? undefined : new Prisma.Decimal(dto.longitude),
          photoUrl: photo?.url, photoPublicId: photo?.publicId, photoAssetId: photo?.assetId,
        },
        include: BUILDING_INCLUDE,
        omit: STAFF_BUILDING_FIELDS,
      });
      // A reused historic code must never attach the old building's model or sample rooms.
      if (LEGACY_ORIGINS.includes(building.code as typeof LEGACY_ORIGINS[number])) {
        await tx.buildingSetting.create({ data: { buildingId: building.id, key: LEGACY_ORIGIN_KEY, value: 'none' } });
      }
      if (managerId !== null) {
        await this.audit.log(
          user.id,
          'building.manager_change',
          'building',
          building.id,
          { managerId: null },
          { managerId },
          ip,
          tx,
        );
      }
      const setup = dto.services !== undefined || dto.utilityRates !== undefined || dto.settingOverrides !== undefined
        ? await createBuildingSetup(tx, user, building.id, dto, ip) : undefined;
      // No viewing can reference a just-created building inside this transaction.
      return { ...this.toView(building, 0), ...(setup ? { setup } : {}) };
      }));
    } catch (error) {
      throwBuildingCodeConflict(error);
    }
  }

  async update(
    user: AuthUser,
    id: number,
    dto: UpdateBuildingDto,
    ip?: string,
  ): Promise<BuildingView> {
    if (user.role === 'MANAGER') assertBuildingPatchFields(user, dto);
    if (user.role !== 'BOSS' && user.role !== 'MANAGER') {
      throw new ForbiddenException(ErrorCode.FORBIDDEN);
    }
    if ((dto.latitude === undefined) !== (dto.longitude === undefined)) {
      throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: {
        [dto.latitude === undefined ? 'latitude' : 'longitude']: 'Cần chọn cả vĩ độ và kinh độ',
      } });
    }

    let row: BuildingRecord;
    let oldPhoto: string | null = null;
    try {
      row = await this.prisma.$transaction(async (tx) => {
      const photo = dto.photo ? await this.lockAndVerifyPhoto(tx, dto.photo) : null;
      if (dto.managerId !== undefined || dto.isActive !== undefined || dto.code !== undefined) await lockViewingMapping(tx, true);
      await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM buildings WHERE id = ${id} FOR UPDATE`;
      const current = await tx.building.findUnique({
        where: { id },
        include: BUILDING_INCLUDE,
        omit: STAFF_BUILDING_FIELDS,
      });
      if (!current) {
        if (user.role === 'MANAGER') throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
        throw new NotFoundException(ErrorCode.NOT_FOUND);
      }
      this.assertBuildingScope(user, current);
      const previousManagerId = current.managerId;
      if (dto.expectedUpdatedAt !== undefined && new Date(dto.expectedUpdatedAt).getTime() !== current.updatedAt.getTime()) {
        throw new ConflictException({ code: ErrorCode.CONFLICT_STATE, fields: {
          version: 'Thông tin tòa đã thay đổi. Vui lòng tải lại trước khi lưu.',
        } });
      }

      // BLD-12: a changed address must be accompanied by a newly confirmed point.
      const addressChanged = (dto.address !== undefined && dto.address.trim() !== current.address.trim()) ||
        (dto.ward !== undefined && dto.ward.trim() !== current.ward.trim()) ||
        (dto.district !== undefined && dto.district.trim() !== current.district.trim());
      if (addressChanged && (dto.latitude === undefined || dto.longitude === undefined)) {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: {
          latitude: 'Vui lòng xác nhận lại vị trí tòa trên bản đồ.',
          longitude: 'Vui lòng xác nhận lại vị trí tòa trên bản đồ.',
        } });
      }
      if (addressChanged) assertCurrentAddress(dto.ward ?? current.ward, dto.district ?? current.district);

      const finalIsActive = dto.isActive ?? current.isActive;
      if (!finalIsActive && dto.managerId !== undefined && dto.managerId !== null) {
        throw new ConflictException(ErrorCode.CONFLICT_STATE);
      }

      if (dto.managerId !== undefined && dto.managerId !== null && dto.managerId !== current.managerId) {
        await assertAssignableManager(tx, dto.managerId, id);
      }

      const statusChanged = finalIsActive !== current.isActive;
      if (dto.code !== undefined && dto.code.toUpperCase() !== current.code) {
        const key = deletedBuildingCodeKey(current.code);
        await tx.setting.upsert({ where: { key }, create: { key, value: true }, update: { value: true } });
      }
      if (dto.code !== undefined && dto.code.toUpperCase() !== current.code &&
          (LEGACY_ORIGINS.includes(current.code as typeof LEGACY_ORIGINS[number]) ||
           LEGACY_ORIGINS.includes(dto.code.toUpperCase() as typeof LEGACY_ORIGINS[number]))) {
        // Create only when absent: once recorded, origin survives subsequent code changes.
        await tx.buildingSetting.upsert({
          where: { buildingId_key: { buildingId: id, key: LEGACY_ORIGIN_KEY } },
          create: { buildingId: id, key: LEGACY_ORIGIN_KEY,
            value: LEGACY_ORIGINS.includes(current.code as typeof LEGACY_ORIGINS[number]) ? current.code : 'none' },
          update: {},
        });
      }
      if (statusChanged) {
        const openContractCount = await tx.contract.count({
          where: { buildingId: id, status: { in: ['HOLD', 'ACTIVE'] } },
        });
        if (openContractCount > 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      }

      const data: Prisma.BuildingUncheckedUpdateInput = {};
      if (dto.code !== undefined) data.code = dto.code.toUpperCase();
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.address !== undefined) data.address = dto.address;
      if (dto.district !== undefined) data.district = dto.district.trim();
      if (dto.ward !== undefined) data.ward = dto.ward.trim();
      if (dto.waterMode !== undefined) data.waterMode = dto.waterMode;
      if (dto.dueDays !== undefined) data.dueDays = dto.dueDays;
      if (dto.managerId !== undefined) data.managerId = dto.managerId;
      if (dto.amenities !== undefined || dto.legacyAmenities !== undefined) {
        // BLD-08: saving codes keeps the old free text; only the explicit `legacyAmenities: []` removes it. Same transaction as the read.
        const stored = splitAmenities(current.amenities);
        const codes = dto.amenities !== undefined ? splitAmenities(dto.amenities).codes : stored.codes;
        const legacy = dto.legacyAmenities !== undefined ? [] : stored.legacy;
        data.amenities = [...codes, ...legacy] as Prisma.InputJsonValue;
      }
      if (dto.description !== undefined) data.description = dto.description;
      if (dto.floorCount !== undefined) data.floorCount = dto.floorCount;
      if (dto.plannedRoomCount !== undefined) data.plannedRoomCount = dto.plannedRoomCount;
      if (dto.internalNote !== undefined) data.internalNote = dto.internalNote?.trim() || null;
      if (dto.latitude !== undefined && dto.longitude !== undefined) {
        data.latitude = new Prisma.Decimal(dto.latitude); data.longitude = new Prisma.Decimal(dto.longitude);
      }
      if (dto.photo !== undefined) {
        data.photoUrl = photo?.url ?? null; data.photoPublicId = photo?.publicId ?? null; data.photoAssetId = photo?.assetId ?? null;
        if (current.photoAssetId && current.photoAssetId !== photo?.assetId) oldPhoto = current.photoAssetId;
      }
      if (statusChanged) data.isActive = finalIsActive;
      if (!finalIsActive) data.managerId = null;

      if (Object.keys(data).length === 0) return current;

      let updated: BuildingRecord;
      if (statusChanged) {
        const result = await tx.building.updateMany({
          where: { id, isActive: current.isActive },
          data,
        });
        if (result.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        // Q-P5-5 A: unlocking the building applies current approved prices to every active room of it, in this transaction.
        if (finalIsActive) {
          const rooms = await tx.room.findMany({ where: { buildingId: id, isActive: true }, select: { id: true } });
          await syncRoomPrices(tx, rooms.map((room) => room.id));
        }
        updated = (await tx.building.findUnique({
          where: { id },
          include: BUILDING_INCLUDE,
          omit: STAFF_BUILDING_FIELDS,
        }))!;
      } else {
        updated = await tx.building.update({
          where: { id },
          data,
          include: BUILDING_INCLUDE,
          omit: STAFF_BUILDING_FIELDS,
        });
      }
      if (updated.managerId !== previousManagerId) {
        await this.audit.log(
          user.id,
          'building.manager_change',
          'building',
          id,
          { managerId: previousManagerId },
          { managerId: updated.managerId },
          ip,
          tx,
        );
      }
      if (statusChanged) {
        await this.audit.log(user.id, finalIsActive ? 'building.restore' : 'building.archive', 'building', id,
          { isActive: current.isActive }, { isActive: finalIsActive }, ip, tx);
      }
        return updated;
      });
    } catch (error) {
      throwBuildingCodeConflict(error);
    }

    if (oldPhoto) await this.destroyUnusedPhoto(oldPhoto);
    const count = await this.pendingViewingCounts([row.id]);
    return this.toView(row, count.get(row.id) ?? 0);
  }

  private async lockAndVerifyPhoto(tx: Prisma.TransactionClient, photo: NonNullable<CreateBuildingDto['photo']>) {
    await lockAdvisoryKey(tx, 'rooms.building.photo', photo.assetId);
    return verifyBuildingImage(photo);
  }

  private async destroyUnusedPhoto(assetId: string) {
    try {
      await this.prisma.$transaction(async tx => {
        await lockAdvisoryKey(tx, 'rooms.building.photo', assetId);
        if (!await tx.building.findUnique({ where: { photoAssetId: assetId }, select: { id: true } })) {
          await destroyRoomImageByAssetId(assetId);
        }
      });
    } catch { this.logger.error('Cloudinary building image deletion failed'); }
  }

  private listScope(user: AuthUser, query: BuildingsQueryDto): Prisma.BuildingWhereInput {
    if (user.role === 'BOSS') {
      return query.buildingId !== undefined ? { id: query.buildingId } : {};
    }
    if (query.includeInactive === true) throw new ForbiddenException(ErrorCode.FORBIDDEN);
    const allowed = user.buildingIds ?? [];
    if (query.buildingId !== undefined) {
      if (!allowed.includes(query.buildingId)) throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
      return { id: query.buildingId, managerId: user.id, isActive: true };
    }
    return { id: { in: allowed }, managerId: user.id, isActive: true };
  }

  private assertBuildingScope(user: AuthUser, building: Building): void {
    if (user.role === 'MANAGER' && (building.managerId !== user.id || !building.isActive)) {
      throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
    }
  }

  private orderBy(sort: BuildingsQueryDto['sort']): Prisma.BuildingOrderByWithRelationInput {
    switch (sort) {
      case '-createdAt':
        return { createdAt: 'desc' };
      case 'createdAt':
        return { createdAt: 'asc' };
      case '-code':
        return { code: 'desc' };
      case 'name':
        return { name: 'asc' };
      case '-name':
        return { name: 'desc' };
      case 'code':
      default:
        return { code: 'asc' };
    }
  }

  private async pendingViewingCounts(buildingIds: number[]): Promise<Map<number, number>> {
    if (buildingIds.length === 0) return new Map();
    const rows = await this.prisma.viewing.findMany({
      where: {
        status: { in: [...PENDING_VIEWING_STATUSES] },
        room: { buildingId: { in: buildingIds } },
      },
      select: { room: { select: { buildingId: true } } },
    });
    const counts = new Map<number, number>();
    for (const row of rows) {
      const buildingId = row.room.buildingId;
      counts.set(buildingId, (counts.get(buildingId) ?? 0) + 1);
    }
    return counts;
  }

  private toView(building: BuildingRecord, pendingViewingCount: number): BuildingView {
    const { codes: amenities, legacy: legacyAmenities } = splitAmenities(building.amenities);
    return {
      id: building.id,
      code: building.code,
      name: building.name,
      address: building.address,
      district: building.district,
      ward: building.ward,
      waterMode: building.waterMode,
      dueDays: building.dueDays,
      managerId: building.managerId,
      manager: building.manager,
      amenities,
      legacyAmenities,
      description: building.description,
      floorCount: building.floorCount,
      plannedRoomCount: building.plannedRoomCount,
      internalNote: building.internalNote,
      latitude: building.latitude == null ? null : Number(building.latitude),
      longitude: building.longitude == null ? null : Number(building.longitude),
      photoUrl: building.photoUrl ?? null,
      roomCount: building._count?.rooms,
      isActive: building.isActive,
      pendingViewingCount,
      createdAt: building.createdAt.toISOString(),
      updatedAt: building.updatedAt.toISOString(),
    };
  }
}
