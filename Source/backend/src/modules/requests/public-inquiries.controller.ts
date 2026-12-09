import { Body, Controller, Get, Ip, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { ContractIdParamsDto } from '../contracts/dto/contracts-query.dto.js';
import { CreatePublicInquiryDto, PublicInquiriesQuery } from './public-inquiries.dto.js';
import { PublicInquiriesService } from './public-inquiries.service.js';

@Controller('public/inquiries')
export class PublicInquiriesController {
  constructor(private readonly inquiries: PublicInquiriesService) {}

  @Public()
  @Post()
  create(@Body() dto: CreatePublicInquiryDto, @Ip() ip: string) {
    return this.inquiries.create(dto, ip);
  }
}

@Controller('staff/inquiries')
@Roles('BOSS', 'MANAGER')
export class StaffInquiriesController {
  constructor(private readonly inquiries: PublicInquiriesService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() query: PublicInquiriesQuery) {
    return this.inquiries.list(actor, query);
  }

  @Patch(':id/handle')
  handle(@CurrentUser() actor: AuthUser, @Param() params: ContractIdParamsDto) {
    return this.inquiries.handle(actor, params.id);
  }
}
