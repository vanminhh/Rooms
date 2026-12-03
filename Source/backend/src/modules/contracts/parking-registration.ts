import type { Prisma } from '@prisma/client';

// RATE-04 / D-41: a month starts on the first day, except for the contract's first partial month.
export function parkingPeriodStart(contract: { status: string; startDate: Date; endDate: Date }, registeredAt: Date) {
  if ((contract.status !== 'ACTIVE' && contract.status !== 'HOLD') || registeredAt > contract.endDate) return null;
  if (registeredAt <= contract.startDate) return contract.startDate;
  const monthStart = new Date(Date.UTC(registeredAt.getUTCFullYear(), registeredAt.getUTCMonth(), 1));
  return monthStart < contract.startDate ? contract.startDate : monthStart;
}

export function parkingRateWhere(periodStart: Date): Prisma.RatePlanWhereInput {
  return { kind: 'SERVICE', status: 'APPROVED', effectiveFrom: { lte: periodStart } };
}

export function parkingOptionWhere(buildingId: number, periodStart: Date): Prisma.ServiceWhereInput {
  return { buildingId, unit: 'VEHICLE', isActive: true, ratePlans: { some: parkingRateWhere(periodStart) } };
}
