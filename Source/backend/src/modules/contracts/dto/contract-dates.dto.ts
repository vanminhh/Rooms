import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, NotContains, ValidateBy } from 'class-validator';
import { parseDateOnly } from '../../../common/date/today.js';

export class ContractDatesQueryDto {
  @ValidateBy({ name: 'contractPreviewDate', validator: {
    validate: (value: unknown) => typeof value === 'string' && parseDateOnly(value) !== null,
  } }, { message: 'Ngày vào ở không hợp lệ' })
  startDate: string;

  @Type(() => Number)
  @IsInt({ message: 'Thời hạn phải là số tháng nguyên' })
  @Max(2147483647, { message: 'Thời hạn hợp đồng không hợp lệ' })
  termMonths: number;
}

// CON-23: the signer lookup of the create form. Fewer than 3 characters answers an empty list (checked in the service).
export class SignerLookupQueryDto {
  @IsOptional()
  @IsString({ message: 'Từ khóa tìm kiếm không hợp lệ' })
  @NotContains('\0', { message: 'Từ khóa tìm kiếm không hợp lệ' })
  @MaxLength(100, { message: 'Từ khóa tìm kiếm tối đa 100 ký tự' })
  q?: string;
}
