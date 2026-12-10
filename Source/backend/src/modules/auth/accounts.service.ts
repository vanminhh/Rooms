import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ContractStatus, Gender, Prisma, Role } from '@prisma/client';
import {
  DELETED_ACCOUNT_PASSWORD_HASH,
  GOOGLE_ONLY_PASSWORD_HASH,
  hashPassword,
  PENDING_TENANT_PASSWORD_HASH,
} from '../../common/crypto/password.js';
import { randomToken } from '../../common/crypto/token.js';
import { isUniqueOn } from '../../common/errors/db-errors.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { mailLocale } from '../../common/i18n/locale.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { pageParams, paginated, type Paginated } from '../../common/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { lockViewingMapping } from '../../common/viewings/viewing-lock.js';
import { AuditService } from '../audit/audit.service.js';
import type { AccountsQueryDto, EmailVerificationDto, ResetAccountPasswordDto, UpdateAccountDto } from './dto/accounts.dto.js';
import { eraseAccount } from './account-erasure.js';
import { birthDateOf, birthDateText } from './profile.js';
import { OtpService } from './otp.service.js';

// ACC-02: the five columns the owner asked for; the row number (STT) is the page's. ACC-12 adds "Tòa / Phòng".
export interface AccountRow {
  id: number;
  phone: string;
  email: string | null;
  emailVerified: boolean;
  fullName: string;
  place: string | null;
}

export type LoginMethod = 'PASSWORD' | 'GOOGLE_ONLY' | 'PENDING_TENANT' | 'DELETED';

export interface AccountDetailView extends Omit<AccountRow, 'place'> { // the detail lists buildings and contracts itself
  role: Role;
  isActive: boolean;
  isDeleted: boolean;
  loginMethod: LoginMethod;
  googleLinked: boolean;
  googleEmail: string | null;
  mustChangePassword: boolean;
  locale: string;
  createdAt: string;
  lastLoginAt: string | null;
  contactPhone: string | null;
  zaloUrl: string | null;
  facebookUrl: string | null;
  gender: Gender | null; // ACC-15
  dateOfBirth: string | null; // ACC-15, YYYY-MM-DD
  buildings: { id: number; code: string; name: string; isActive: boolean }[];
  contracts: { id: number; code: string; status: ContractStatus; buildingName: string; roomCode: string }[];
  viewingCount: number;
  // ACC-04..ACC-07: the BE decides which buttons the page shows (UI-06) and checks again on every change.
  canEdit: boolean;
  canLock: boolean;
  canDelete: boolean;
  canResetPassword: boolean;
}

// ACC-12, ACC-16: the place is derived from the building's manager and the open contracts, never stored on the user.
const OPEN_CONTRACT: ContractStatus[] = ['HOLD', 'ACTIVE'];
const ROW_SELECT = {
  id: true, phone: true, email: true, emailVerifiedAt: true, fullName: true, role: true,
  managedBuildings: { select: { code: true }, orderBy: { code: 'asc' } },
  contracts: {
    where: { status: { in: OPEN_CONTRACT } },
    select: { building: { select: { code: true } }, room: { select: { code: true } } },
    orderBy: { id: 'desc' },
  },
} satisfies Prisma.UserSelect;

const DETAIL_INCLUDE = {
  managedBuildings: { select: { id: true, code: true, name: true, isActive: true }, orderBy: { code: 'asc' } },
  contracts: {
    select: { id: true, code: true, status: true, building: { select: { name: true } }, room: { select: { code: true } } },
    orderBy: { id: 'desc' },
  },
  _count: { select: { viewingsOwned: true } },
} satisfies Prisma.UserInclude;

type DetailRecord = Prisma.UserGetPayload<{ include: typeof DETAIL_INCLUDE }>;

export const isDeletedAccount = (u: { passwordHash: string }): boolean => u.passwordHash === DELETED_ACCOUNT_PASSWORD_HASH;

function loginMethodOf(passwordHash: string): LoginMethod {
  if (passwordHash === DELETED_ACCOUNT_PASSWORD_HASH) return 'DELETED';
  if (passwordHash === GOOGLE_ONLY_PASSWORD_HASH) return 'GOOGLE_ONLY';
  if (passwordHash === PENDING_TENANT_PASSWORD_HASH) return 'PENDING_TENANT';
  return 'PASSWORD';
}

// ACC-03: deleted accounts only under their own filter.
function stateWhere(state: AccountsQueryDto['state']): Prisma.UserWhereInput {
  const notDeleted = { passwordHash: { not: DELETED_ACCOUNT_PASSWORD_HASH } };
  if (state === 'DELETED') return { passwordHash: DELETED_ACCOUNT_PASSWORD_HASH };
  if (state === 'ACTIVE') return { isActive: true, ...notDeleted };
  if (state === 'LOCKED') return { isActive: false, ...notDeleted };
  return notDeleted;
}

