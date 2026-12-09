import { formatDateVn, parseDateOnly } from '../../common/date/today.js';

export const GROUP_POST_SUFFIX = ' (Boss nhờ)';
export const GROUP_POST_MAX = 2000 - Array.from(GROUP_POST_SUFFIX).length;
export type GroupPostPayload = { type: 'group_post'; senderId: number; text: string; replyTo?: number };

type ProposalFields = {
  assigneeId: number;
  assigneeName: string;
  title: string;
  buildingId: number | null;
  buildingCode: string | null;
  repeat: 'NONE' | 'DAILY';
  dueDate: string | null;
};
export type TaskChanges = { title?: string; buildingId?: number | null; dueDate?: string | null };
export type TaskProposalPayload = ProposalFields & { type: 'proposal'; senderId: number; replyTo?: number } & (
  { action: 'CREATE'; inquiryId?: number } |
  { action: 'CHANGE'; taskId: number; changes: TaskChanges; stop?: true;
    before: { title: string; buildingId: number | null; buildingCode: string | null; dueDate: string | null } }
);
export type TaskDonePayload = {
  type: 'task_done'; taskId: number; title: string; reportedById: number;
  assigneeId: number; assigneeName: string; onDate: string | null; replyTo?: number;
};

const deadline = (date: string | null): string => date === null ? 'Không có' : formatDateVn(parseDateOnly(date)!);

// TEAM-10: the BE builds card text from validated fields; the model never invents its display values.
export function taskProposalText(payload: TaskProposalPayload): string {
  if (payload.action === 'CREATE') {
    return ['Đề xuất giao việc', `Giao cho: @${payload.assigneeName}`,
      ...(payload.inquiryId === undefined ? [] : [`Chuyển yêu cầu khách #${payload.inquiryId} cho người nhận việc`]),
      ...(payload.buildingCode === null ? [] : [`Tòa: ${payload.buildingCode}`]),
      `Việc: ${payload.title}`, `Lặp lại: ${payload.repeat === 'DAILY' ? 'Hằng ngày' : 'Một lần'}`,
      `Hạn: ${deadline(payload.dueDate)}`].join('\n');
  }
  if (payload.stop) return ['Đề xuất dừng việc', `Giao cho: @${payload.assigneeName}`, `Dừng việc: ${payload.title}`].join('\n');
  return ['Đề xuất sửa việc', `Giao cho: @${payload.assigneeName}`,
    payload.changes.title === undefined ? `Việc: ${payload.title}` : `Việc: ${payload.before.title} → ${payload.title}`,
    ...(payload.changes.buildingId === undefined ? [] : [`Tòa: ${payload.before.buildingCode ?? 'Không có'} → ${payload.buildingCode ?? 'Không có'}`]),
    ...(payload.changes.dueDate === undefined ? [] : [`Hạn: ${deadline(payload.before.dueDate)} → ${deadline(payload.dueDate)}`])].join('\n');
}

export const taskDoneText = (title: string, assigneeName: string): string => `Đã xong: ${title} (@${assigneeName})`;
