import { Module } from '@nestjs/common';
import { TeamChatEvents } from './team-chat.events.js';

@Module({ providers: [TeamChatEvents], exports: [TeamChatEvents] })
export class TeamChatEventsModule {}
