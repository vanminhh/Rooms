import { reminderSections, taskLine, taskReminderBody, TASK_REMINDER_MAX, type ReminderSections, type ReminderTask } from './task-reminder-text.js';

const date = (day: string) => new Date(`${day}T00:00:00Z`);
const TODAY = date('2026-12-08');
const YESTERDAY = date('2026-12-07');
const task = (title: string, overrides: Partial<ReminderTask> = {}): ReminderTask => ({
  title, repeat: 'NONE', dueDate: null, createdAt: new Date('2026-12-06T10:00:00Z'), building: null, completions: [], ...overrides,
});
const empty = (): ReminderSections => ({ today: [], yesterday: [], overdue: [], dueToday: [], later: [] });

describe('TEAM-16 task reminder text', () => {
  it('TEAM-16: sections follow daily ticks/deadlines and one-time due dates', () => {
    const daily = task('Cả hôm nay và hôm qua', { repeat: 'DAILY' });
    const yesterdayDone = task('Hôm qua đã xong', { repeat: 'DAILY', completions: [{ onDate: YESTERDAY }] });
    const todayDone = task('Hôm nay đã xong', { repeat: 'DAILY', completions: [{ onDate: TODAY }] });
    const newDaily = task('Tạo hôm nay', { repeat: 'DAILY', createdAt: new Date('2026-12-07T20:00:00Z') });
    const lastDay = task('Kết thúc hôm qua', { repeat: 'DAILY', dueDate: YESTERDAY });
    const overdue = task('Quá hạn', { dueDate: YESTERDAY });
    const dueToday = task('Hạn hôm nay', { dueDate: TODAY });
    const undated = task('Không hạn');
    const later = task('Ngày mai', { dueDate: date('2026-12-09') });
    const result = reminderSections([daily, yesterdayDone, todayDone, newDaily, lastDay, overdue, dueToday, undated, later], TODAY);
    expect(result).toEqual({ today: [daily, yesterdayDone, newDaily], yesterday: [daily, todayDone, lastDay],
      overdue: [overdue], dueToday: [dueToday, undated], later: [later] });
  });

  it('TEAM-16: Hanoi midnight is the strict creation cutoff for yesterday', () => {
    const before = task('Trước 00:00', { repeat: 'DAILY', createdAt: new Date('2026-12-07T16:59:59.999Z') });
    const midnight = task('Đúng 00:00', { repeat: 'DAILY', createdAt: new Date('2026-12-07T17:00:00Z') });
    expect(reminderSections([before, midnight], TODAY).yesterday).toEqual([before]);
  });

  it('TEAM-16: fully ticked or earlier-expired daily tasks do not appear', () => {
    const done = task('Đủ hai ngày', { repeat: 'DAILY', dueDate: TODAY, completions: [{ onDate: TODAY }, { onDate: YESTERDAY }] });
    const expired = task('Kết thúc từ trước', { repeat: 'DAILY', dueDate: date('2026-12-06') });
    expect(reminderSections([done, expired], TODAY)).toEqual(empty());
  });

  it('TEAM-16: line format uses room work, building, fixed date and the daily suffix', () => {
    expect(taskLine(task('Sửa vòi P302', { building: { code: 'CG01' }, dueDate: date('2026-12-05') })))
      .toBe('• Sửa vòi P302 · CG01 · hạn 05/12');
    expect(taskLine(task('Gọi khách', { repeat: 'DAILY' }))).toBe('• Gọi khách (mỗi ngày)');
  });

  it('TEAM-16: order is today, yesterday, overdue, due today, later, followed by the page link', () => {
    const sections: ReminderSections = { today: [task('A')], yesterday: [task('B')], overdue: [task('C')], dueToday: [task('D')], later: [task('E')] };
    expect(taskReminderBody(sections)).toBe([
      'Chào buổi sáng! Việc của bạn:', 'Hôm nay', '• A', 'Hôm qua chưa xong', '• B', 'Quá hạn', '• C',
      'Hạn hôm nay', '• D', 'Sắp tới', '• E', 'Xem và tích xong ở /ql/viec',
    ].join('\n'));
    expect(taskReminderBody({ ...empty(), later: [task('E')] })).toBe([
      'Chào buổi sáng! Việc của bạn:', 'Sắp tới', '• E', 'Xem và tích xong ở /ql/viec',
    ].join('\n'));
  });

  it('TEAM-16: no task returns null', () => {
    expect(taskReminderBody(empty())).toBeNull();
  });

  it('TEAM-16: 2000 limit keeps whole task lines and the exact number of omitted tasks', () => {
    expect(TASK_REMINDER_MAX).toBe(2000);
    const body = taskReminderBody({ ...empty(), dueToday: Array.from({ length: 30 }, () => task('x'.repeat(200))) })!;
    const lines = body.split('\n');
    const printed = lines.filter(line => line.startsWith('• '));
    expect(body.length).toBeLessThanOrEqual(2000);
    expect(printed.length).toBeGreaterThan(0); expect(printed.length).toBeLessThan(30);
    expect(printed.every(line => line === '• ' + 'x'.repeat(200))).toBe(true);
    expect(lines.at(-1)).toBe(`… và ${30 - printed.length} việc khác, xem ở /ql/viec`);
  });

  it('TEAM-16: overflow counts all subsequent groups and does not leave an empty heading', () => {
    const sections = { ...empty(), today: [task('x'.repeat(2000))], yesterday: [task('B')], later: [task('C')] };
    expect(taskReminderBody(sections)).toBe('Chào buổi sáng! Việc của bạn:\n… và 3 việc khác, xem ở /ql/viec');
  });

  it('TEAM-16: Unicode titles and counts above 9999 still fit the message limit', () => {
    const rows = Array.from({ length: 10_001 }, () => task('😀'.repeat(200)));
    const body = taskReminderBody({ ...empty(), today: rows })!;
    const printed = body.split('\n').filter(line => line.startsWith('• ')).length;
    expect(body.length).toBeLessThanOrEqual(2000);
    expect(body.split('\n').at(-1)).toBe(`… và ${10_001 - printed} việc khác, xem ở /ql/viec`);
  });
});
