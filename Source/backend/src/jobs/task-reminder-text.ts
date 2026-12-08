import { addDays, formatDateVn, hanoiMidnight } from '../common/date/today.js';

export const TASK_REMINDER_MAX = 2000;
export interface ReminderTask {
  title: string; repeat: 'NONE' | 'DAILY'; dueDate: Date | null; createdAt: Date;
  building: { code: string } | null; completions: { onDate: Date }[];
}
export interface ReminderSections {
  today: ReminderTask[]; yesterday: ReminderTask[]; overdue: ReminderTask[]; dueToday: ReminderTask[]; later: ReminderTask[];
}

export function reminderSections(tasks: ReminderTask[], today: Date): ReminderSections {
  const sections: ReminderSections = { today: [], yesterday: [], overdue: [], dueToday: [], later: [] };
  const yesterday = addDays(today, -1);
  const midnight = hanoiMidnight(today);
  const ticked = (task: ReminderTask, day: Date) => task.completions.some(completion => completion.onDate.getTime() === day.getTime());
  for (const task of tasks) {
    if (task.repeat === 'DAILY') {
      if ((task.dueDate === null || task.dueDate >= today) && !ticked(task, today)) sections.today.push(task);
      if (task.createdAt < midnight && (task.dueDate === null || task.dueDate >= yesterday) && !ticked(task, yesterday)) {
        sections.yesterday.push(task);
      }
    } else if (task.dueDate === null || task.dueDate.getTime() === today.getTime()) sections.dueToday.push(task);
    else if (task.dueDate < today) sections.overdue.push(task);
    else sections.later.push(task);
  }
  return sections;
}

export function taskLine(task: ReminderTask): string {
  return `• ${task.title}` + (task.building ? ` · ${task.building.code}` : '') +
    (task.dueDate ? ` · hạn ${formatDateVn(task.dueDate).slice(0, 5)}` : '') + (task.repeat === 'DAILY' ? ' (mỗi ngày)' : '');
}

const GROUPS = [
  ['today', 'Hôm nay'], ['yesterday', 'Hôm qua chưa xong'], ['overdue', 'Quá hạn'], ['dueToday', 'Hạn hôm nay'], ['later', 'Sắp tới'],
] as const;
const END = 'Xem và tích xong ở /ql/viec';
const more = (count: number) => `… và ${count} việc khác, xem ở /ql/viec`;

export function taskReminderBody(sections: ReminderSections): string | null {
  let remaining = GROUPS.reduce((count, [key]) => count + sections[key].length, 0);
  if (remaining === 0) return null;
  // TEAM-16: reserve a whole overflow footer, including larger counts if the input exceeds 9999 entries.
  const reserve = Math.max(END.length, more(Math.max(9999, remaining)).length);
  const lines = ['Chào buổi sáng! Việc của bạn:'];
  let length = lines[0].length;
  for (const [key, heading] of GROUPS) {
    let first = true;
    for (const task of sections[key]) {
      const next = [...(first ? [heading] : []), taskLine(task)];
      const extra = next.join('\n').length + 1;
      if (length + extra + 1 + reserve > TASK_REMINDER_MAX) return [...lines, more(remaining)].join('\n');
      lines.push(...next); length += extra; remaining--; first = false;
    }
  }
  return [...lines, END].join('\n');
}
