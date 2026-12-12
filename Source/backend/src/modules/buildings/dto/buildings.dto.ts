import { Type, Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ServiceUnit, WaterMode } from '@prisma/client';
import { AMENITY_CODES } from '../../../common/catalog/catalog.js';
import { PaginationQuery } from '../../../common/pagination.js';
import { RateTierDto } from '../../pricing/dto/pricing.dto.js';
import { AddRoomImageDto } from '../../rooms/dto/rooms.dto.js';
import { OVERRIDABLE_KEYS, type OverridableKey } from '../../../common/settings/get-setting.js';

const CODE_MESSAGE = 'Mã tòa gồm 2–6 ký tự A–Z hoặc 0–9';
const REQUIRED_TEXT_MESSAGE = 'Vui lòng nhập nội dung';
const SORT_VALUES = ['-createdAt', 'createdAt', 'code', '-code', 'name', '-name'] as const;

export class BuildingIdParamsDto {
  @Type(() => Number)
  @IsInt({ message: 'Mã tòa không hợp lệ' })
  @Min(1, { message: 'Mã tòa không hợp lệ' })
  @Max(2147483647, { message: 'Mã tòa không hợp lệ' })
  id!: number;
}

export class BuildingsQueryDto extends PaginationQuery {
  @Type(() => Number)
  @IsOptional()
  @IsInt({ message: 'Mã tòa không hợp lệ' })
  @Min(1, { message: 'Mã tòa không hợp lệ' })
  @Max(2147483647, { message: 'Mã tòa không hợp lệ' })
  buildingId?: number;

  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsOptional()
  @IsBoolean({ message: 'Giá trị hiển thị tòa đã khóa không hợp lệ' })
  includeInactive?: boolean;

  @IsOptional()
  @IsIn(SORT_VALUES, { message: 'Thứ tự sắp xếp không hợp lệ' })
  sort?: (typeof SORT_VALUES)[number];
}

class BuildingPlanningDto {
  @IsOptional()
  @IsInt({ message: 'Số tầng phải là số nguyên dương' })
  @Min(1, { message: 'Số tầng phải là số nguyên dương' })
  @Max(2147483647)
  floorCount?: number | null;

  @IsOptional()
  @IsInt({ message: 'Số phòng dự kiến phải là số nguyên không âm' })
  @Min(0, { message: 'Số phòng dự kiến phải là số nguyên không âm' })
  @Max(2147483647)
  plannedRoomCount?: number | null;

  @IsOptional()
  @IsString({ message: 'Ghi chú nội bộ phải là chuỗi' })
  internalNote?: string | null;
}

export class SetupServiceDto {
  @IsString({ message: 'Tên dịch vụ không hợp lệ' })
  @IsNotEmpty({ message: 'Tên dịch vụ không hợp lệ' })
  @MaxLength(50, { message: 'Tên dịch vụ tối đa 50 ký tự' })
  name!: string;

  @IsEnum(ServiceUnit, { message: 'Đơn vị dịch vụ không hợp lệ' })
  unit!: ServiceUnit;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt({ message: 'Đơn giá dịch vụ không hợp lệ' })
  @Min(0, { message: 'Đơn giá dịch vụ không hợp lệ' })
  @Max(2147483647, { message: 'Đơn giá dịch vụ không hợp lệ' })
  unitPrice?: number;
}

export class SetupUtilityRateDto {
  @IsIn(['ELECTRIC', 'WATER'], { message: 'Loại đơn giá không hợp lệ' })
  kind!: 'ELECTRIC' | 'WATER';

  @IsArray({ message: 'Danh sách bậc giá không hợp lệ' })
  @ArrayMinSize(1, { message: 'Cần ít nhất một bậc giá' })
  @ValidateNested({ each: true })
  @Type(() => RateTierDto)
  tiers!: RateTierDto[];
}

export class SetupOverrideDto {
  @IsIn(OVERRIDABLE_KEYS, { message: 'Cài đặt riêng không hợp lệ' })
  key!: OverridableKey;

  @IsDefined({ message: 'Giá trị cài đặt không hợp lệ' })
  value!: unknown;
}

