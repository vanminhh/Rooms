import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min, NotContains } from 'class-validator';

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

export class SendManagerChatDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: BODY_MESSAGE })
  @Length(1, 2000, { message: BODY_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: BODY_MESSAGE })
  body!: string;
}

export class ManagerChatIdParams {
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  id!: number;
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
