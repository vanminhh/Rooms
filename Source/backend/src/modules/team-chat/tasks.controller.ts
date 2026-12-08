import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../../common/guards/auth.decorators.js';
import { CreateTaskDto, TasksQuery } from './dto/tasks.dto.js';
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
}
