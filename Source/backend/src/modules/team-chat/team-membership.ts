import { NotFoundException } from '@nestjs/common';
import { type Prisma, Role } from '@prisma/client';

export interface TeamMember { id: number; role: Role; fullName: string }
type Tx = Prisma.TransactionClient;

// TEAM-01: members are derived, never stored. Locked and deleted accounts have is_active = false.
export const TEAM_MEMBER_WHERE = { isActive: true, role: { in: [Role.BOSS, Role.MANAGER] } } satisfies Prisma.UserWhereInput;

// Always re-read inside the caller's transaction: the JWT guard may run before a deactivation commits.
export async function assertTeamMember(tx: Tx, userId: number): Promise<TeamMember> {
  const member = await tx.user.findFirst({ where: { id: userId, ...TEAM_MEMBER_WHERE }, select: { id: true, role: true, fullName: true } });
  if (!member) throw new NotFoundException();
  return member;
}

// TEAM-02: the migration creates the GROUP row; creating it here covers a database built from the schema alone.
// shortcut: two first-ever callers racing get one unique violation (team_threads_one_group); only possible before any message exists.
export async function groupThreadId(tx: Tx): Promise<number> {
  const found = await tx.teamThread.findFirst({ where: { kind: 'GROUP' }, select: { id: true } });
  return found?.id ?? (await tx.teamThread.create({ data: { kind: 'GROUP' }, select: { id: true } })).id;
}

// TEAM-15: one bot thread per manager, created on first use.
export async function botThreadId(tx: Tx, userId: number): Promise<number> {
  const found = await tx.teamThread.findFirst({ where: { kind: 'BOT_DM', userId }, select: { id: true } });
  if (found) return found.id;
  return (await tx.teamThread.create({ data: { kind: 'BOT_DM', userId }, select: { id: true } })).id;
}

// GROUP: any member. BOT_DM: only its manager. Anything else is NOT_FOUND, never its content.
export async function assertThreadAccess(tx: Tx, member: TeamMember, threadId: number) {
  const thread = await tx.teamThread.findUnique({ where: { id: threadId }, select: { id: true, kind: true, userId: true } });
  if (!thread || (thread.kind === 'BOT_DM' && thread.userId !== member.id)) throw new NotFoundException();
  return thread;
}
