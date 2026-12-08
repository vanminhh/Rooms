import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsString, Length, Matches, Max, Min, NotContains, ValidateIf } from 'class-validator';

const MAX_ID = 2_147_483_647;
const ID_MESSAGE = 'Mã không hợp lệ';
const TITLE_MESSAGE = 'Tên việc phải có từ 1 đến 200 ký tự và không chứa ký tự NUL';
export const TASK_REPEATS = ['NONE', 'DAILY'] as const;
export const TASK_GROUPS = ['today', 'overdue', 'upcoming'] as const;
export type TaskGroup = typeof TASK_GROUPS[number];

export class CreateTaskDto {
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  assigneeId!: number;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  buildingId?: number;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: TITLE_MESSAGE })
  @Length(1, 200, { message: TITLE_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: TITLE_MESSAGE })
  title!: string;

  @IsIn(TASK_REPEATS, { message: 'Kiểu lặp lại không hợp lệ' })
  repeat!: typeof TASK_REPEATS[number];

  @ValidateIf((_dto, value) => value !== undefined)
  @IsString({ message: 'Hạn không hợp lệ' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Hạn không hợp lệ' })
  dueDate?: string;
}

export class TasksQuery {
  @ValidateIf((_dto, value) => value !== undefined)
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  assigneeId?: number;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsIn(TASK_GROUPS, { message: 'Nhóm việc không hợp lệ' })
  view?: TaskGroup;
}

export class UpdateTaskDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: TITLE_MESSAGE })
  @Length(1, 200, { message: TITLE_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: TITLE_MESSAGE })
  title?: string;

  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  buildingId?: number | null;

  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsString({ message: 'Hạn không hợp lệ' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Hạn không hợp lệ' })
  dueDate?: string | null;
}
