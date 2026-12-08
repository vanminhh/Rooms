import { IsBoolean, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { UpdateTaskDto } from './tasks.dto.js';

export class TeamTaskIdDto {
  @IsInt({ message: 'Mã việc không hợp lệ' })
  @Min(1, { message: 'Mã việc không hợp lệ' })
  @Max(2_147_483_647, { message: 'Mã việc không hợp lệ' })
  taskId!: number;
}

export class ProposeTaskChangeDto extends UpdateTaskDto {
  @IsInt({ message: 'Mã việc không hợp lệ' })
  @Min(1, { message: 'Mã việc không hợp lệ' })
  @Max(2_147_483_647, { message: 'Mã việc không hợp lệ' })
  taskId!: number;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean({ message: 'Trạng thái dừng không hợp lệ' })
  stop?: boolean;
}
