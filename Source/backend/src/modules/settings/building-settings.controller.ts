import { Body, Controller, Delete, Get, Header, Ip, NotFoundException, Param, Patch } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsDefined, IsIn } from 'class-validator';
import { ErrorCode } from '../../common/errors/error-code.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { getBuildingSettingRows, OVERRIDABLE_KEYS, type OverridableKey } from '../../common/settings/get-setting.js';
import { AuditService } from '../audit/audit.service.js';
import { BuildingIdParamsDto } from '../buildings/dto/buildings.dto.js';
import { readableSetting, settingValue } from './admin-settings.controller.js';

class BuildingSettingUpdate {
  @IsIn(OVERRIDABLE_KEYS) key!: OverridableKey;
  @IsDefined() value!: unknown;
}

class BuildingSettingParams extends BuildingIdParamsDto {
  @IsIn(OVERRIDABLE_KEYS) key!: OverridableKey;
}

@Controller('buildings/:id/settings')
@Roles('BOSS')
export class BuildingSettingsController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async view(db: Prisma.TransactionClient, buildingId: number) {
    if (!await db.building.findUnique({ where: { id: buildingId }, select: { id: true } })) throw new NotFoundException(ErrorCode.NOT_FOUND);
    // Read both layers in one snapshot so the panel cannot show a mixed account/source.
    const rows = await getBuildingSettingRows(db, buildingId);
    return Object.fromEntries(rows.map(row => [row.key, {
      source: row.hasOverride ? 'BUILDING' : 'GLOBAL', value: readableSetting(row.key, row.value),
    }]));
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param() params: BuildingIdParamsDto) { return this.view(this.db, params.id); }

  @Patch()
  update(@CurrentUser() actor: AuthUser, @Param() params: BuildingIdParamsDto, @Body() dto: BuildingSettingUpdate, @Ip() ip: string) {
    const value = settingValue(dto.key, dto.value);
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`building-settings:${params.id}`}), hashtext(${dto.key}))`;
      if (!await tx.building.findUnique({ where: { id: params.id }, select: { id: true } })) throw new NotFoundException(ErrorCode.NOT_FOUND);
      const where = { buildingId_key: { buildingId: params.id, key: dto.key } };
      const old = await tx.buildingSetting.findUnique({ where, select: { value: true } });
      await tx.buildingSetting.upsert({ where, create: { buildingId: params.id, key: dto.key, value, updatedById: actor.id },
        update: { value, updatedById: actor.id } });
      await this.audit.log(actor.id, 'settings.change', 'setting', params.id,
        { buildingId: params.id, key: dto.key, value: old ? readableSetting(dto.key, old.value) as Prisma.InputJsonValue : null },
        { buildingId: params.id, key: dto.key, value }, ip, tx);
      return this.view(tx, params.id);
    });
  }

  @Delete(':key')
  remove(@CurrentUser() actor: AuthUser, @Param() params: BuildingSettingParams, @Ip() ip: string) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`building-settings:${params.id}`}), hashtext(${params.key}))`;
      if (!await tx.building.findUnique({ where: { id: params.id }, select: { id: true } })) throw new NotFoundException(ErrorCode.NOT_FOUND);
      const where = { buildingId_key: { buildingId: params.id, key: params.key } };
      const old = await tx.buildingSetting.findUnique({ where, select: { value: true } });
      if (old) {
        await tx.buildingSetting.delete({ where });
        await this.audit.log(actor.id, 'settings.change', 'setting', params.id,
          { buildingId: params.id, key: params.key, value: readableSetting(params.key, old.value) as Prisma.InputJsonValue },
          { buildingId: params.id, key: params.key, value: null }, ip, tx);
      }
      return this.view(tx, params.id);
    });
  }
}
