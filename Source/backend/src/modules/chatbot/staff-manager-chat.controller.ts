import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import {
  ManagerChatHistoryQuery, ManagerChatIdParams, ManagerChatImageParams, ManagerChatInboxQuery,
  ReadManagerChatDto, SendManagerChatDto,
} from './dto/manager-chat.dto.js';
import { ManagerChatService } from './manager-chat.service.js';

@Controller('staff/chat/conversations')
@Roles('BOSS', 'MANAGER')
export class StaffManagerChatController {
  constructor(private readonly chat: ManagerChatService) {}

  @Get()
  inbox(@CurrentUser() user: AuthUser, @Query() query: ManagerChatInboxQuery) {
    return this.chat.staffInbox(user, query);
  }

  @Get(':id/messages')
  history(
    @CurrentUser() user: AuthUser, @Param() params: ManagerChatIdParams, @Query() query: ManagerChatHistoryQuery,
  ) {
    return this.chat.history(user, params.id, query);
  }

  @Post(':id/messages')
  send(@CurrentUser() user: AuthUser, @Param() params: ManagerChatIdParams, @Body() dto: SendManagerChatDto) {
    return this.chat.sendMessage(user, params.id, dto);
  }

  @HttpCode(200)
  @Post(':id/read')
  markRead(@CurrentUser() user: AuthUser, @Param() params: ManagerChatIdParams, @Body() dto: ReadManagerChatDto) {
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
