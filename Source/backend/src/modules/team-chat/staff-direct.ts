import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-code.js';
import { assertTeamMember, TEAM_MEMBER_WHERE } from './team-membership.js';

type Tx = Prisma.TransactionClient;
interface DirectSummaryRow {
  id: number;
  peerId: number;
  buildingNames: string[];
  fullName: string;
  canSend: boolean;
  unread: number;
  lastMessageId: number | null;
  lastMessageAt: Date | null;
}

// TEAM-23: scope the rows, last message and unread total in the same snapshot.
export async function directThreadsFor(tx: Tx, userId: number, threadId?: number) {
  const rows = await tx.$queryRaw<DirectSummaryRow[]>`
    SELECT t.id, peer.id AS "peerId", peer.full_name AS "fullName",
           ARRAY(SELECT b.name FROM buildings b
                 WHERE peer.role = 'MANAGER' AND b.manager_id = peer.id AND b.is_active
                 ORDER BY b.name, b.id) AS "buildingNames",
           (peer.is_active AND peer.role IN ('BOSS','MANAGER')) AS "canSend",
           latest.id AS "lastMessageId", latest.created_at AS "lastMessageAt",
           (SELECT count(*)::int FROM team_messages m WHERE m.thread_id = t.id
              AND m.sender_id = peer.id AND m.id > COALESCE(mark.last_read_message_id, 0)) AS unread
    FROM team_threads t
    JOIN users peer ON peer.id = CASE WHEN t.participant_low_id = ${userId} THEN t.participant_high_id ELSE t.participant_low_id END
    LEFT JOIN team_read_marks mark ON mark.thread_id = t.id AND mark.user_id = ${userId}
    LEFT JOIN LATERAL (SELECT id, created_at FROM team_messages WHERE thread_id = t.id ORDER BY id DESC LIMIT 1) latest ON true
    WHERE t.kind = 'STAFF_DM' AND (t.participant_low_id = ${userId} OR t.participant_high_id = ${userId})
      AND (mark.user_id IS NOT NULL OR latest.id IS NOT NULL)
      ${threadId === undefined ? Prisma.empty : Prisma.sql`AND t.id = ${threadId}`}
    ORDER BY t.id`;
  return rows.map(row => ({ id: row.id, kind: 'STAFF_DM' as const, title: row.fullName,
    peer: { userId: row.peerId, fullName: row.fullName, buildingNames: row.buildingNames }, canSend: row.canSend, unread: row.unread,
    lastMessageId: row.lastMessageId, lastMessageAt: row.lastMessageAt?.toISOString() ?? null }));
}

// The same lock order is used when either side opens or sends, including after provider I/O.
async function lockAccounts(tx: Tx, actorId: number, peerId: number) {
  await tx.$queryRaw`SELECT id FROM users WHERE id IN (${actorId}, ${peerId}) ORDER BY id FOR SHARE`;
  await assertTeamMember(tx, actorId);
}

export async function openStaffDirect(tx: Tx, actorId: number, peerId: number) {
  await lockAccounts(tx, actorId, peerId);
  if (actorId === peerId) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, fields: { id: 'Hãy chọn người khác để nhắn riêng' } });
  await assertTeamMember(tx, peerId);
  const [pair] = await tx.$queryRaw<{ id: number }[]>`
    INSERT INTO team_threads (kind, participant_low_id, participant_high_id, updated_at)
    VALUES ('STAFF_DM', ${Math.min(actorId, peerId)}, ${Math.max(actorId, peerId)}, now())
    ON CONFLICT (participant_low_id, participant_high_id) DO UPDATE SET updated_at = team_threads.updated_at
    RETURNING id`;
  // An empty tab is visible only on the accounts that have explicitly opened it.
  await tx.$executeRaw`INSERT INTO team_read_marks (thread_id, user_id, last_read_at)
    VALUES (${pair.id}, ${actorId}, now()) ON CONFLICT (thread_id, user_id) DO NOTHING`;
  const [thread] = await directThreadsFor(tx, actorId, pair.id);
  return { thread };
}

export async function assertDirectWriters(tx: Tx, actorId: number, peerId: number) {
  await lockAccounts(tx, actorId, peerId);
  const peer = await tx.user.findFirst({ where: { id: peerId, ...TEAM_MEMBER_WHERE }, select: { id: true } });
  if (!peer) throw new ConflictException(ErrorCode.CONFLICT_STATE);
}

export async function markDirectRead(tx: Tx, userId: number, threadId: number, messageId?: number) {
  if (messageId === undefined) throw new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED, fields: { throughMessageId: 'Cần chọn tin nhắn đã đọc' },
  });
  const message = await tx.teamMessage.findUnique({ where: { threadId_id: { threadId, id: messageId } }, select: { id: true } });
  if (!message) throw new NotFoundException();
  return tx.$executeRaw`INSERT INTO team_read_marks (thread_id, user_id, last_read_at, last_read_message_id)
    VALUES (${threadId}, ${userId}, now(), ${messageId})
    ON CONFLICT (thread_id, user_id) DO UPDATE SET
      last_read_at = GREATEST(team_read_marks.last_read_at, EXCLUDED.last_read_at), last_read_message_id = EXCLUDED.last_read_message_id
    WHERE team_read_marks.last_read_message_id IS NULL OR team_read_marks.last_read_message_id < EXCLUDED.last_read_message_id`;
}
