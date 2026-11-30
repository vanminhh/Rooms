import { Body, Controller, Get, Ip, Param, Patch, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser, Roles } from '../../common/guards/auth.decorators.js';
import type { Paginated } from '../../common/pagination.js';
import { AccountsService, type AccountDetailView, type AccountRow } from './accounts.service.js';
import { AccountIdParamsDto, AccountsQueryDto, UpdateAccountDto } from './dto/accounts.dto.js';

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
}
