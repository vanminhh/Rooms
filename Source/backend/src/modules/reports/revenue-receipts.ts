import type { Prisma } from '@prisma/client';
import { collected, depositUsed } from './report-math.js';

// RPT-01: reports and public building rankings use the same income events.
export async function revenueReceipts(db: Prisma.TransactionClient, contract: Prisma.ContractWhereInput, dates: Prisma.DateTimeFilter) {
  const building = { select: { buildingId: true } } as const;
  const [payments, settlements] = await Promise.all([
    db.payment.findMany({
      where: { paidAt: dates, invoice: { contract, type: { in: ['MONTHLY', 'FINAL'] } } },
      select: { amount: true, paidAt: true, invoice: { select: { type: true, contract: building } } },
    }),
    db.settlement.findMany({
      where: { contract, createdAt: dates }, select: { deposit: true, net: true, createdAt: true, contract: building },
    }),
  ]);
  return [
    ...payments.map(p => ({ buildingId: p.invoice.contract.buildingId, date: p.paidAt, amount: collected(p.invoice.type, p.amount) })),
    ...settlements.map(s => ({ buildingId: s.contract.buildingId, date: s.createdAt, amount: depositUsed(s.deposit, s.net) })),
  ];
}
