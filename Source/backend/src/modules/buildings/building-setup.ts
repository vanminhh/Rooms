import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma, ServiceUnit } from '@prisma/client';
import { formatDateOnly, todayHanoi } from '../../common/date/today.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { ratePlanFieldErrors } from '../pricing/dto/pricing.dto.js';
import { settingValue } from '../settings/admin-settings.controller.js';
import { OVERRIDABLE_KEYS, type OverridableKey } from '../../common/settings/get-setting.js';
import type { CreateBuildingDto } from './dto/buildings.dto.js';

export type BuildingSetupResult = {
  services: Array<{ id: number; name: string; unit: ServiceUnit; ratePlanId: number | null }>;
  utilityRates: Array<{ kind: 'ELECTRIC' | 'WATER'; ratePlanId: number }>;
  overrides: OverridableKey[];
};

// BLD-10/RATE-07: the building and its entire setup are new in this same
// transaction. Batch the standard PRC-04 proposal, approval and audit states to
// keep remote DB round trips bounded even when many services are supplied.
export async function createBuildingSetup(
  tx: Prisma.TransactionClient, actor: AuthUser, buildingId: number,
  dto: Pick<CreateBuildingDto, 'services' | 'utilityRates' | 'settingOverrides'>, ip?: string,
): Promise<BuildingSetupResult> {
  if (actor.role !== 'BOSS') throw new ForbiddenException(ErrorCode.FORBIDDEN);
  const services = dto.services ?? [];
  const utilityRates = dto.utilityRates ?? [];
  const settingOverrides = dto.settingOverrides ?? [];
  const seenOverrides = new Set<string>();
  const overrides = settingOverrides.map((item, index) => {
    if (!OVERRIDABLE_KEYS.includes(item.key)) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
      fields: { [`settingOverrides[${index}].key`]: 'Cài đặt riêng không hợp lệ' } });
    if (seenOverrides.has(item.key)) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
      fields: { [`settingOverrides[${index}].key`]: 'Cài đặt đã có trong danh sách' } });
    seenOverrides.add(item.key);
    try { return { key: item.key, value: settingValue(item.key, item.value) }; }
    catch (error) {
      if (error instanceof BadRequestException) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
        fields: { [`settingOverrides[${index}].value`]: 'Giá trị cài đặt không hợp lệ' } });
      throw error;
    }
  });
  const names = new Set<string>();
  for (const [index, item] of services.entries()) {
    if (names.has(item.name)) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
      fields: { [`services[${index}].name`]: 'Tên dịch vụ đã được sử dụng trong tòa' } });
    names.add(item.name);
  }
  const kinds = new Set<string>();
  for (const [index, item] of utilityRates.entries()) {
    if (kinds.has(item.kind)) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
      fields: { [`utilityRates[${index}].kind`]: 'Loại đơn giá đã có trong danh sách' } });
    kinds.add(item.kind);
    const errors = ratePlanFieldErrors({ buildingId, kind: item.kind, effectiveFrom: formatDateOnly(todayHanoi()), tiers: item.tiers });
    if (errors) throw new BadRequestException({ code: ErrorCode.VALIDATION_FAILED,
      fields: Object.fromEntries(Object.entries(errors).map(([key, message]) => [`utilityRates[${index}].${key}`, message])) });
  }

  const created = services.length ? await tx.service.createManyAndReturn({
    data: services.map(({ name, unit }) => ({ buildingId, name, unit })), select: { id: true, name: true, unit: true },
  }) : [];
  const byName = new Map(created.map(service => [service.name, service]));
  const today = todayHanoi();
  const date = formatDateOnly(today);
  const plans = [
    ...services.flatMap(item => item.unitPrice === undefined ? [] : [{
      kind: 'SERVICE' as const, serviceId: byName.get(item.name)!.id,
      tiers: [{ tierNo: 1, upTo: null, unitPrice: item.unitPrice }],
    }]),
    ...utilityRates.map(item => ({ kind: item.kind, serviceId: null, tiers: item.tiers })),
  ];
  const proposals = plans.length ? await tx.ratePlan.createManyAndReturn({
    data: plans.map(({ kind, serviceId }) => ({ buildingId, kind, serviceId, effectiveFrom: today, status: 'PENDING', proposedById: actor.id })),
    select: { id: true, kind: true, serviceId: true },
  }) : [];
  const key = (kind: string, serviceId: number | null) => `${kind}:${serviceId ?? ''}`;
  const byKey = new Map(proposals.map(item => [key(item.kind, item.serviceId), item.id]));
  if (plans.length) {
    await tx.rateTier.createMany({ data: plans.flatMap(item => item.tiers.map(tier => ({
      ratePlanId: byKey.get(key(item.kind, item.serviceId))!, tierNo: tier.tierNo, upTo: tier.upTo, unitPrice: tier.unitPrice,
    }))) });
    const approved = await tx.ratePlan.updateMany({ where: { id: { in: proposals.map(item => item.id) }, status: 'PENDING' },
      data: { status: 'APPROVED', reviewedById: actor.id, reviewedAt: new Date() } });
    if (approved.count !== plans.length) throw new ConflictException(ErrorCode.CONFLICT_STATE);
    await tx.auditLog.createMany({ data: plans.flatMap(item => {
      const id = byKey.get(key(item.kind, item.serviceId))!;
      const tiers = item.tiers.map(tier => ({ tierNo: tier.tierNo, upTo: tier.upTo, unitPrice: tier.unitPrice }));
      return [
        { actorId: actor.id, action: 'price.propose', entity: 'rate_plan', entityId: id, ip: ip ?? null,
          after: { buildingId, kind: item.kind, serviceId: item.serviceId, effectiveFrom: date, status: 'PENDING', reason: null, tiers } },
        { actorId: actor.id, action: 'price.approve', entity: 'rate_plan', entityId: id, ip: ip ?? null,
          before: { status: 'PENDING' }, after: { status: 'APPROVED', buildingId, kind: item.kind, serviceId: item.serviceId, effectiveFrom: date } },
      ];
    }) });
  }
  if (overrides.length) {
    await tx.buildingSetting.createMany({ data: overrides.map(({ key, value }) => ({ buildingId, key, value, updatedById: actor.id })) });
    await tx.auditLog.createMany({ data: overrides.map(({ key, value }) => ({ actorId: actor.id, action: 'settings.change',
      entity: 'setting', entityId: buildingId, ip: ip ?? null, before: { buildingId, key, value: null }, after: { buildingId, key, value } })) });
  }
  return {
    services: services.map(item => ({ ...byName.get(item.name)!,
      ratePlanId: item.unitPrice === undefined ? null : byKey.get(key('SERVICE', byName.get(item.name)!.id))! })),
    utilityRates: utilityRates.map(item => ({ kind: item.kind, ratePlanId: byKey.get(key(item.kind, null))! })),
    overrides: overrides.map(item => item.key),
  };
}
