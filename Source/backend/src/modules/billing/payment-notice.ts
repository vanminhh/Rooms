import type { Prisma } from '@prisma/client';
import { mailLocale } from '../../common/i18n/locale.js';
import { formatMoney } from '../../common/money/format.js';
import { emailTemplate } from '../mailer/email-templates.js';
import type { Mail } from '../mailer/mailer.service.js';
import { responsibleStaffIds, notifyBuildingStaff } from '../notifications/notify.js';
import { viewingBossId } from '../viewings/viewing-reservations.js';

// BIL-11, BANK-03, BANK-05: "Đã nhận tiền" for every way an invoice gets paid. Tenant row (+ mail to a verified address,
// Q-P4-1, NOTI-04) and a row for the building's responsible staff (Q-P4-27, Q-P4-31, NOTI-11). The caller sends the mail after commit.
export async function paymentReceivedNotice(tx: Prisma.TransactionClient, invoiceId: number): Promise<Mail | null> {
  const { total, contract: c } = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { total: true, contract: { select: {
    buildingId: true, tenantId: true, room: { select: { code: true } },
    tenant: { select: { role: true, locale: true, email: true, emailVerifiedAt: true } } } } } });
  const amount = formatMoney(total);
  await tx.notification.create({ data: { userId: c.tenantId, kind: 'PAYMENT_RECEIVED', title: `Đã nhận ${amount} cho hóa đơn TT${invoiceId}`, link: `/thue/hoa-don/${invoiceId}` } });
  await notifyBuildingStaff(tx, c.buildingId, { kind: 'PAYMENT_RECEIVED', title: `Đã nhận ${amount} cho hóa đơn TT${invoiceId} phòng ${c.room.code}`, link: `/ql/hoa-don/${invoiceId}` });
  const to = c.tenant.email && c.tenant.emailVerifiedAt ? c.tenant.email : null;
  return to ? { to, ...await emailTemplate(tx, 'paymentReceived', mailLocale(c.tenant), { code: `TT${invoiceId}`, total: amount, room: c.room.code }) } : null;
}

// BANK-10: a transfer that names this invoice but did not pay it (wrong amount, or already PAID). In-app only.
// PAYMENT_RECEIVED is reused because the money did arrive; a new kind would need a migration.
export async function unmatchedTransferNotice(tx: Prisma.TransactionClient, invoiceId: number, received: number): Promise<void> {
  const { total, status, contract: c } = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { total: true, status: true,
    contract: { select: { buildingId: true, tenantId: true, room: { select: { code: true } } } } } });
  const paid = status === 'PAID';
  const amount = formatMoney(received);
  const title = paid ? `Nhận thêm ${amount} cho hóa đơn TT${invoiceId} đã thanh toán` : `Đã nhận ${amount}, không khớp hóa đơn TT${invoiceId}`;
  const reason = paid ? `Hóa đơn TT${invoiceId} đã được thanh toán trước đó.` : `Hóa đơn TT${invoiceId} là ${formatMoney(total)}. Hóa đơn chưa được thanh toán.`;
  const kind = 'PAYMENT_RECEIVED' as const;
  await tx.notification.create({ data: { userId: c.tenantId, kind, title, body: `${reason} Vui lòng không chuyển thêm và liên hệ quản lý.`, link: `/thue/hoa-don/${invoiceId}` } });
  const bossId = await viewingBossId(tx);
  const staff = { kind, title: `${title} · Phòng ${c.room.code}` };
  await tx.notification.create({ data: { ...staff, userId: bossId, body: `${reason} Mở Giao dịch ngân hàng để xử lý.`, link: '/ql/giao-dich' } });
  const managerId = (await responsibleStaffIds(tx, [c.buildingId])).get(c.buildingId);
  if (managerId !== undefined && managerId !== bossId) {
    await tx.notification.create({ data: { ...staff, userId: managerId, body: `${reason} Boss xử lý khoản tiền này; hãy liên hệ người thuê.`, link: `/ql/hoa-don/${invoiceId}` } });
  }
}
