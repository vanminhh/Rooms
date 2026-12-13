import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { pageParams, paginated } from '../../common/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { deletedBuildingCodeKey, deletedInquiryKey } from '../../common/building-deletion/markers.js';
import { RateLimiter } from '../auth/rate-limiter.js';
import { createPublicInquiryGroupMessage } from '../team-chat/public-inquiry-notice.js';
import { TeamChatEvents } from '../team-chat/team-chat.events.js';
import type { CreatePublicInquiryDto, PublicInquiriesQuery } from './public-inquiries.dto.js';
import { publicInquiryScope } from './public-inquiry-scope.js';

const recipientSelect = { id: true, fullName: true } as const;
const inboxSelect = {
  id: true, source: true, customerName: true, phone: true, email: true, topic: true, message: true,
  status: true, taskId: true, createdAt: true, handledAt: true,
  building: { select: { id: true, code: true, name: true } }, recipient: { select: recipientSelect },
} satisfies Prisma.PublicInquirySelect;

@Injectable()
export class PublicInquiriesService {
  private readonly attempts = new RateLimiter();
  constructor(private readonly db: PrismaService, private readonly events: TeamChatEvents) {}

  async create(dto: CreatePublicInquiryDto, ip: string) {
    const key = ip || 'unknown';
    if (this.attempts.isBlocked(key)) throw new HttpException(ErrorCode.TOO_MANY_REQUESTS, 429);
    this.attempts.record(key);
    if (dto.source === 'QUICK_VIEWING' && !dto.buildingCode) throw new BadRequestException(ErrorCode.VALIDATION_FAILED);
    const data = {
      submissionKey: dto.submissionKey.toLowerCase(), source: dto.source,
      customerName: dto.customerName, phone: dto.phone, email: dto.email ?? null,
      topic: dto.topic ?? null, message: dto.message || null,
    };
    const event = await this.db.$transaction(async tx => {
      await lockViewingMapping(tx);
      // Serialize competing submissions with the same UUID across app instances.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('public-inquiry'), hashtext(${data.submissionKey}))::text AS lock`;
      // D-71: a deleted inquiry must not reappear when its old submission is retried.
      if (await tx.setting.findUnique({ where: { key: deletedInquiryKey(data.submissionKey) }, select: { key: true } })) {
        throw new ConflictException(ErrorCode.CONFLICT_STATE);
      }
      const previous = await tx.publicInquiry.findUnique({ where: { submissionKey: data.submissionKey }, select: inboxSelect });
      if (previous) {
        if (previous.source !== data.source || previous.customerName !== data.customerName || previous.phone !== data.phone ||
          previous.email !== data.email || previous.topic !== data.topic || previous.message !== data.message ||
          (previous.building?.code ?? null) !== (dto.buildingCode ?? null) ||
          (dto.buildingId !== undefined && previous.building?.id !== dto.buildingId)) throw new ConflictException(ErrorCode.CONFLICT_STATE);
        return null;
      }
      if (dto.buildingId !== undefined && !dto.buildingCode) throw new BadRequestException(ErrorCode.VALIDATION_FAILED);
      // Old clients have only a code. Refuse ambiguous codes after a deletion rather than target a replacement building.
      if (dto.buildingCode && dto.buildingId === undefined && await tx.setting.findUnique({
        where: { key: deletedBuildingCodeKey(dto.buildingCode) }, select: { key: true },
      })) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const building = dto.buildingCode ? await tx.building.findFirst({
        where: { code: dto.buildingCode, isActive: true, ...(dto.buildingId === undefined ? {} : { id: dto.buildingId }) },
        select: { id: true, manager: { select: { ...recipientSelect, isActive: true, role: true } } },
      }) : null;
      if (dto.buildingCode && !building) throw new BadRequestException(ErrorCode.VALIDATION_FAILED);
      const manager = building?.manager;
      const recipient = manager?.isActive && manager.role === 'MANAGER' ? manager :
        await tx.user.findFirst({ where: { role: 'BOSS', isActive: true }, select: recipientSelect });
      if (!recipient) throw new ServiceUnavailableException(ErrorCode.INTERNAL_ERROR);
      const row = await tx.publicInquiry.create({
        data: { ...data, buildingId: building?.id ?? null, recipientId: recipient.id }, select: inboxSelect,
      });
      return createPublicInquiryGroupMessage(tx, row, recipient);
    });
    if (event) this.events.publish(event);
    return { received: true };
  }

  async list(actor: AuthUser, query: PublicInquiriesQuery) {
    const where: Prisma.PublicInquiryWhereInput = {
      ...publicInquiryScope(actor, query.buildingId, query.mine === 'true'), status: query.status, id: query.id,
    };
    const { page, limit, skip, take } = pageParams(query);
    const [rows, total] = await this.db.$transaction([
      this.db.publicInquiry.findMany({ where, select: inboxSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.db.publicInquiry.count({ where }),
    ]);
    return paginated(rows, page, limit, total);
  }

  async handle(actor: AuthUser, id: number) {
    const where = { id, recipientId: actor.role === 'BOSS' ? undefined : actor.id };
    return this.db.$transaction(async tx => {
      const written = await tx.publicInquiry.updateMany({ where: { ...where, status: 'PENDING' },
        data: { status: 'HANDLED', handledAt: new Date() } });
      if (!written.count) {
        const visible = await tx.publicInquiry.findFirst({ where, select: { id: true } });
        if (!visible) throw new NotFoundException(ErrorCode.NOT_FOUND);
        throw new ConflictException(ErrorCode.CONFLICT_STATE);
      }
      return tx.publicInquiry.findFirstOrThrow({ where, select: inboxSelect });
    });
  }
}
