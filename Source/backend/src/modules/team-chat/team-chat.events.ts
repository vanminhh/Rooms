import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

export interface TeamMessageView {
  id: number;
  threadId: number;
  kind: 'TEXT' | 'BOT' | 'TASK_PROPOSAL';
  mine: boolean;
  senderId: number | null;
  senderName: string | null;
  body: string | null;
  hasImage: boolean;
  imageExpired: boolean;
  images?: { position: number; expired: boolean }[];
  payload: unknown;
  proposalState: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED' | null;
  createdAt: string;
}

// Published only after the write transaction commits (TEAM-04).
export type TeamChatEvent =
  | { type: 'bot-name' }
  | { type: 'message'; threadId: number; message: TeamMessageView; senderId: number | null }
  | { type: 'proposal'; threadId: number; message: TeamMessageView }
  | { type: 'read'; threadId: number; userId: number };

@Injectable()
export class TeamChatEvents {
  private readonly subject = new Subject<TeamChatEvent>();
  readonly changes = this.subject.asObservable();

  publish(event: TeamChatEvent): void {
    this.subject.next(event);
  }
}
