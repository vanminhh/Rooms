import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

export interface ManagerChatMessageView {
  quote?: { messageId: number; author: string | null; excerpt: string | null };
  id: number;
  kind: 'TEXT' | 'SYSTEM';
  mine: boolean;
  senderName: string | null;
  body: string | null;
  hasImage: boolean;
  createdAt: string;
}

export type ManagerChatEvent =
  | { type: 'message'; conversationId: number; message: ManagerChatMessageView; senderId: number | null }
  | { type: 'read'; conversationId: number; upToId: number; by: 'TENANT' | 'STAFF' }
  | { type: 'conversation'; conversationId: number };

@Injectable()
export class ManagerChatEvents {
  private readonly subject = new Subject<ManagerChatEvent>();
  readonly changes = this.subject.asObservable();

  publish(event: ManagerChatEvent): void {
    this.subject.next(event);
  }
}