function orderBy(sort: AccountsQueryDto['sort']): Prisma.UserOrderByWithRelationInput[] {
  if (sort === 'createdAt') return [{ createdAt: 'asc' }, { id: 'asc' }];
  if (sort === 'fullName') return [{ fullName: 'asc' }, { id: 'asc' }];
  if (sort === '-fullName') return [{ fullName: 'desc' }, { id: 'desc' }];
  return [{ createdAt: 'desc' }, { id: 'desc' }];
}

type PlaceSource = { role: Role; managedBuildings: { code: string }[]; contracts: { building: { code: string }; room: { code: string } }[] };

function placeOf(u: PlaceSource): string | null {
  const parts = u.role === 'MANAGER' ? u.managedBuildings.map(b => b.code)
    : u.role === 'TENANT' ? u.contracts.map(c => `${c.building.code} · ${c.room.code}`) : [];
  return parts.length > 0 ? parts.join(', ') : null;
}

export const toAccountRow = (u: Prisma.UserGetPayload<{ select: typeof ROW_SELECT }>): AccountRow => ({
  id: u.id, phone: u.phone, email: u.email, emailVerified: u.emailVerifiedAt !== null, fullName: u.fullName, place: placeOf(u),
});

@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly otp: OtpService,
  ) {}

  async list(user: AuthUser, query: AccountsQueryDto): Promise<Paginated<AccountRow>> {
    assertBoss(user);
    const { page, limit, skip, take } = pageParams(query);
    // Prisma uses LIKE for contains: search the literal text (as the contract list does).
    const keyword = query.q?.trim().replace(/[\\%_]/g, '\\$&');
    const where: Prisma.UserWhereInput = {
      ...stateWhere(query.state),
      ...(query.role ? { role: query.role } : {}),
      ...(keyword ? { OR: [
        { phone: { contains: keyword } },
        { email: { contains: keyword, mode: 'insensitive' } },
        { fullName: { contains: keyword, mode: 'insensitive' } },
      ] } : {}),
      ...(query.buildingId ? { AND: [{ OR: [
        { managedBuildings: { some: { id: query.buildingId } } },
        { contracts: { some: { buildingId: query.buildingId, status: { in: OPEN_CONTRACT } } } },
      ] }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: ROW_SELECT, orderBy: orderBy(query.sort), skip, take }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(rows.map(toAccountRow), page, limit, total);
  }

  async detail(user: AuthUser, id: number): Promise<AccountDetailView> {
    assertBoss(user);
    const row = await this.prisma.user.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!row) throw new NotFoundException(ErrorCode.NOT_FOUND);
    return toDetail(row);
  }

  async tenantVerification(actor: AuthUser, id: number, dto?: EmailVerificationDto, ip?: string) {
    if (actor.role !== 'MANAGER') throw new ForbiddenException(ErrorCode.FORBIDDEN);
    return this.prisma.$transaction(async tx => {
      const scope = await tx.$queryRaw<{ id: number }[]>`
        SELECT c.id FROM contracts c JOIN buildings b ON b.id = c.building_id
        WHERE c.tenant_id = ${id} AND c.status = 'ACTIVE' AND b.manager_id = ${actor.id} AND b.is_active
        ORDER BY c.id LIMIT 1 FOR SHARE OF c, b`;
      if (!scope.length) throw new ForbiddenException(ErrorCode.FORBIDDEN);
      const current = await this.lockedAccount(tx, id);
      if (current.role !== 'TENANT') throw new ForbiddenException(ErrorCode.FORBIDDEN);
      const verified = current.emailVerifiedAt !== null;
      if (dto) {
        checkVerification(current, dto.expectedEmail, current.email, dto.emailVerified);
        if (verified !== dto.emailVerified) {
          await tx.user.update({ where: { id }, data: { emailVerifiedAt: dto.emailVerified ? new Date() : null } });
          await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: new Date() } });
          await this.audit.log(actor.id, 'user.update', 'user', id,
            { emailVerified: verified }, { emailVerified: dto.emailVerified }, ip, tx);
        }
      }
      return { email: current.email, emailVerified: dto?.emailVerified ?? verified };
    });
  }

  // ACC-04 edit, ACC-05 lock / unlock; ACC-09 audit and re-check under the row lock.
  async update(actor: AuthUser, id: number, dto: UpdateAccountDto, ip?: string): Promise<AccountDetailView> {
    assertBoss(actor);
    const email = dto.email === undefined ? undefined : dto.email === null ? null : dto.email.trim().toLowerCase();
    let codeTo: { email: string; lang: ReturnType<typeof mailLocale> } | null = null;
    try {
      await this.prisma.$transaction(async tx => {
        // Same order as register() and the manager deactivation: phone, email, viewing mapping, then the row.
        if (dto.phone !== undefined) await this.otp.lock(tx, `phone:${dto.phone}`);
        if (email) await this.otp.lock(tx, `email:${email}`);
        if (dto.isActive !== undefined) await lockViewingMapping(tx, true); // a manager's buildings fall back to the Boss
        const current = await this.lockedAccount(tx, id);

        const data: Prisma.UserUpdateInput = {};
        const before: Record<string, string | boolean | null> = {};
        const after: Record<string, string | boolean | null> = {};
        const change = (field: 'fullName' | 'phone' | 'email' | 'gender' | 'contactPhone', value: string | null | undefined) => {
          if (value === undefined || value === current[field]) return;
          data[field] = value as never;
          before[field] = current[field];
          after[field] = value;
        };
        change('fullName', dto.fullName?.trim());
        change('phone', dto.phone);
        if (dto.contactPhone !== undefined && current.role !== 'MANAGER') {
          throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { contactPhone: 'Chỉ áp dụng cho quản lý tòa' } });
        }
        change('contactPhone', dto.contactPhone);
        if (email === null && current.role === 'GUEST' && current.email !== null) {
          // AUTH-11: a guest signs in and recovers its password through its email.
          throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { email: 'Tài khoản khách phải có email' } });
        }
        change('email', email);
        change('gender', dto.gender);
        // ACC-15: history keeps the date as YYYY-MM-DD; the DTO already checked the range.
        const birth = birthDateText(current.dateOfBirth);
        if (dto.dateOfBirth !== undefined && dto.dateOfBirth !== birth) {
          data.dateOfBirth = dto.dateOfBirth === null ? null : birthDateOf(dto.dateOfBirth);
          before.dateOfBirth = birth;
          after.dateOfBirth = dto.dateOfBirth;
        }
        if ('email' in after) {
          data.emailVerifiedAt = null;
          // A-35: only a guest has a page to enter the code (AUTH-12, /xac-minh-email).
          if (email && current.role === 'GUEST') codeTo = { email, lang: mailLocale(current) };
        }
        if (dto.emailVerified !== undefined) {
          checkVerification(current, dto.expectedEmail, email === undefined ? current.email : email, dto.emailVerified);
          if (dto.emailVerified !== (current.emailVerifiedAt !== null) || 'email' in after) {
            data.emailVerifiedAt = dto.emailVerified ? new Date() : null;
            before.emailVerified = current.emailVerifiedAt !== null;
            after.emailVerified = dto.emailVerified;
          }
        } else if ('email' in after && current.role !== 'GUEST' && current.emailVerifiedAt !== null) {
          before.emailVerified = true;
          after.emailVerified = false;
        }
        if (Object.keys(after).length > 0) {
          await tx.user.update({ where: { id }, data });
          if ('email' in after || 'emailVerified' in after) {
            await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: new Date() } });
          }
          await this.audit.log(actor.id, 'user.update', 'user', id, before, after, ip, tx);
        }

        if (dto.isActive !== undefined && dto.isActive !== current.isActive) {
          await tx.user.update({ where: { id }, data: { isActive: dto.isActive } });
          if (!dto.isActive) {
            const now = new Date();
            await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
            await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } });
          }
          await this.audit.log(actor.id, dto.isActive ? 'user.unlock' : 'user.lock', 'user', id,
            { isActive: current.isActive }, { isActive: dto.isActive }, ip, tx);
        }
      });
    } catch (e) {
      if (isUniqueOn(e, 'phone')) throw new ConflictException({ code: ErrorCode.PHONE_TAKEN, fields: { phone: 'Số điện thoại đã có tài khoản khác' } });
      if (isUniqueOn(e, 'email')) throw new ConflictException({ code: ErrorCode.EMAIL_TAKEN, fields: { email: 'Email đã được dùng cho tài khoản khác' } });
      throw e;
    }
    const target = codeTo as { email: string; lang: ReturnType<typeof mailLocale> } | null;
    // ACC-04: the edit stands even if the mail fails; no IP limit, the Boss is not the one asking for codes.
    if (target) void this.otp.send(target.email, undefined, target.lang).catch((e: unknown) =>
      this.logger.warn(`Verification code not sent after an account edit (${e instanceof HttpException ? JSON.stringify(e.getResponse()) : 'error'})`));
    return this.detail(actor, id);
  }

  // ACC-06: the effect of AUTH-22, decided by the Boss. Refused for the Boss, an account with a contract, a manager still
  // assigned to a building and an account already deleted.
  async remove(actor: AuthUser, id: number, ip?: string): Promise<void> {
    assertBoss(actor);
    await this.prisma.$transaction(async tx => {
      const current = await this.lockedAccount(tx, id);
      const [contracts, buildings] = await Promise.all([
        tx.contract.count({ where: { tenantId: id } }),
        tx.building.count({ where: { managerId: id } }),
      ]);
      if (contracts > 0 || buildings > 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const viewingsCancelled = await eraseAccount(tx, id, new Date());
      // AUD-01: no name, phone or email.
      await this.audit.log(actor.id, 'user.delete_by_boss', 'user', id, undefined, { role: current.role, viewingsCancelled }, ip, tx);
    });
  }

  // ACC-07: a temporary password shown once; the user must change it (AUTH-05).
  async resetPassword(actor: AuthUser, id: number, dto: ResetAccountPasswordDto, ip?: string): Promise<{ temporaryPassword: string }> {
    assertBoss(actor);
    const temporaryPassword = dto.temporaryPassword ?? randomToken();
    const passwordHash = await hashPassword(temporaryPassword);
    await this.prisma.$transaction(async tx => {
      const current = await this.lockedAccount(tx, id);
      // A-23: a pending tenant gets its password at its first contract; D-51: a Google account never has one.
      if (current.passwordHash === PENDING_TENANT_PASSWORD_HASH || current.passwordHash === GOOGLE_ONLY_PASSWORD_HASH) {
        throw new ConflictException(ErrorCode.CONFLICT_STATE);
      }
      const now = new Date();
      await tx.user.update({ where: { id }, data: { passwordHash, mustChangePassword: true } });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
      await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } });
      await this.audit.log(actor.id, 'user.reset_password_by_staff', 'user', id, undefined, { via: 'accounts' }, ip, tx);
    });
    return { temporaryPassword };
  }

  // ACC-10 (owner 30/11/2026): permanent, and the deletion itself is not logged.
  async deleteHistoryEntry(actor: AuthUser, id: number, logId: string): Promise<void> {
    assertBoss(actor);
    const { count } = await this.prisma.auditLog.deleteMany({ where: { id: BigInt(logId), entity: 'user', entityId: id } });
    if (count === 0) throw new NotFoundException(ErrorCode.NOT_FOUND);
  }

  async clearHistory(actor: AuthUser, id: number): Promise<{ count: number }> {
    assertBoss(actor);
    if (!(await this.prisma.user.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException(ErrorCode.NOT_FOUND);
    const { count } = await this.prisma.auditLog.deleteMany({ where: { entity: 'user', entityId: id } });
    return { count };
  }

  // Row lock, then the checks every change shares (ACC-04..ACC-07, ACC-09).
  private async lockedAccount(tx: Prisma.TransactionClient, id: number) {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(ErrorCode.NOT_FOUND);
    if (current.role === 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
    if (isDeletedAccount(current)) throw new ConflictException(ErrorCode.CONFLICT_STATE);
    return current;
  }
}

function checkVerification(current: { role: Role; email: string | null }, expected: string | null | undefined,
  nextEmail: string | null, verified: boolean) {
  if (current.role !== 'TENANT' && current.role !== 'MANAGER') throw new ForbiddenException(ErrorCode.FORBIDDEN);
  if (expected === undefined || current.email?.toLowerCase() !== expected?.toLowerCase()) {
    throw new ConflictException(ErrorCode.CONFLICT_STATE);
  }
  if (verified && !nextEmail) throw new BadRequestException(ErrorCode.VALIDATION_FAILED);
}

function assertBoss(user: AuthUser): void {
  if (user.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN); // ACC-01
}

// Picks fields one by one: the password hash and google_sub can never leak (ACC-02).
export function toDetail(u: DetailRecord): AccountDetailView {
  const deleted = isDeletedAccount(u);
  const changeable = u.role !== 'BOSS' && !deleted;
  return {
    id: u.id, phone: u.phone, email: u.email, emailVerified: u.emailVerifiedAt !== null, fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    isDeleted: deleted,
    loginMethod: loginMethodOf(u.passwordHash),
    googleLinked: u.googleSub !== null,
    googleEmail: u.googleEmail,
    mustChangePassword: u.mustChangePassword,
    locale: u.locale,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    contactPhone: u.contactPhone,
    zaloUrl: u.zaloUrl,
    facebookUrl: u.facebookUrl,
    gender: u.gender,
    dateOfBirth: birthDateText(u.dateOfBirth),
    buildings: u.managedBuildings,
    contracts: u.contracts.map(c => ({ id: c.id, code: c.code, status: c.status, buildingName: c.building.name, roomCode: c.room.code })),
    viewingCount: u._count.viewingsOwned,
    canEdit: changeable,
    canLock: changeable,
    canDelete: changeable && u.contracts.length === 0 && u.managedBuildings.length === 0,
    canResetPassword: changeable && u.passwordHash !== GOOGLE_ONLY_PASSWORD_HASH && u.passwordHash !== PENDING_TENANT_PASSWORD_HASH,
  };
}
