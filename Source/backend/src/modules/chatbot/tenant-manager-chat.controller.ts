import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, TenantMeRoles, type AuthUser } from '../../common/guards/auth.decorators.js';
import {
  ManagerChatHistoryQuery, ManagerChatIdParams, OpenManagerChatDto, ReadManagerChatDto, SendManagerChatDto,
} from './dto/manager-chat.dto.js';
import { ManagerChatService } from './manager-chat.service.js';

@Controller('me/chat/manager')
@TenantMeRoles()
export class TenantManagerChatController {
  constructor(private readonly chat: ManagerChatService) {}

  @Get()
  state(@CurrentUser() user: AuthUser) {
    return this.chat.tenantState(user.id);
  }

  @HttpCode(200)
  @Post()
  open(@CurrentUser() user: AuthUser, @Body() dto: OpenManagerChatDto) {
    return this.chat.openTenantChat(user.id, dto.source);
  }

  @Get(':id/messages')
  history(
    @CurrentUser() user: AuthUser,
    @Param() params: ManagerChatIdParams,
    @Query() query: ManagerChatHistoryQuery,
  ) {
    return this.chat.tenantHistory(user.id, params.id, query);
  }

  @Post(':id/messages')
  send(
    @CurrentUser() user: AuthUser,
    @Param() params: ManagerChatIdParams,
    @Body() dto: SendManagerChatDto,
  ) {
    return this.chat.sendTenantMessage(user.id, params.id, dto.body);
  }

  @HttpCode(200)
  @Post(':id/read')
  markRead(
    @CurrentUser() user: AuthUser,
    @Param() params: ManagerChatIdParams,
    @Body() dto: ReadManagerChatDto,
  ) {
    return this.chat.markTenantRead(user.id, params.id, dto.upToId);
  }
}
