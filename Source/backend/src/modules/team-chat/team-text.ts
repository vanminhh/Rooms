import { formatDateVn, parseDateOnly } from '../../common/date/today.js';
import { TIME_SLOT_LABELS } from '../viewings/viewing-slot.js';

export const GROUP_POST_SUFFIX = ' (Boss nhờ)';
export const GROUP_POST_MAX = 2000 - Array.from(GROUP_POST_SUFFIX).length;
export type GroupPostPayload = { type: 'group_post'; senderId: number; text: string; replyTo?: number };

export type ViewingAssignmentPayload = {
  type: 'viewing_assignment'; senderId: number; viewingId: number; assigneeId: number; expectedAssigneeId: number;
  assigneeName: string; roomCode: string; buildingName: string;
  visitAt: string | null; visitDate: string | null; timeSlot: string | null; replyTo?: number;
};

export function viewingAssignmentDetails(roomCode: string, buildingName: string, visitAt: Date | null, visitDate: Date | null, timeSlot: string | null): string {
  const time = visitAt ? new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(visitAt) : [
    visitDate && formatDateVn(visitDate), timeSlot && TIME_SLOT_LABELS[timeSlot as keyof typeof TIME_SLOT_LABELS],
  ].filter(Boolean).join(' ');
  return [`Phòng ${roomCode} · ${buildingName}`, time].filter(Boolean).join(' · ');
}

export function viewingAssignmentText(p: ViewingAssignmentPayload): string {
  const details = viewingAssignmentDetails(p.roomCode, p.buildingName,
    p.visitAt ? new Date(p.visitAt) : null, p.visitDate ? parseDateOnly(p.visitDate) : null, p.timeSlot);
  return `Đề xuất chuyển lịch hẹn #${p.viewingId} cho @${p.assigneeName}\n${details}`;
}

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
