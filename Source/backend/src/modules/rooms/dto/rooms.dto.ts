import type { RoomType, RoomTypeLabel } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  Allow, ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString,
  Max, MaxLength, Min, MinLength, ValidateIf,
} from 'class-validator';
import { ROOM_FILTER_CODES, ROOM_TYPE_CODES } from '../../../common/catalog/catalog.js';
import { PaginationQuery } from '../../../common/pagination.js';

const ROOM_ID_MESSAGE = 'Mã phòng không hợp lệ';

export class RoomIdParamsDto {
  @Type(() => Number)
  @IsInt({ message: ROOM_ID_MESSAGE })
  @Min(1, { message: ROOM_ID_MESSAGE })
  @Max(2147483647, { message: ROOM_ID_MESSAGE })
  id!: number;
}

export class RoomImageIdParamsDto extends RoomIdParamsDto {
  @Type(() => Number)
  @IsInt({ message: 'Mã ảnh không hợp lệ' })
  @Min(1, { message: 'Mã ảnh không hợp lệ' })
  @Max(2147483647, { message: 'Mã ảnh không hợp lệ' })
  imageId!: number;
}

export class AddRoomImageDto {
  @IsString({ message: 'Mã tài sản Cloudinary không hợp lệ' })
  @MinLength(1, { message: 'Mã tài sản Cloudinary không hợp lệ' })
  assetId!: string;

  @IsString({ message: 'Mã ảnh Cloudinary không hợp lệ' })
  @MinLength(1, { message: 'Mã ảnh Cloudinary không hợp lệ' })
  publicId!: string;

  @Type(() => Number)
  @IsInt({ message: 'Phiên bản ảnh không hợp lệ' })
  @Min(1, { message: 'Phiên bản ảnh không hợp lệ' })
  @Max(2147483647, { message: 'Phiên bản ảnh không hợp lệ' })
  version!: number;

  @IsString({ message: 'Định dạng ảnh không hợp lệ' })
  @IsIn(['jpg', 'png', 'webp'], { message: 'Định dạng ảnh không hợp lệ' })
  format!: 'jpg' | 'png' | 'webp';
}

export class OrderRoomImagesDto {
  @IsArray({ message: 'Thứ tự ảnh không hợp lệ' })
  @ArrayMaxSize(10, { message: 'Mỗi phòng chỉ được có tối đa 10 ảnh' })
  @Type(() => Number)
  @IsInt({ each: true, message: 'Mã ảnh không hợp lệ' })
  @Min(1, { each: true, message: 'Mã ảnh không hợp lệ' })
  @Max(2147483647, { each: true, message: 'Mã ảnh không hợp lệ' })
  imageIds!: number[];
}

export class RoomsQueryDto extends PaginationQuery {
  @Type(() => Number)
  @IsOptional()
  @IsInt({ message: 'Mã tòa không hợp lệ' })
  @Min(1, { message: 'Mã tòa không hợp lệ' })
  @Max(2147483647, { message: 'Mã tòa không hợp lệ' })
  buildingId?: number;

  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'Giá trị hiển thị phòng đã khóa không hợp lệ' })
  includeInactive?: boolean;

  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'Tùy chọn kiểm tra phòng lập hợp đồng không hợp lệ' })
  forContract?: boolean;

  @IsOptional()
  @IsIn(['code', '-code', 'floor', '-floor'], { message: 'Thứ tự sắp xếp không hợp lệ' })
  sort?: 'code' | '-code' | 'floor' | '-floor';
}

class RoomAttributesDto {
  // ROOM-10: each optional; null = "chưa nhập" is a valid value and is not the same as false.
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsIn(ROOM_FILTER_CODES, { message: 'Loại phòng không hợp lệ' })
  roomType?: RoomType | RoomTypeLabel | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách loại phòng không hợp lệ' })
  @ArrayUnique({ message: 'Loại phòng không được trùng nhau' })
  @IsIn(ROOM_TYPE_CODES, { each: true, message: 'Loại phòng không hợp lệ' })
  roomTypes?: RoomTypeLabel[];

  @IsOptional()
  @IsString({ message: 'Ghi chú nội bộ phải là chuỗi' })
  internalNote?: string | null;
}

export class CreateRoomDto extends RoomAttributesDto {
  @Type(() => Number)
  @IsInt({ message: 'Mã tòa không hợp lệ' })
  @Min(1, { message: 'Mã tòa không hợp lệ' })
  @Max(2147483647, { message: 'Mã tòa không hợp lệ' })
  buildingId!: number;

  @IsString({ message: 'Mã phòng phải là chuỗi từ 1 đến 10 ký tự' })
  @MinLength(1, { message: 'Mã phòng phải là chuỗi từ 1 đến 10 ký tự' })
  @MaxLength(10, { message: 'Mã phòng phải là chuỗi từ 1 đến 10 ký tự' })
  code!: string;

