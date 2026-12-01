import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ServiceInquiryStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { allowedBuildingIds, scopeWhere } from '../../common/scope/scope.js';
import { pageParams, paginated } from '../../common/pagination.js';
import { todayHanoi } from '../../common/date/today.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { AuditService } from '../audit/audit.service.js';
import { RateLimiter } from '../auth/rate-limiter.js';
import type { CreateServiceInquiryDto, ServiceInquiriesQuery, UpdateServiceInquiryDto } from './service-inquiries.dto.js';

const staffSelect = {
  id: true, serviceKey: true, customerName: true, phone: true, roomLabel: true, note: true,
  status: true, createdAt: true, contactedAt: true, completedAt: true,
  building: { select: { id: true, code: true, name: true } },
} satisfies Prisma.ServiceInquirySelect;

@Injectable()
export class ServiceInquiriesService {
  // SVC-06: reuse the existing single-instance public attempt limiter (5 per 15 minutes/IP).
  private readonly attempts = new RateLimiter();
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  async create(dto: CreateServiceInquiryDto, ip: string) {
    const key = ip || 'unknown';
    if (this.attempts.isBlocked(key)) throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, 429);
    this.attempts.record(key);
    return this.db.$transaction(async tx => {
      await lockViewingMapping(tx);
      const today = todayHanoi();
      // SVC-01: one uniform mismatch response, with no resident or contract data in public responses.
      const where: Prisma.ContractWhereInput = {
          status: 'ACTIVE',
          building: { code: dto.buildingCode, isActive: true },
          room: { code: { equals: dto.roomCode, mode: 'insensitive' }, isActive: true },
          OR: [
            { tenant: { phone: dto.phone } },
            { occupants: { some: { phone: dto.phone, moveInDate: { lte: today },
              OR: [{ moveOutDate: null }, { moveOutDate: { gt: today } }] } } },
          ],
      };
      const select = { id: true, buildingId: true, roomId: true, room: { select: { code: true } } } as const;
      let contract = await tx.contract.findFirst({ where, select });
      if (!contract) throw new BadRequestException(ErrorCode.SERVICE_ROOM_PHONE_MISMATCH);
      // Coordinate with move-out and roommate edits before accepting current residency.
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${contract.roomId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM contracts WHERE id = ${contract.id} FOR UPDATE`;
      contract = await tx.contract.findFirst({ where: { ...where, id: contract.id }, select });
      if (!contract) throw new BadRequestException(ErrorCode.SERVICE_ROOM_PHONE_MISMATCH);
      const row = await tx.serviceInquiry.create({ data: {
        contractId: contract.id, buildingId: contract.buildingId, serviceKey: dto.serviceKey,
        customerName: dto.customerName, phone: dto.phone, roomLabel: contract.room.code, note: dto.note,
      }, select: { id: true } });
      // The persisted, building-scoped staff inbox is the delivery channel. No mailer is involved.
      return { received: true, reference: row.id };
    });
  }

  async list(actor: AuthUser, query: ServiceInquiriesQuery) {
    const buildingIds = await allowedBuildingIds(this.db, actor);
    const where: Prisma.ServiceInquiryWhereInput = {
      ...scopeWhere({ buildingIds }), status: query.status,
      ...(query.buildingId ? { AND: { buildingId: query.buildingId } } : {}),
    };
    const { page, limit, skip, take } = pageParams(query);
    const [rows, total] = await this.db.$transaction([
      this.db.serviceInquiry.findMany({ where, select: staffSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.db.serviceInquiry.count({ where }),
    ]);
    return paginated(rows, page, limit, total);
  }

  async update(actor: AuthUser, id: number, dto: UpdateServiceInquiryDto, ip: string) {
    return this.db.$transaction(async tx => {
      await lockViewingMapping(tx);
      const buildingIds = await allowedBuildingIds(tx, actor);
      const where = { id, ...scopeWhere({ buildingIds }) };
      const row = await tx.serviceInquiry.findFirst({ where, select: { id: true, status: true } });
      if (!row) throw new NotFoundException(ErrorCode.NOT_FOUND);
      const next = row.status === ServiceInquiryStatus.NEW ? ServiceInquiryStatus.CONTACTED
        : row.status === ServiceInquiryStatus.CONTACTED ? ServiceInquiryStatus.DONE : null;
      if (row.status !== dto.expectedStatus || dto.status !== next) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const now = new Date();
      const written = await tx.serviceInquiry.updateMany({ where: { ...where, status: dto.expectedStatus }, data: {
        status: dto.status, handledById: actor.id,
        ...(dto.status === 'CONTACTED' ? { contactedAt: now } : { completedAt: now }),
      } });
      if (written.count !== 1) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      await this.audit.log(actor.id, 'service_inquiry.update', 'service_inquiry', id,
        { status: row.status }, { status: dto.status }, ip, tx);
      return tx.serviceInquiry.findFirstOrThrow({ where, select: staffSelect });
    });
  }
}
