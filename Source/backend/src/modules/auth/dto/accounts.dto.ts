import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, NotContains, ValidateIf } from 'class-validator';
import { PASSWORD_MIN_LENGTH } from '../../../common/crypto/password.js';
import { ACCOUNT_PHONE_RE } from '../../../common/deleted-account.js';
import { PaginationQuery } from '../../../common/pagination.js';
import { BirthDateField, GenderField, type GenderValue } from '../profile.js';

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

  // ACC-12: the managers of this building and its tenants with a HOLD or ACTIVE contract.
  @Type(() => Number)
  @IsOptional()
  @IsInt({ message: 'Mã tòa không hợp lệ' })
  @Min(1, { message: 'Mã tòa không hợp lệ' })
  @Max(2147483647, { message: 'Mã tòa không hợp lệ' })
  buildingId?: number;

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

// ACC-04, ACC-05. undefined = leave as is; `email: null` clears it (not for a GUEST, checked in the service).
export class UpdateAccountDto {
  @IsOptional()
  @Matches(/^0[0-9]{9}$/, { message: 'Số điện thoại không hợp lệ' })
  contactPhone?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  emailVerified?: boolean;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsEmail()
  @MaxLength(255)
  expectedEmail?: string | null;

  @ValidateIf((_object, value) => value !== undefined) // null is refused, not ignored
  @IsString({ message: 'Vui lòng nhập họ và tên' })
  @Matches(/\S/, { message: 'Vui lòng nhập họ và tên' })
  @MaxLength(100, { message: 'Họ và tên tối đa 100 ký tự' })
  fullName?: string;

  @ValidateIf((_object, value) => value !== undefined) // null is refused, not ignored
  @Matches(ACCOUNT_PHONE_RE, { message: 'Số điện thoại không hợp lệ' })
  phone?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(255, { message: 'Email không hợp lệ' })
  email?: string | null;

  @ValidateIf((_object, value) => value !== undefined) // null is refused, not ignored
  @IsBoolean({ message: 'Trạng thái tài khoản không hợp lệ' })
  isActive?: boolean;

  // ACC-15: null clears.
  @GenderField()
  gender?: GenderValue | null;

  @BirthDateField()
  dateOfBirth?: string | null;
}

// ACC-07: an omitted password keeps automatic generation.
const PASSWORD_MSG = `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`;

export class ResetAccountPasswordDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: PASSWORD_MSG })
  @MinLength(PASSWORD_MIN_LENGTH, { message: PASSWORD_MSG })
  temporaryPassword?: string;
}

// ACC-10: an audit row id (BigInt, sent as a string by GET /audit-logs).
export class AccountHistoryParamsDto extends AccountIdParamsDto {
  @Matches(/^[1-9][0-9]{0,18}$/, { message: 'Mã lịch sử không hợp lệ' })
  logId!: string;
}

export class EmailVerificationDto {
  @IsEmail()
  @MaxLength(255)
  expectedEmail!: string;

  @IsBoolean()
  emailVerified!: boolean;
}
