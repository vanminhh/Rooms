import type { Prisma } from '@prisma/client';
import type { TeamMessageView } from './team-chat.events.js';

export const TEAM_MESSAGE_SELECT = {
  id: true, threadId: true, kind: true, senderId: true, body: true, imageAssetId: true, imageDeletedAt: true,
  payload: true, proposalState: true, createdAt: true, sender: { select: { fullName: true } },
} satisfies Prisma.TeamMessageSelect;
export type TeamMessageRow = Prisma.TeamMessageGetPayload<{ select: typeof TEAM_MESSAGE_SELECT }>;

export function teamMessageView(row: TeamMessageRow, viewerId: number): TeamMessageView {
  return {
    id: row.id, threadId: row.threadId, kind: row.kind, mine: row.senderId === viewerId,
    senderId: row.senderId, senderName: row.sender?.fullName ?? null, body: row.body,
    hasImage: row.imageAssetId !== null && row.imageDeletedAt === null, imageExpired: row.imageDeletedAt !== null,
    payload: row.payload, proposalState: row.proposalState, createdAt: row.createdAt.toISOString(),
  };
}
