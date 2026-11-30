import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser, Roles } from '../../common/guards/auth.decorators.js';
import type { Paginated } from '../../common/pagination.js';
import { AccountsService, type AccountDetailView, type AccountRow } from './accounts.service.js';
import { AccountIdParamsDto, AccountsQueryDto } from './dto/accounts.dto.js';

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
}
