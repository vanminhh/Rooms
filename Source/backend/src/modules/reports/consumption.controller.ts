import { Controller, Get, Header, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { CurrentUser, TenantMeRoles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { tenantConsumption } from './me-consumption.query.js';

class ConsumptionQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(6) periods?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) contractId?: number;
}

@Controller('me/consumption')
@TenantMeRoles()
export class ConsumptionController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() actor: AuthUser, @Query() query: ConsumptionQuery) {
    return tenantConsumption(this.db, actor, query);
  }
}
