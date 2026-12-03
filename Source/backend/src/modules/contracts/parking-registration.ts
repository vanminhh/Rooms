import type { Prisma, VehicleType } from '@prisma/client';

// D-07, SVC-01/05: these catalog names identify the two configured types for tenant registration.
const vehicleTypesByServiceName = new Map<string, VehicleType>([
  ['Gửi xe máy', 'MOTORBIKE'],
  ['Gửi xe điện', 'E_BIKE'],
]);

export function parkingVehicleType(serviceName: string) {
  return vehicleTypesByServiceName.get(serviceName);
}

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
  return {
    buildingId, unit: 'VEHICLE', isActive: true, name: { in: [...vehicleTypesByServiceName.keys()] },
    ratePlans: { some: parkingRateWhere(periodStart) },
  };
}