  @Type(() => Number)
  @IsInt({ message: 'Tầng phải là số nguyên từ 1 đến 2147483647' })
  @Min(1, { message: 'Tầng phải là số nguyên từ 1 đến 2147483647' })
  @Max(2147483647, { message: 'Tầng phải là số nguyên từ 1 đến 2147483647' })
  floor!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 }, { message: 'Diện tích phải lớn hơn 0 và tối đa 9999,9 m²' })
  @Min(0.1, { message: 'Diện tích phải lớn hơn 0 và tối đa 9999,9 m²' })
  @Max(9999.9, { message: 'Diện tích phải lớn hơn 0 và tối đa 9999,9 m²' })
  areaM2!: number;

  @Type(() => Number)
  @IsOptional()
  @IsInt({ message: 'Số người tối đa không hợp lệ' })
  @Min(1, { message: 'Số người tối đa không hợp lệ' })
  @Max(2147483647, { message: 'Số người tối đa không hợp lệ' })
  maxOccupants?: number;

  @IsOptional()
  @IsArray({ message: 'Danh sách nội thất không hợp lệ' })
  @IsString({ each: true, message: 'Mỗi nội thất phải là chuỗi' })
  furniture?: string[];

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString({ message: 'Mô tả phải là chuỗi' })
  description?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsBoolean({ message: 'Giá trị ban công không hợp lệ' })
  hasBalcony?: boolean | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsBoolean({ message: 'Giá trị cửa sổ không hợp lệ' })
  hasWindow?: boolean | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsBoolean({ message: 'Giá trị cho nuôi thú cưng không hợp lệ' })
  petsAllowed?: boolean | null;
}

export const BULK_ROWS_MAX = 60;

// The service validates rows together with duplicate codes so one response contains
// all row errors, including duplicates, without creating any room (ROOM-12).
export class BulkRoomRowDto extends CreateRoomDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt({ message: 'Giá phòng phải là số nguyên từ 1 đến 2147483647' })
  @Min(1, { message: 'Giá phòng phải là số nguyên từ 1 đến 2147483647' })
  @Max(2147483647, { message: 'Giá phòng phải là số nguyên từ 1 đến 2147483647' })
  price?: number;
}

export class BulkCreateRoomsDto {
  @Type(() => Number)
  @IsInt({ message: 'Mã tòa không hợp lệ' })
  @Min(1, { message: 'Mã tòa không hợp lệ' })
  @Max(2147483647, { message: 'Mã tòa không hợp lệ' })
  buildingId!: number;

  @IsArray({ message: 'Danh sách phòng không hợp lệ' })
  @ArrayMinSize(1, { message: 'Cần ít nhất một phòng' })
  @ArrayMaxSize(BULK_ROWS_MAX, { message: 'Mỗi lần tạo tối đa 60 phòng' })
  rows!: unknown[];

  // Checked by the service together with every row, including malformed types.
  @Allow()
  effectiveFrom?: unknown;
}

export class UpdateRoomDto extends RoomAttributesDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: 'Mã phòng phải là chuỗi từ 1 đến 10 ký tự' })
  @MinLength(1, { message: 'Mã phòng phải là chuỗi từ 1 đến 10 ký tự' })
  @MaxLength(10, { message: 'Mã phòng phải là chuỗi từ 1 đến 10 ký tự' })
  code?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'Tầng phải là số nguyên từ 1 đến 2147483647' })
  @Min(1, { message: 'Tầng phải là số nguyên từ 1 đến 2147483647' })
  @Max(2147483647, { message: 'Tầng phải là số nguyên từ 1 đến 2147483647' })
  floor?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 }, { message: 'Diện tích phải lớn hơn 0 và tối đa 9999,9 m²' })
  @Min(0.1, { message: 'Diện tích phải lớn hơn 0 và tối đa 9999,9 m²' })
  @Max(9999.9, { message: 'Diện tích phải lớn hơn 0 và tối đa 9999,9 m²' })
  areaM2?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'Số người tối đa không hợp lệ' })
  @Min(1, { message: 'Số người tối đa không hợp lệ' })
  @Max(2147483647, { message: 'Số người tối đa không hợp lệ' })
  maxOccupants?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray({ message: 'Danh sách nội thất không hợp lệ' })
  @IsString({ each: true, message: 'Mỗi nội thất phải là chuỗi' })
  furniture?: string[];

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString({ message: 'Mô tả phải là chuỗi' })
  description?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsBoolean({ message: 'Giá trị ban công không hợp lệ' })
  hasBalcony?: boolean | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsBoolean({ message: 'Giá trị cửa sổ không hợp lệ' })
  hasWindow?: boolean | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsBoolean({ message: 'Giá trị cho nuôi thú cưng không hợp lệ' })
  petsAllowed?: boolean | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: 'Trạng thái bảo trì không hợp lệ' })
  underMaintenance?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean({ message: 'Trạng thái phòng không hợp lệ' })
  isActive?: boolean;
}