export class CreateBuildingDto extends BuildingPlanningDto {
  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Vĩ độ không hợp lệ' })
  @Min(-90, { message: 'Vĩ độ không hợp lệ' })
  @Max(90, { message: 'Vĩ độ không hợp lệ' })
  latitude!: number;

  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Kinh độ không hợp lệ' })
  @Min(-180, { message: 'Kinh độ không hợp lệ' })
  @Max(180, { message: 'Kinh độ không hợp lệ' })
  longitude!: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddRoomImageDto)
  photo?: AddRoomImageDto | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách cài đặt không hợp lệ' })
  @ArrayMaxSize(OVERRIDABLE_KEYS.length, { message: 'Chỉ hỗ trợ ba cài đặt riêng' })
  @ValidateNested({ each: true })
  @Type(() => SetupOverrideDto)
  settingOverrides?: SetupOverrideDto[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách dịch vụ không hợp lệ' })
  @ValidateNested({ each: true })
  @Type(() => SetupServiceDto)
  services?: SetupServiceDto[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách đơn giá không hợp lệ' })
  @ValidateNested({ each: true })
  @Type(() => SetupUtilityRateDto)
  utilityRates?: SetupUtilityRateDto[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: 'Trạng thái tòa không hợp lệ' })
  isActive?: boolean;

  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value))
  @IsString({ message: CODE_MESSAGE })
  @Matches(/^[A-Z0-9]{2,6}$/, { message: CODE_MESSAGE })
  code!: string;

  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @IsNotEmpty({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(100, { message: 'Tên tòa tối đa 100 ký tự' })
  name!: string;

  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @IsNotEmpty({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(255, { message: 'Địa chỉ tối đa 255 ký tự' })
  address!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(50, { message: 'Quận/huyện tối đa 50 ký tự' })
  district?: string;

  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @IsNotEmpty({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(50, { message: 'Phường/xã tối đa 50 ký tự' })
  ward!: string;

  @IsEnum(WaterMode, { message: 'Cách tính nước không hợp lệ' })
  waterMode!: WaterMode;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt({ message: 'Số ngày thu không hợp lệ' })
  @Min(1, { message: 'Số ngày thu phải từ 1 đến 31' })
  @Max(31, { message: 'Số ngày thu phải từ 1 đến 31' })
  dueDays?: number;

  @IsOptional()
  @IsInt({ message: 'Mã quản lý không hợp lệ' })
  @Min(1, { message: 'Mã quản lý không hợp lệ' })
  @Max(2147483647, { message: 'Mã quản lý không hợp lệ' })
  managerId?: number | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách tiện ích không hợp lệ' })
  @ArrayMaxSize(AMENITY_CODES.length, { message: 'Tiện ích không có trong danh mục' })
  @IsIn(AMENITY_CODES, { each: true, message: 'Tiện ích không có trong danh mục' })
  amenities?: string[];

  @IsOptional()
  @IsString({ message: 'Mô tả phải là chuỗi' })
  description?: string | null;
}

export class UpdateBuildingDto extends BuildingPlanningDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsISO8601({ strict: true }, { message: 'Phiên bản tòa không hợp lệ' })
  expectedUpdatedAt?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Vĩ độ không hợp lệ' })
  @Min(-90, { message: 'Vĩ độ không hợp lệ' })
  @Max(90, { message: 'Vĩ độ không hợp lệ' })
  latitude?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Kinh độ không hợp lệ' })
  @Min(-180, { message: 'Kinh độ không hợp lệ' })
  @Max(180, { message: 'Kinh độ không hợp lệ' })
  longitude?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddRoomImageDto)
  photo?: AddRoomImageDto | null;

  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value))
  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: CODE_MESSAGE })
  @Matches(/^[A-Z0-9]{2,6}$/, { message: CODE_MESSAGE })
  code?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @IsNotEmpty({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(100, { message: 'Tên tòa tối đa 100 ký tự' })
  name?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @IsNotEmpty({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(255, { message: 'Địa chỉ tối đa 255 ký tự' })
  address?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(50, { message: 'Quận/huyện tối đa 50 ký tự' })
  district?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: REQUIRED_TEXT_MESSAGE })
  @IsNotEmpty({ message: REQUIRED_TEXT_MESSAGE })
  @MaxLength(50, { message: 'Phường/xã tối đa 50 ký tự' })
  ward?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(WaterMode, { message: 'Cách tính nước không hợp lệ' })
  waterMode?: WaterMode;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt({ message: 'Số ngày thu không hợp lệ' })
  @Min(1, { message: 'Số ngày thu phải từ 1 đến 31' })
  @Max(31, { message: 'Số ngày thu phải từ 1 đến 31' })
  dueDays?: number;

  @IsOptional()
  @IsInt({ message: 'Mã quản lý không hợp lệ' })
  @Min(1, { message: 'Mã quản lý không hợp lệ' })
  @Max(2147483647, { message: 'Mã quản lý không hợp lệ' })
  managerId?: number | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách tiện ích không hợp lệ' })
  @ArrayMaxSize(AMENITY_CODES.length, { message: 'Tiện ích không có trong danh mục' })
  @IsIn(AMENITY_CODES, { each: true, message: 'Tiện ích không có trong danh mục' })
  amenities?: string[];

  @IsOptional()
  @IsString({ message: 'Mô tả phải là chuỗi' })
  description?: string | null;

  // BLD-08, OQ-1: the only accepted value is [], the "Xóa tiện ích cũ" command; old free text is never edited item by item.
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Tiện ích cũ chỉ có thể được xóa hết' })
  @ArrayMaxSize(0, { message: 'Tiện ích cũ chỉ có thể được xóa hết' })
  legacyAmenities?: string[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: 'Trạng thái tòa không hợp lệ' })
  isActive?: boolean;
}


