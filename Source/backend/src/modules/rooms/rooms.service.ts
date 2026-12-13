import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Prisma as PrismaTypes, Room, RoomTypeLabel } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ErrorCode } from '../../common/errors/error-code.js';
import { validationExceptionFactory } from '../../common/errors/validation.js';
import { pageParams, paginated } from '../../common/pagination.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { compareDates, formatDateOnly, parseDateOnly, todayHanoi } from '../../common/date/today.js';
import { assertOccupantCapacity } from '../../common/rooms/occupant-capacity.js';
import { publicRoomWhere } from '../../common/rooms/public-room.js';
import type {
  AddRoomImageDto,
  BulkCreateRoomsDto,
  CreateRoomDto,
  OrderRoomImagesDto,
  RoomsQueryDto,
  UpdateRoomDto,
} from './dto/rooms.dto.js';
import { BULK_ROWS_MAX, BulkRoomRowDto } from './dto/rooms.dto.js';
import { destroyRoomImageByAssetId, verifyRoomImage } from '../files/files.service.js';
import { approveNewRoomPricesInTx } from '../pricing/new-room-prices.js';
import { hashNestedRequest, runIdempotent } from '../pricing/pricing-idempotency.js';
import { roomBulkReplayExists } from '../pricing/deletion-replay.js';
import { syncRoomPrices } from '../pricing/room-price-sync.js';
import { deriveRoomStatus } from './room-status.js';
import type { RoomGridItem, RoomImageView, RoomStatus, RoomView } from './rooms.types.js';

// Preserve historical bedroom counts for shared links and legacy clients.
function typeChanges(dto: Pick<CreateRoomDto, 'roomType' | 'roomTypes'>, current?: Pick<Room, 'roomType'>) {
  const single = dto.roomType;
  const previous = single === 'ONE_BEDROOM' || single === 'TWO_BEDROOM' ? single : current?.roomType;
  const bedroomCount = previous === 'ONE_BEDROOM' || previous === 'TWO_BEDROOM' ? previous : null;
  if (dto.roomTypes !== undefined) {
    const roomType = bedroomCount ?? dto.roomTypes.find(label => label === 'STUDIO' || label === 'LOFT') ?? null;
    return { roomTypes: dto.roomTypes, roomType };
  }
  // The old edit form resends its current selection when changing unrelated fields.
  if (single === undefined || (current && single === current.roomType)) return {};
  if (single === 'ONE_BEDROOM' || single === 'TWO_BEDROOM') {
    return { roomType: single, roomTypes: ['APARTMENT'] satisfies RoomTypeLabel[] };
  }
  if (single === 'HOUSING' || single === 'APARTMENT') return { roomTypes: [single], roomType: bedroomCount };
  const roomTypes: RoomTypeLabel[] = single === null ? [] : [single, 'HOUSING'];
  return { roomType: single, roomTypes };
}

const ROOM_INCLUDE = {
  images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
  contracts: { select: { status: true } },
} satisfies PrismaTypes.RoomInclude;
type RoomRecord = PrismaTypes.RoomGetPayload<{ include: typeof ROOM_INCLUDE }>;
const ROOM_GRID_INCLUDE = {
  // Only HOLD/ACTIVE decide the status (deriveRoomStatus) and carry the current renter shown on the card.
  contracts: {
    where: { status: { in: ['HOLD', 'ACTIVE'] } },
    select: {
      id: true,
      status: true,
      occupants: { select: { fullName: true, phone: true, isSigner: true, moveOutDate: true } },
    },
  },
  prices: {
    where: { status: 'PENDING' },
    select: { id: true, price: true, effectiveFrom: true },
    take: 1,
  },
  images: { select: { url: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1 },
  _count: { select: { images: true } },
} satisfies PrismaTypes.RoomInclude;
type RoomGridRecord = PrismaTypes.RoomGetPayload<{ include: typeof ROOM_GRID_INCLUDE }>;
const PENDING_VIEWING_STATUSES = ['NEW', 'CONFIRMED'] as const;

function isRoomCodeUniqueError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const dbError = error as { code?: unknown; meta?: { target?: unknown } };
  if (dbError.code !== 'P2002') return false;
  const target = dbError.meta?.target;
  return target === 'rooms_building_id_code_key' || target === 'code'
    || (Array.isArray(target) && (target.includes('buildingId') || target.includes('code')));
}

