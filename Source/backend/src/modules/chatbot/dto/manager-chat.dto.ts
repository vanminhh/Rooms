import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, MinLength, NotContains, ValidateIf, ValidateNested } from 'class-validator';
import { PaginationQuery } from '../../../common/pagination.js';
import { ALLOWED_FORMATS } from '../../files/cloudinary.js';

const MAX_ID = 2_147_483_647;
const ID_MESSAGE = 'Mã không hợp lệ';
const LIMIT_MESSAGE = 'Số dòng mỗi trang phải từ 1 đến 50';
const SOURCE_MESSAGE = 'Nguồn mở hội thoại không hợp lệ';
const BODY_MESSAGE = 'Tin nhắn phải có từ 1 đến 2000 ký tự và không chứa ký tự NUL';
export const MANAGER_CHAT_HISTORY_LIMIT = 50;

export class OpenManagerChatDto {
  @IsIn(['DIRECT', 'BOT_HANDOFF'], { message: SOURCE_MESSAGE })
  source!: 'DIRECT' | 'BOT_HANDOFF';
}

export class ManagerChatPhotoDto {
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, { message: 'Mã tài sản Cloudinary không hợp lệ' })
  assetId!: string;

  @IsString({ message: 'Mã ảnh Cloudinary không hợp lệ' })
  @MinLength(1, { message: 'Mã ảnh Cloudinary không hợp lệ' })
  @MaxLength(255, { message: 'Mã ảnh Cloudinary không hợp lệ' })
  publicId!: string;

  @IsInt({ message: 'Phiên bản ảnh không hợp lệ' })
  @Min(1, { message: 'Phiên bản ảnh không hợp lệ' })
  @Max(Number.MAX_SAFE_INTEGER, { message: 'Phiên bản ảnh không hợp lệ' })
  version!: number;

  @IsIn(ALLOWED_FORMATS, { message: 'Định dạng ảnh không hợp lệ' })
  format!: string;
}

export class SendManagerChatDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  replyToMessageId?: number;

  @ValidateIf((dto: SendManagerChatDto) => dto.body !== undefined || dto.image === undefined)
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: BODY_MESSAGE })
  @Length(1, 2000, { message: BODY_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: BODY_MESSAGE })
  body?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsObject({ message: 'Ảnh không hợp lệ' })
  @ValidateNested()
  @Type(() => ManagerChatPhotoDto)
  image?: ManagerChatPhotoDto;
}

export class ManagerChatInboxQuery extends PaginationQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  buildingId?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' ? true : value === 'false' ? false : value)
  @IsBoolean({ message: 'Bộ lọc chưa đọc không hợp lệ' })
  unread?: boolean;
}

export class ManagerChatIdParams {
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  id!: number;
}

export class ManagerChatImageParams extends ManagerChatIdParams {
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  messageId!: number;
}

export class ManagerChatHistoryQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  beforeId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: LIMIT_MESSAGE })
  @Min(1, { message: LIMIT_MESSAGE })
  @Max(MANAGER_CHAT_HISTORY_LIMIT, { message: LIMIT_MESSAGE })
  limit?: number;
}

export class ReadManagerChatDto {
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  upToId!: number;
}
