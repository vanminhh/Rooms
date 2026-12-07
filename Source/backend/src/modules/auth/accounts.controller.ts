import { Body, Controller, Delete, Get, HttpCode, Ip, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser, Roles } from '../../common/guards/auth.decorators.js';
import type { Paginated } from '../../common/pagination.js';
import { AccountsService, type AccountDetailView, type AccountRow } from './accounts.service.js';
import { AccountHistoryParamsDto, AccountIdParamsDto, AccountsQueryDto, EmailVerificationDto, ResetAccountPasswordDto, UpdateAccountDto } from './dto/accounts.dto.js';

// ACC-01 (D-52): Boss only. Looking writes no audit (ACC-09).
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Roles('BOSS')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: AccountsQueryDto): Promise<Paginated<AccountRow>> {
    return this.accounts.list(user, query);
  }

  @Roles('BOSS')
  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param() params: AccountIdParamsDto): Promise<AccountDetailView> {
    return this.accounts.detail(user, params.id);
  }

  // ACC-04 edit name / phone / email, ACC-05 lock / unlock.
  @Roles('BOSS')
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param() params: AccountIdParamsDto,
    @Body() dto: UpdateAccountDto,
    @Ip() ip: string,
  ): Promise<AccountDetailView> {
    return this.accounts.update(user, params.id, dto, ip);
  }

  @Roles('MANAGER')
  @Get(':id/email-verification')
  readVerification(@CurrentUser() actor: AuthUser, @Param() params: AccountIdParamsDto) {
    return this.accounts.tenantVerification(actor, params.id);
  }

  @Roles('MANAGER')
  @Patch(':id/email-verification')
  verifyTenant(@CurrentUser() actor: AuthUser, @Param() params: AccountIdParamsDto,
    @Body() dto: EmailVerificationDto, @Ip() ip: string) {
    return this.accounts.tenantVerification(actor, params.id, dto, ip);
  }

  // ACC-06: the page asks the phone to be typed again before it calls this.
  @Roles('BOSS')
  @HttpCode(200)
  @Post(':id/delete')
  async remove(@CurrentUser() user: AuthUser, @Param() params: AccountIdParamsDto, @Ip() ip: string): Promise<null> {
    await this.accounts.remove(user, params.id, ip);
    return null;
  }

  // ACC-07
  @Roles('BOSS')
  @HttpCode(200)
  @Post(':id/reset-password')
  resetPassword(
    @CurrentUser() user: AuthUser,
    @Param() params: AccountIdParamsDto,
    @Body() dto: ResetAccountPasswordDto,
    @Ip() ip: string,
  ): Promise<{ temporaryPassword: string }> {
    return this.accounts.resetPassword(user, params.id, dto, ip);
  }

  // ACC-10
  @Roles('BOSS')
  @Delete(':id/history/:logId')
  async deleteHistoryEntry(@CurrentUser() user: AuthUser, @Param() params: AccountHistoryParamsDto): Promise<null> {
    await this.accounts.deleteHistoryEntry(user, params.id, params.logId);
    return null;
  }

  @Roles('BOSS')
  @Delete(':id/history')
  clearHistory(@CurrentUser() user: AuthUser, @Param() params: AccountIdParamsDto): Promise<{ count: number }> {
    return this.accounts.clearHistory(user, params.id);
  }
}
