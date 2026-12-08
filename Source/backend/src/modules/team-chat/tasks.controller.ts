import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { CreateTaskDto, TasksQuery, UpdateTaskDto } from './dto/tasks.dto.js';
import { TeamIdParams } from './dto/team-chat.dto.js';
import { TasksService } from './tasks.service.js';

@Controller('staff/tasks')
@Roles('BOSS', 'MANAGER', 'TENANT', 'GUEST')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: TasksQuery) {
    return this.tasks.list(user, query);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(user, params.id, dto);
  }

  @HttpCode(200)
  @Post(':id/done')
  markDone(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.tasks.markDone(user, params.id);
  }

  @HttpCode(200)
  @Post(':id/undone')
  markUndone(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.tasks.markUndone(user, params.id);
  }

  @HttpCode(200)
  @Post(':id/stop')
  stop(@CurrentUser() user: AuthUser, @Param() params: TeamIdParams) {
    return this.tasks.stop(user, params.id);
  }
}
