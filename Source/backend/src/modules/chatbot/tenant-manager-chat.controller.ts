import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import {
  ManagerChatHistoryQuery, ManagerChatIdParams, ManagerChatImageParams, OpenManagerChatDto,
  ReadManagerChatDto, SendManagerChatDto,
} from './dto/manager-chat.dto.js';
import { ManagerChatService } from './manager-chat.service.js';

// CHAT-50 (03/12/2026): any signed-in customer account, renting or not.
@Controller('me/chat/manager')
@Roles('TENANT', 'GUEST')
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
    return this.chat.history(user, params.id, query);
  }

  @Post(':id/messages')
  send(
    @CurrentUser() user: AuthUser,
    @Param() params: ManagerChatIdParams,
    @Body() dto: SendManagerChatDto,
  ) {
    return this.chat.sendMessage(user, params.id, dto);
  }

  @HttpCode(200)
  @Post(':id/read')
  markRead(
    @CurrentUser() user: AuthUser,
    @Param() params: ManagerChatIdParams,
    @Body() dto: ReadManagerChatDto,
  ) {
    return this.chat.markRead(user, params.id, dto.upToId);
  }

  @HttpCode(200)
  @Post(':id/photo-sign')
  signPhoto(@CurrentUser() user: AuthUser, @Param() params: ManagerChatIdParams) {
    return this.chat.signPhoto(user, params.id);
  }

  @Get(':id/messages/:messageId/image')
  photoUrl(@CurrentUser() user: AuthUser, @Param() params: ManagerChatImageParams) {
    return this.chat.photoUrl(user, params.id, params.messageId);
  }
}
