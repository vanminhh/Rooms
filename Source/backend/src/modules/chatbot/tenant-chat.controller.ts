import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, TenantMeRoles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { localeOf } from '../../common/i18n/locale.js';
import { clientAbortSignal } from './client-abort.js';
import { ChatRequestDto } from './dto/chat.dto.js';
import { TenantChatService } from './tenant-chat.service.js';

// CHAT-30: signed-in tenants only (like every /me route); POST so app.setup keeps Cache-Control: no-store.
@Controller('me')
@TenantMeRoles()
export class TenantChatController {
  constructor(private readonly chat: TenantChatService) {}

  @HttpCode(200)
  @Post('chat')
  reply(
    @Body() dto: ChatRequestDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ reply: string }> {
    return this.chat.reply(dto, user, localeOf(req), clientAbortSignal(res));
  }
}
