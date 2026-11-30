import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, NotContains } from 'class-validator';
import { PaginationQuery } from '../../../common/pagination.js';

// ACC-01..ACC-03 (D-52): the Boss's account list.
const QUERY_MSG = 'Từ khóa tìm kiếm không hợp lệ';
export const ACCOUNT_ROLES = ['GUEST', 'TENANT', 'MANAGER', 'BOSS'] as const;
export const ACCOUNT_STATES = ['ACTIVE', 'LOCKED', 'DELETED'] as const;
const SORT_VALUES = ['-createdAt', 'createdAt', 'fullName', '-fullName'] as const;

export class AccountsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsString({ message: QUERY_MSG })
  @NotContains('\0', { message: QUERY_MSG })
  @MaxLength(100, { message: 'Từ khóa tìm kiếm tối đa 100 ký tự' })
  q?: string;

  @IsOptional()
  @IsIn(ACCOUNT_ROLES, { message: 'Vai trò không hợp lệ' })
  role?: (typeof ACCOUNT_ROLES)[number];

  // Absent: every account except the deleted ones (ACC-03).
  @IsOptional()
  @IsIn(ACCOUNT_STATES, { message: 'Trạng thái tài khoản không hợp lệ' })
  state?: (typeof ACCOUNT_STATES)[number];

  @IsOptional()
  @IsIn(SORT_VALUES, { message: 'Thứ tự sắp xếp không hợp lệ' })
  sort?: (typeof SORT_VALUES)[number];
}

export class AccountIdParamsDto {
  @Type(() => Number)
  @IsInt({ message: 'Mã tài khoản không hợp lệ' })
  @Min(1, { message: 'Mã tài khoản không hợp lệ' })
  @Max(2147483647, { message: 'Mã tài khoản không hợp lệ' })
  id!: number;
}
