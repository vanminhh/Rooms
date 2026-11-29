import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { clientAbortSignal } from './client-abort.js';
import { ChatRequestDto } from './dto/chat.dto.js';
import { StaffChatService } from './staff-chat.service.js';

// CHAT-20: signed-in BOSS and MANAGER only; POST so app.setup keeps Cache-Control: no-store.
@Controller('staff')
@Roles('BOSS', 'MANAGER')
export class StaffChatController {
  constructor(private readonly chat: StaffChatService) {}

  @HttpCode(200)
  @Post('chat')
  reply(
    @Body() dto: ChatRequestDto,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ reply: string }> {
    return this.chat.reply(dto, user, clientAbortSignal(res));
  }
}
