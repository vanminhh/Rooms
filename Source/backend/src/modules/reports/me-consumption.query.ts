import { NotFoundException } from '@nestjs/common';
import type { MeterKind } from '@prisma/client';
import { formatDateOnly } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import { issuedPeriod } from '../billing/billed-period.js';
import { periodUsage } from '../billing/issue-monthly.js';

// GET /me/consumption and the tenant assistant (CHAT-33): the caller's own electricity/water use by period (SCOPE-03).
export async function tenantConsumption(db: PrismaService, actor: AuthUser, query: { periods?: number; contractId?: number }) {
  const contract = await db.contract.findFirst({ where: { tenantId: actor.id,
    ...(query.contractId ? { id: query.contractId } : { status: 'ACTIVE' }) },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }], select: { id: true } });
  if (!contract) {
    if (query.contractId) throw new NotFoundException(ErrorCode.NOT_FOUND);
    return [];
  }
  const limit = query.periods ?? 6;
  const invoices = await db.invoice.findMany({ where: { contractId: contract.id, type: 'MONTHLY', ...issuedPeriod },
    orderBy: { periodNo: 'desc' }, take: limit + 1, select: {
      periodNo: true, periodStart: true, periodEnd: true, meterReadings: true,
      lines: { where: { kind: { in: ['ELECTRIC', 'WATER'] } }, select: { kind: true, meta: true } },
    } });
  if (!invoices.length) return [];
  const intermediate = await db.meterReading.findMany({ where: { contractId: contract.id, invoiceId: null },
    orderBy: [{ readOn: 'asc' }, { id: 'asc' }] });
  return invoices.slice(0, limit).map((bill, i) => {
    const used = (kind: MeterKind) => {
      const meta = bill.lines.find(l => l.kind === kind)?.meta;
      if (meta && typeof meta === 'object' && !Array.isArray(meta) && typeof meta.consumption === 'number') return meta.consumption;
      const previous = invoices[i + 1];
      const opening = bill.periodNo === 1 ? intermediate.find(r => r.kind === kind && r.isOpening)
        : previous?.periodNo === bill.periodNo - 1 ? previous.meterReadings.find(r => r.kind === kind) : undefined;
      return periodUsage(kind, opening, bill.meterReadings.find(r => r.kind === kind), intermediate)?.consumption ?? null;
    };
    return { contractId: contract.id, periodNo: bill.periodNo, periodStart: bill.periodStart && formatDateOnly(bill.periodStart),
      periodEnd: bill.periodEnd && formatDateOnly(bill.periodEnd), electricKwh: used('ELECTRIC'), waterM3: used('WATER') };
  }).reverse();
}
