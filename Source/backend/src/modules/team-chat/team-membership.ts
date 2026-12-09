import { NotFoundException } from '@nestjs/common';
import { type Prisma, Role } from '@prisma/client';

export interface TeamMember { id: number; role: Role; fullName: string }
type Tx = Prisma.TransactionClient;

// TEAM-01: team membership is derived from active accounts; GROUP access also requires TEAM-19 membership.
export const TEAM_MEMBER_WHERE = { isActive: true, role: { in: [Role.BOSS, Role.MANAGER] } } satisfies Prisma.UserWhereInput;

// Always re-read inside the caller's transaction: the JWT guard may run before a deactivation commits.
export async function assertTeamMember(tx: Tx, userId: number): Promise<TeamMember> {
  const member = await tx.user.findFirst({ where: { id: userId, ...TEAM_MEMBER_WHERE }, select: { id: true, role: true, fullName: true } });
  if (!member) throw new NotFoundException();
  return member;
}

// TEAM-19: the Boss is always in the group; a manager needs an active row.
export async function isGroupMember(tx: Tx, member: TeamMember): Promise<boolean> {
  if (member.role === 'BOSS') return true;
  return member.role === 'MANAGER' && await tx.teamGroupMember.findFirst({
    where: { userId: member.id, isActive: true }, select: { userId: true },
  }) !== null;
}

export async function assertGroupMember(tx: Tx, member: TeamMember): Promise<void> {
  if (!await isGroupMember(tx, member)) throw new NotFoundException();
}

export async function groupThreadFor(tx: Tx, userId: number): Promise<{ member: TeamMember; threadId: number }> {
  const member = await assertTeamMember(tx, userId);
  await assertGroupMember(tx, member);
  return { member, threadId: await groupThreadId(tx) };
}

// TEAM-02: the migration creates the GROUP row; creating it here covers a database built from the schema alone.
// shortcut: two first-ever callers racing get one unique violation (team_threads_one_group); only possible before any message exists.
export async function groupThreadId(tx: Tx): Promise<number> {
  const found = await tx.teamThread.findFirst({ where: { kind: 'GROUP' }, select: { id: true } });
  return found?.id ?? (await tx.teamThread.create({ data: { kind: 'GROUP' }, select: { id: true } })).id;
}

// TEAM-15: one bot thread per team member, including Boss, created on first use.
export async function botThreadId(tx: Tx, userId: number): Promise<number> {
  const found = await tx.teamThread.findFirst({ where: { kind: 'BOT_DM', userId }, select: { id: true } });
  if (found) return found.id;
  return (await tx.teamThread.create({ data: { kind: 'BOT_DM', userId }, select: { id: true } })).id;
}

// TEAM-01/15/19/23: even the Boss needs to own the bot thread or belong to the private pair.
export async function assertThreadAccess(tx: Tx, member: TeamMember, threadId: number) {
  const thread = await tx.teamThread.findUnique({
    where: { id: threadId, OR: [
      { kind: 'GROUP' }, { kind: 'BOT_DM', userId: member.id },
      { kind: 'STAFF_DM', participantLowId: member.id }, { kind: 'STAFF_DM', participantHighId: member.id },
    ] },
    select: { id: true, kind: true, userId: true, participantLowId: true, participantHighId: true },
  });
  if (thread?.kind === 'GROUP') {
    await assertGroupMember(tx, member);
    return thread;
  }
  if (thread?.kind === 'BOT_DM' && thread.userId === member.id) return thread;
  if (thread?.kind === 'STAFF_DM' && (thread.participantLowId === member.id || thread.participantHighId === member.id)) return thread;
  throw new NotFoundException();
}
