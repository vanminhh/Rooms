import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { TeamBotService } from './team-bot.service.js';
import { assertTeamMember, groupThreadFor, TEAM_MEMBER_WHERE } from './team-membership.js';

@Injectable()
export class TeamMembersService {
  private readonly logger = new Logger(TeamMembersService.name);

  constructor(private readonly db: PrismaService, private readonly bot: TeamBotService) {}

  list(actor: AuthUser) {
    return this.db.$transaction(async tx => {
      const { member } = await groupThreadFor(tx, actor.id);
      const users = await tx.user.findMany({
        where: TEAM_MEMBER_WHERE, orderBy: { id: 'asc' },
        select: { id: true, fullName: true, role: true, teamGroupMembership: { select: { isActive: true } } },
      });
      const inGroup = (user: typeof users[number]) => user.role === 'BOSS' || user.teamGroupMembership?.isActive === true;
      const view = (user: typeof users[number]) => ({ userId: user.id, fullName: user.fullName, role: user.role });
      return {
        members: users.filter(inGroup).map(view),
        ...(member.role === 'BOSS' ? { candidates: users.filter(user => !inGroup(user)).map(view) } : {}),
      };
    });
  }

  // TEAM-23: direct contacts are available to active staff independently of TEAM-19 group membership.
  contacts(actor: AuthUser) {
    return this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      const peers = await tx.user.findMany({
        where: { ...TEAM_MEMBER_WHERE, id: { not: member.id } }, orderBy: { id: 'asc' },
        select: { id: true, fullName: true, role: true },
      });
      return { contacts: peers.map(peer => ({ userId: peer.id, fullName: peer.fullName, role: peer.role })) };
    });
  }

  async add(actor: AuthUser, userId: number) {
    const name = await this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      if (member.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR SHARE`;
      const target = await tx.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true, fullName: true } });
      if (!target || target.role !== 'MANAGER' || !target.isActive) {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { userId: 'Chỉ thêm được quản lý đang hoạt động' } });
      }
      // TEAM-19: one conditional statement arbitrates concurrent adds and reactivates an existing row.
      const changed = await tx.$executeRaw`
        INSERT INTO team_group_members (user_id, is_active, updated_by_id, updated_at)
        VALUES (${userId}, true, ${member.id}, now())
        ON CONFLICT (user_id) DO UPDATE SET is_active = true, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()
        WHERE team_group_members.is_active = false`;
      if (changed === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      return target.fullName;
    });
    await this.postLine(`Boss đã thêm ${name} vào nhóm`);
    return { ok: true };
  }

  async remove(actor: AuthUser, userId: number) {
    const name = await this.db.$transaction(async tx => {
      const member = await assertTeamMember(tx, actor.id);
      if (member.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR SHARE`;
      const target = await tx.user.findUnique({ where: { id: userId }, select: { role: true, fullName: true } });
      if (target?.role === 'BOSS') {
        throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { userId: 'Không thể xóa Boss khỏi nhóm' } });
      }
      if (!target) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      const changed = await tx.teamGroupMember.updateMany({
        where: { userId, isActive: true }, data: { isActive: false, updatedById: member.id },
      });
      if (changed.count === 0) throw new ConflictException(ErrorCode.CONFLICT_STATE);
      return target.fullName;
    });
    await this.postLine(`Boss đã xóa ${name} khỏi nhóm`);
    return { ok: true };
  }

  private async postLine(body: string): Promise<void> {
    try { await this.bot.postToGroup(body); }
    catch (error) { this.logger.warn(error instanceof Error ? error.name : 'UnknownError'); }
  }
}
