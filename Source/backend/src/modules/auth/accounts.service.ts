import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ContractStatus, Prisma, Role } from '@prisma/client';
import {
  DELETED_ACCOUNT_PASSWORD_HASH,
  GOOGLE_ONLY_PASSWORD_HASH,
  PENDING_TENANT_PASSWORD_HASH,
} from '../../common/crypto/password.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { pageParams, paginated, type Paginated } from '../../common/pagination.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import type { AccountsQueryDto } from './dto/accounts.dto.js';

// ACC-02: the five columns the owner asked for; the row number (STT) is the page's.
export interface AccountRow {
  id: number;
  phone: string;
  email: string | null;
  emailVerified: boolean;
  fullName: string;
}

export type LoginMethod = 'PASSWORD' | 'GOOGLE_ONLY' | 'PENDING_TENANT' | 'DELETED';

export interface AccountDetailView extends AccountRow {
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
  buildings: { id: number; code: string; name: string; isActive: boolean }[];
  contracts: { id: number; code: string; status: ContractStatus; buildingName: string; roomCode: string }[];
  viewingCount: number;
  // ACC-04..ACC-07: the BE decides which buttons the page shows (UI-06) and checks again on every change.
  canEdit: boolean;
  canLock: boolean;
  canDelete: boolean;
  canResetPassword: boolean;
}

const ROW_SELECT = { id: true, phone: true, email: true, emailVerifiedAt: true, fullName: true } satisfies Prisma.UserSelect;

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

export const toAccountRow = (u: Prisma.UserGetPayload<{ select: typeof ROW_SELECT }>): AccountRow => ({
  id: u.id, phone: u.phone, email: u.email, emailVerified: u.emailVerifiedAt !== null, fullName: u.fullName,
});

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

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
}

function assertBoss(user: AuthUser): void {
  if (user.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN); // ACC-01
}

// Picks fields one by one: the password hash and google_sub can never leak (ACC-02).
export function toDetail(u: DetailRecord): AccountDetailView {
  const deleted = isDeletedAccount(u);
  const changeable = u.role !== 'BOSS' && !deleted;
  return {
    ...toAccountRow(u),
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
    buildings: u.managedBuildings,
    contracts: u.contracts.map(c => ({ id: c.id, code: c.code, status: c.status, buildingName: c.building.name, roomCode: c.room.code })),
    viewingCount: u._count.viewingsOwned,
    canEdit: changeable,
    canLock: changeable,
    canDelete: changeable && u.contracts.length === 0 && u.managedBuildings.length === 0,
    canResetPassword: changeable && u.passwordHash !== GOOGLE_ONLY_PASSWORD_HASH && u.passwordHash !== PENDING_TENANT_PASSWORD_HASH,
  };
}
