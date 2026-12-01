import { Body, Controller, Get, Ip, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { ContractIdParamsDto } from '../contracts/dto/contracts-query.dto.js';
import { CreateServiceInquiryDto, ServiceInquiriesQuery, UpdateServiceInquiryDto } from './service-inquiries.dto.js';
import { ServiceInquiriesService } from './service-inquiries.service.js';

@Controller('public/service-inquiries')
export class PublicServiceInquiriesController {
  constructor(private readonly inquiries: ServiceInquiriesService) {}
  @Public()
  @Post()
  create(@Body() dto: CreateServiceInquiryDto, @Ip() ip: string) {
    return this.inquiries.create(dto, ip);
  }
}

@Controller('service-inquiries')
@Roles('BOSS', 'MANAGER')
export class StaffServiceInquiriesController {
  constructor(private readonly inquiries: ServiceInquiriesService) {}
  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() query: ServiceInquiriesQuery) {
    return this.inquiries.list(actor, query);
  }
  @Patch(':id')
  update(@CurrentUser() actor: AuthUser, @Param() params: ContractIdParamsDto, @Body() dto: UpdateServiceInquiryDto, @Ip() ip: string) {
    return this.inquiries.update(actor, params.id, dto, ip);
  }
}
