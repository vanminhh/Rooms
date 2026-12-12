import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { Public } from '../../common/guards/auth.decorators.js';
import { PublicIdParamsDto, PublicInventoryQueryDto } from '../rooms/dto/public-rooms.dto.js';
import type { PublicBuildingDetail } from '../rooms/public.types.js';
import { PublicBuildingsService, type PublicLocation } from './public-buildings.service.js';

// Public building pages (BLD-05, PUB-01, PUB-02): no auth.
@Controller('public')
export class PublicBuildingsController {
  constructor(private readonly buildings: PublicBuildingsService) {}

  @Public()
  @Get('locations')
  locations(): Promise<PublicLocation[]> {
    return this.buildings.locations();
  }

  @Public()
  @Get('buildings')
  directory() {
    return this.buildings.directory();
  }

  // The model explorer polls a distinct uncached path so a new building appears promptly.
  @Public()
  @Get('buildings/live-directory')
  @Header('Cache-Control', 'no-store')
  liveDirectory() {
    return this.buildings.directory();
  }

  @Public()
  @Get('buildings/featured')
  featured() {
    return this.buildings.featured();
  }

  @Public()
  @Get('buildings/by-code/:code')
  @Header('Cache-Control', 'no-store')
  inventory(@Param('code') code: string): Promise<PublicBuildingDetail> {
    return this.buildings.detail({ code }, true);
  }

  @Public()
  @Get('buildings/:id')
  detail(@Param() params: PublicIdParamsDto, @Query() query: PublicInventoryQueryDto): Promise<PublicBuildingDetail> {
    return this.buildings.detail(params.id, query.includeInventory === 'true');
  }
}