function isRoomImageAssetUniqueError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const dbError = error as { code?: unknown; meta?: { target?: unknown } };
  if (dbError.code !== 'P2002') return false;
  const target = dbError.meta?.target;
  return target === 'room_images_asset_id_key' || target === 'asset_id'
    || target === 'assetId' || (Array.isArray(target) && target.some((field) => field === 'assetId' || field === 'asset_id'));
}

@Injectable()
export class RoomsService {
  private readonly logger = new Logger(RoomsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async addImage(user: AuthUser, roomId: number, dto: AddRoomImageDto): Promise<RoomImageView> {
    this.assertStaff(user);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;
        const room = await tx.room.findUnique({ where: { id: roomId }, select: { id: true, buildingId: true } });
        if (!room) throw new NotFoundException(ErrorCode.NOT_FOUND);
        this.assertRoomScope(user, room);

        const verified = await verifyRoomImage(tx, roomId, dto);
        const roomImages = await tx.roomImage.findMany({
          where: { roomId },
          select: { publicId: true, sortOrder: true },
        });
        if (roomImages.some((image) => image.publicId === verified.publicId)) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_FAILED,
            fields: { publicId: 'Ảnh đã được thêm vào phòng này' },
          });
        }

        const imageCount = await tx.roomImage.count({ where: { roomId } });
        if (imageCount >= 10) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        const nextSortOrder = roomImages.reduce((latest, image) => Math.max(latest, image.sortOrder), -1) + 1;
        const image = await tx.roomImage.create({
          data: {
            roomId,
            assetId: verified.assetId,
            publicId: verified.publicId,
            url: verified.url,
            sortOrder: nextSortOrder,
          },
        });
        return this.toImageView(image);
      });
    } catch (error) {
      if (isRoomImageAssetUniqueError(error)) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED,
          fields: { assetId: 'Ảnh Cloudinary đã được gắn vào phòng' },
        });
      }
      throw error;
    }
  }

  async reorderImages(user: AuthUser, roomId: number, dto: OrderRoomImagesDto): Promise<RoomImageView[]> {
    this.assertStaff(user);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;
      const room = await tx.room.findUnique({ where: { id: roomId }, select: { id: true, buildingId: true } });
      if (!room) throw new NotFoundException(ErrorCode.NOT_FOUND);
      this.assertRoomScope(user, room);

      const images = await tx.roomImage.findMany({
        where: { roomId },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
      const requested = dto.imageIds ?? [];
      const unique = new Set(requested);
      if (unique.size !== requested.length || unique.size !== images.length
        || images.some((image) => !unique.has(image.id))) {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED });
      }

      const byId = new Map(images.map((image) => [image.id, image]));
      const ordered: RoomImageView[] = [];
      for (const [sortOrder, id] of requested.entries()) {
        await tx.roomImage.update({ where: { id }, data: { sortOrder } });
        const image = byId.get(id);
        if (image) ordered.push(this.toImageView({ ...image, sortOrder }));
      }
      return ordered;
    });
  }

  async deleteImage(user: AuthUser, roomId: number, imageId: number): Promise<void> {
    this.assertStaff(user);
    const image = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;
      const room = await tx.room.findUnique({ where: { id: roomId }, select: { id: true, buildingId: true } });
      if (!room) throw new NotFoundException(ErrorCode.NOT_FOUND);
      this.assertRoomScope(user, room);
      const image = await tx.roomImage.findFirst({
        where: { id: imageId, roomId },
        select: { assetId: true },
      });
      if (!image) throw new NotFoundException(ErrorCode.NOT_FOUND);
      await tx.roomImage.delete({ where: { id: imageId } });
      return { assetId: image.assetId };
    });
    await this.destroyCloudinaryImage(image.assetId);
  }

  private async destroyCloudinaryImage(assetId: string): Promise<void> {
    try {
      await destroyRoomImageByAssetId(assetId);
    } catch {
      this.logger.error('Cloudinary image deletion failed');
    }
  }

  private toImageView(image: { id: number; roomId: number; publicId: string; url: string; sortOrder: number }): RoomImageView {
    return { id: image.id, roomId: image.roomId, publicId: image.publicId, url: image.url, sortOrder: image.sortOrder };
  }

  async list(user: AuthUser, query: RoomsQueryDto) {
    this.assertStaff(user);
    const { page, limit, skip, take } = pageParams(query);
    if (user.role === 'MANAGER' && query.buildingId !== undefined && !(user.buildingIds ?? []).includes(query.buildingId)) {
      throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
    }
    const buildingScope: Prisma.RoomWhereInput = user.role === 'BOSS'
      ? (query.buildingId === undefined ? {} : { buildingId: query.buildingId })
      : { buildingId: query.buildingId ?? { in: user.buildingIds ?? [] } };
    const where: Prisma.RoomWhereInput = {
      ...buildingScope,
      ...(user.role === 'MANAGER' ? { building: { isActive: true } } : {}),
      ...(user.role === 'BOSS' && query.includeInactive !== true ? { building: { isActive: true } } : {}),
      ...(query.includeInactive !== true ? { isActive: true } : {}),
    };
    const orderBy = this.orderBy(query.sort);
    const today = todayHanoi();
    const [rows, total] = await Promise.all([
      this.prisma.room.findMany({ where, include: { ...ROOM_GRID_INCLUDE,
        building: query.forContract ? { select: { name: true, code: true, isActive: true } } : false,
      }, orderBy, skip, take }),
      this.prisma.room.count({ where }),
    ]);
    const items = rows.map(row => this.toGridItem(row, today));
    if (!query.forContract || !items.length) return paginated(items, page, limit, total);
    const eligible = await this.prisma.room.findMany({
      where: { AND: [where, publicRoomWhere(today)], id: { in: items.map(room => room.id) } },
      select: { id: true },
    });
    const ids = new Set(eligible.map(room => room.id));
    return paginated(items.map((room, index) => ({
      ...room, building: rows[index].building, contractEligible: ids.has(room.id),
    })), page, limit, total);
  }

  async get(user: AuthUser, id: number): Promise<RoomView> {
    this.assertStaff(user);
    const room = await this.prisma.room.findUnique({ where: { id }, include: ROOM_INCLUDE, omit: { internalNote: false } });
    if (!room) throw new NotFoundException(ErrorCode.NOT_FOUND);
    this.assertRoomScope(user, room);
    const view = this.toView(room);
    view.pendingViewingCount = await this.prisma.viewing.count({
      where: { roomId: id, status: { in: [...PENDING_VIEWING_STATUSES] } },
    });
    return view;
  }

  async create(user: AuthUser, dto: CreateRoomDto): Promise<RoomView> {
    this.assertStaff(user);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM buildings WHERE id = ${dto.buildingId} FOR UPDATE`;
        const building = await tx.building.findUnique({
          where: { id: dto.buildingId },
          select: { id: true, managerId: true, isActive: true },
        });
        if (!building) throw new NotFoundException(ErrorCode.NOT_FOUND);
        if (user.role === 'MANAGER' && (building.managerId !== user.id || !building.isActive)) {
          throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
        }
        if (!building.isActive) throw new ConflictException(ErrorCode.CONFLICT_STATE);

        return tx.room.create({
          data: {
            buildingId: dto.buildingId,
            code: dto.code,
            floor: dto.floor,
            areaM2: new Prisma.Decimal(dto.areaM2),
            maxOccupants: dto.maxOccupants ?? 2,
            furniture: (dto.furniture ?? []) as Prisma.InputJsonValue,
            description: dto.description ?? null,
            internalNote: dto.internalNote?.trim() || null,
            // ROOM-10: a missing key stays NULL ("chưa nhập"); an explicit null or false is kept as sent.
            ...typeChanges(dto),
            hasBalcony: dto.hasBalcony,
            hasWindow: dto.hasWindow,
            petsAllowed: dto.petsAllowed,
          },
          include: ROOM_INCLUDE, omit: { internalNote: false },
        });
      });
      return this.toView(row);
    } catch (error) {
      if (isRoomCodeUniqueError(error)) throw this.duplicateCode();
      throw error;
    }
  }

  async createMany(user: AuthUser, dto: BulkCreateRoomsDto, ip?: string, idempotencyKey?: string): Promise<{
    created: RoomView[];
    prices: Array<{ roomId: number; roomPriceId: number; status: 'APPROVED' }>;
  }> {
    if (user.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
    if (!Array.isArray(dto.rows) || dto.rows.length < 1 || dto.rows.length > BULK_ROWS_MAX) {
      throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { rows: 'Chọn từ 1 đến 60 phòng' } });
    }
    const fields: Record<string, string> = {};
    const rows: Array<BulkRoomRowDto | null> = dto.rows.map((raw, index) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        fields[`rows[${index}]`] = 'Thông tin phòng không hợp lệ';
        return null;
      }
      if ('buildingId' in raw) fields[`rows[${index}].buildingId`] = 'Trường này không được phép gửi lên';
      const row = plainToInstance(BulkRoomRowDto, { ...raw, buildingId: dto.buildingId });
      const errors = validateSync(row, { whitelist: true, forbidNonWhitelisted: true });
      const result = validationExceptionFactory(errors).getResponse() as { fields?: Record<string, string> };
      for (const [key, message] of Object.entries(result.fields ?? {})) fields[`rows[${index}].${key}`] = message;
      return row;
    });
    const byCode = new Map<string, number[]>();
    rows.forEach((row, index) => {
      if (typeof row?.code !== 'string' || !row.code.length) return;
      byCode.set(row.code, [...(byCode.get(row.code) ?? []), index]);
    });
    for (const indices of byCode.values()) {
      if (indices.length > 1) for (const index of indices) fields[`rows[${index}].code`] = 'Mã phòng bị trùng trong danh sách';
    }
    try {
      return await this.prisma.$transaction(tx => runIdempotent(tx,
        { actorId: user.id, route: 'POST /rooms/bulk', key: idempotencyKey, statusCode: 201,
          replayExists: value => roomBulkReplayExists(tx, value) },
        hashNestedRequest(dto), async () => {
        // Replay precedes date and building-state checks, which may change after a commit.
        const effectiveFrom = dto.effectiveFrom === undefined ? todayHanoi()
          : typeof dto.effectiveFrom === 'string' ? parseDateOnly(dto.effectiveFrom) : null;
        if (!effectiveFrom || compareDates(effectiveFrom, todayHanoi()) < 0) {
          fields.effectiveFrom = effectiveFrom ? 'Ngày hiệu lực không được trước hôm nay' : 'Ngày hiệu lực không hợp lệ';
        }
        await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM buildings WHERE id = ${dto.buildingId} FOR UPDATE`;
        const building = await tx.building.findUnique({ where: { id: dto.buildingId }, select: { id: true, isActive: true } });
        if (!building) throw new NotFoundException(ErrorCode.NOT_FOUND);
        if (!building.isActive) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        const existing = await tx.room.findMany({ where: { buildingId: dto.buildingId, code: { in: [...byCode.keys()] } }, select: { code: true } });
        for (const room of existing) for (const index of byCode.get(room.code) ?? []) {
          fields[`rows[${index}].code`] = 'Mã phòng đã có trong tòa (kể cả phòng đã khóa)';
        }
        if (Object.keys(fields).length) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields });
        const validRows = rows as BulkRoomRowDto[];
        const inserted = await tx.room.createManyAndReturn({ data: validRows.map(row => ({
          buildingId: dto.buildingId, code: row.code, floor: row.floor, areaM2: new Prisma.Decimal(row.areaM2),
          maxOccupants: row.maxOccupants ?? 2, furniture: (row.furniture ?? []) as Prisma.InputJsonValue,
          description: row.description ?? null, internalNote: row.internalNote?.trim() || null,
          ...typeChanges(row), hasBalcony: row.hasBalcony, hasWindow: row.hasWindow, petsAllowed: row.petsAllowed,
        })), select: { id: true, code: true } });
        const ids = new Map(inserted.map(row => [row.code, row.id]));
        const prices = await approveNewRoomPricesInTx(tx, user, validRows.flatMap(row =>
          row.price === undefined ? [] : [{ roomId: ids.get(row.code)!, price: row.price }]), effectiveFrom!, ip);
        const created = await tx.room.findMany({ where: { id: { in: inserted.map(row => row.id) } },
          include: ROOM_INCLUDE, omit: { internalNote: false } });
        const createdById = new Map(created.map(row => [row.id, row]));
        return { created: validRows.map(row => this.toView(createdById.get(ids.get(row.code)!)!)), prices };
      }));
    } catch (error) {
      if (isRoomCodeUniqueError(error)) {
        const existing = await this.prisma.room.findMany({ where: { buildingId: dto.buildingId, code: { in: [...byCode.keys()] } }, select: { code: true } });
        for (const room of existing) for (const index of byCode.get(room.code) ?? []) {
          fields[`rows[${index}].code`] = 'Mã phòng đã có trong tòa (kể cả phòng đã khóa)';
        }
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields });
      }
      throw error;
    }
  }

  async update(user: AuthUser, id: number, dto: UpdateRoomDto): Promise<RoomView> {
    this.assertStaff(user);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM rooms WHERE id = ${id} FOR UPDATE`;
        const current = await tx.room.findUnique({ where: { id } });
        if (!current) throw new NotFoundException(ErrorCode.NOT_FOUND);
        this.assertRoomScope(user, current);

        const data = this.updateData(dto, current);
        if (dto.maxOccupants !== undefined && dto.maxOccupants < current.maxOccupants) {
          const today = todayHanoi();
          const occupantCount = await tx.occupant.count({
            where: {
              contract: { roomId: id, status: 'ACTIVE' },
              moveInDate: { lte: today },
              OR: [{ moveOutDate: null }, { moveOutDate: { gte: today } }],
            },
          });
          if (occupantCount > dto.maxOccupants) {
            throw new ConflictException(ErrorCode.CONFLICT_STATE);
          }
          // A-26 / Q-P3-17: preserve today's DB-B6 guard and also protect already
          // registered future stays, including HOLD. Past peaks do not prevent a decrease.
          await assertOccupantCapacity(tx, id, dto.maxOccupants, today);
        }

        const changingMaintenance = dto.underMaintenance !== undefined
          && dto.underMaintenance !== current.underMaintenance;
        const locking = dto.isActive === false && current.isActive;
        if (changingMaintenance || locking) {
          const contractCount = await tx.contract.count({
            where: { roomId: id, status: { in: ['HOLD', 'ACTIVE'] } },
          });
          if (contractCount > 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        }

        let row: RoomRecord;
        if (Object.keys(data).length === 0) {
          const unchanged = await tx.room.findUnique({ where: { id }, include: ROOM_INCLUDE, omit: { internalNote: false } });
          if (!unchanged) throw new NotFoundException(ErrorCode.NOT_FOUND);
          row = unchanged;
        } else {
          const result = await tx.room.updateMany({
            where: {
              id,
              isActive: current.isActive,
              underMaintenance: current.underMaintenance,
            },
            data,
          });
          if (result.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
          // Q-P5-5 A: unlocking applies the current approved price in this transaction (skipped while the building is locked).
          if (dto.isActive === true && !current.isActive) await syncRoomPrices(tx, [id]);
          const updated = await tx.room.findUnique({ where: { id }, include: ROOM_INCLUDE, omit: { internalNote: false } });
          if (!updated) throw new NotFoundException(ErrorCode.NOT_FOUND);
          row = updated;
        }

        const view = this.toView(row);
        if ((dto.underMaintenance === true && !current.underMaintenance) || locking) {
          view.pendingViewingCount = await tx.viewing.count({
            where: { roomId: id, status: { in: [...PENDING_VIEWING_STATUSES] } },
          });
        }
        return view;
      });
    } catch (error) {
      if (isRoomCodeUniqueError(error)) throw this.duplicateCode();
      throw error;
    }
  }

  private updateData(dto: UpdateRoomDto, current: Room): Prisma.RoomUpdateInput {
    const data: Prisma.RoomUpdateInput = typeChanges(dto, current);
    if (dto.code !== undefined) data.code = dto.code;
    if (dto.floor !== undefined) data.floor = dto.floor;
    if (dto.areaM2 !== undefined) data.areaM2 = new Prisma.Decimal(dto.areaM2);
    if (dto.maxOccupants !== undefined) data.maxOccupants = dto.maxOccupants;
    if (dto.furniture !== undefined) data.furniture = dto.furniture as Prisma.InputJsonValue;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.internalNote !== undefined) data.internalNote = dto.internalNote?.trim() || null;
    if (dto.hasBalcony !== undefined) data.hasBalcony = dto.hasBalcony;
    if (dto.hasWindow !== undefined) data.hasWindow = dto.hasWindow;
    if (dto.petsAllowed !== undefined) data.petsAllowed = dto.petsAllowed;
    if (dto.underMaintenance !== undefined) data.underMaintenance = dto.underMaintenance;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    return data;
  }

  private assertRoomScope(user: AuthUser, room: Pick<Room, 'buildingId'>): void {
    if (user.role === 'MANAGER' && !(user.buildingIds ?? []).includes(room.buildingId)) {
      throw new ForbiddenException(ErrorCode.OUT_OF_SCOPE);
    }
  }

  private assertStaff(user: AuthUser): void {
    if (user.role !== 'BOSS' && user.role !== 'MANAGER') throw new ForbiddenException(ErrorCode.FORBIDDEN);
  }

  private duplicateCode(): BadRequestException {
    return new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      fields: { code: 'Mã phòng đã có trong tòa (kể cả phòng đã khóa)' },
    });
  }

  private orderBy(sort: RoomsQueryDto['sort']): Prisma.RoomOrderByWithRelationInput[] {
    const floorDirection = sort === '-floor' ? 'desc' : 'asc';
    const codeDirection = sort === '-code' ? 'desc' : 'asc';
    if (sort === 'code' || sort === '-code') return [{ code: codeDirection }, { id: 'asc' }];
    return [{ floor: floorDirection }, { code: codeDirection }, { id: 'asc' }];
  }

  private toGridItem(row: RoomGridRecord, today: Date): RoomGridItem {
    const contracts = row.contracts ?? [];
    const pending = row.prices[0];
    return {
      id: row.id,
      buildingId: row.buildingId,
      code: row.code,
      floor: row.floor,
      areaM2: Number(row.areaM2),
      roomTypes: row.roomTypes,
      price: row.price,
      maxOccupants: row.maxOccupants,
      isActive: row.isActive,
      underMaintenance: row.underMaintenance,
      status: deriveRoomStatus({ underMaintenance: row.underMaintenance, contracts }),
      pendingProposal: pending ? {
        id: pending.id,
        price: pending.price,
        effectiveFrom: formatDateOnly(pending.effectiveFrom),
        expired: formatDateOnly(pending.effectiveFrom) < formatDateOnly(today),
      } : null,
      imageCount: row._count.images,
      preview: {
        imageUrl: row.images?.[0]?.url ?? null,
        hasBalcony: row.hasBalcony,
        hasWindow: row.hasWindow,
        furniture: Array.isArray(row.furniture) ? row.furniture.filter((item): item is string => typeof item === 'string') : [],
      },
      occupancy: this.toOccupancy(contracts, today),
    };
  }

  // Signer name/phone and the people on the contract not yet moved out (departure today still counts). Never CCCD.
  private toOccupancy(contracts: RoomGridRecord['contracts'], today: Date): RoomGridItem['occupancy'] {
    const contract = contracts.find((c) => c.status === 'ACTIVE') ?? contracts.find((c) => c.status === 'HOLD');
    if (!contract) return null;
    const todayText = formatDateOnly(today);
    const occupants = contract.occupants ?? [];
    const signer = occupants.find((o) => o.isSigner);
    return {
      contractId: contract.id,
      contractStatus: contract.status === 'ACTIVE' ? 'ACTIVE' : 'HOLD',
      signerName: signer?.fullName ?? null,
      signerPhone: signer?.phone ?? null,
      occupantCount: occupants.filter((o) => o.moveOutDate === null || formatDateOnly(o.moveOutDate) >= todayText).length,
    };
  }

  private toView(row: RoomRecord): RoomView {
    const furniture = Array.isArray(row.furniture)
      ? row.furniture.filter((item): item is string => typeof item === 'string')
      : [];
    const images = row.images.map((image) => ({
      id: image.id,
      roomId: image.roomId,
      publicId: image.publicId,
      url: image.url,
      sortOrder: image.sortOrder,
    }));
    const status: RoomStatus = deriveRoomStatus({
      underMaintenance: row.underMaintenance,
      contracts: row.contracts ?? [],
    });
    return {
      id: row.id,
      buildingId: row.buildingId,
      code: row.code,
      floor: row.floor,
      areaM2: Number(row.areaM2),
      roomTypes: row.roomTypes,
      price: row.price,
      maxOccupants: row.maxOccupants,
      furniture,
      description: row.description,
      internalNote: row.internalNote,
      roomType: row.roomType,
      hasBalcony: row.hasBalcony,
      hasWindow: row.hasWindow,
      petsAllowed: row.petsAllowed,
      underMaintenance: row.underMaintenance,
      isActive: row.isActive,
      status,
      images,
    };
  }
}
