import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { RenameTeamBotDto, SendTeamMessageDto, TeamHistoryQuery, TeamIdParams, TeamPhotoParams, TeamReadDto, TeamThreadsQuery } from './dto/team-chat.dto.js';
import { TeamChatService } from './team-chat.service.js';
import { TeamProposalsService } from './team-proposals.service.js';
import { TeamMembersService } from './team-members.service.js';

// TEAM-01: every signed-in role reaches the service, which answers NOT_FOUND to anyone outside the team.
@Controller('staff/team')
@Roles('BOSS', 'MANAGER', 'TENANT', 'GUEST')
export class TeamChatController {
  constructor(private readonly team: TeamChatService, private readonly proposals: TeamProposalsService,
    private readonly members: TeamMembersService) {}

  @Get('members')
  listMembers(@CurrentUser() user: AuthUser) {
    return this.members.list(user);
  }

  @Get('contacts')
  listContacts(@CurrentUser() user: AuthUser) {
    return this.members.contacts(user);
  }

  @HttpCode(200)
  @Post('members/:id')
  addMember(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.members.add(user, params.id);
  }

  @HttpCode(200)
  @Post('members/:id/remove')
  removeMember(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.members.remove(user, params.id);
  }

  @Get('threads')
  threads(@CurrentUser() user: AuthUser, @Query() query: TeamThreadsQuery) {
    return this.team.threads(user, query.includeDirect === 'true');
  }

  @HttpCode(200)
  @Post('threads/direct/:id')
  openDirect(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.team.openDirect(user, params.id);
  }

  @Get('threads/:id/messages')
  history(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams, @Query() query: TeamHistoryQuery) {
    return this.team.history(user, params.id, query);
  }

  @Patch('threads/:id/bot-name')
  renameBot(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams, @Body() dto: RenameTeamBotDto) {
    return this.team.renameBot(user, params.id, dto.name);
  }

  @Post('messages')
  send(@CurrentUser() user: AuthUser, @Body() dto: SendTeamMessageDto) {
    return this.team.send(user, dto);
  }

  @Post('threads/:id/messages')
  sendToThread(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams, @Body() input: unknown) {
    return this.team.sendToThread(user, params.id, input);
  }

  @HttpCode(200)
  @Post('threads/:id/read')
  markRead(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams, @Body() dto: TeamReadDto) {
    return this.team.markRead(user, params.id, dto.throughMessageId);
  }

  @HttpCode(200)
  @Post('proposals/:id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.proposals.confirm(user, params.id);
  }

  @HttpCode(200)
  @Post('proposals/:id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.proposals.cancel(user, params.id);
  }

  @HttpCode(200)
  @Post('photo-sign')
  signPhoto(@CurrentUser() user: AuthUser) {
    return this.team.signPhoto(user);
  }

  @HttpCode(200)
  @Post('threads/:id/photo-sign')
  signDirectPhoto(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.team.signDirectPhoto(user, params.id);
  }

  @Get('messages/:id/image')
  photoUrl(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.team.photoUrl(user, params.id);
  }

  @Get('messages/:id/images/:position')
  photoAt(@CurrentUser() user: AuthUser, @Param() params: TeamPhotoParams) {
    return this.team.photoUrl(user, params.id, params.position);
  }
}
