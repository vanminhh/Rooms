import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, Min, NotContains, ValidateIf, ValidateNested } from 'class-validator';
import { ManagerChatPhotoDto } from '../../chatbot/dto/manager-chat.dto.js';
import { BOT_NAME_TEXT, normalizeBotName } from '../team-dm-memory.js';

const MAX_ID = 2_147_483_647;
const ID_MESSAGE = 'Mã không hợp lệ';
const BODY_MESSAGE = 'Tin nhắn phải có từ 1 đến 2000 ký tự và không chứa ký tự NUL';
export const TEAM_HISTORY_LIMIT = 50;

export class RenameTeamBotDto {
  @ValidateIf((_dto, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? normalizeBotName(value) : value)
  @IsString({ message: 'Tên bot không hợp lệ' })
  @Matches(BOT_NAME_TEXT, { message: 'Chọn tên từ 1 đến 40 ký tự, không chứa @, xuống dòng hoặc ký tự điều khiển' })
  name!: string | null;
}

class TeamMentionDto {
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  userId!: number;

  @IsInt({ message: 'Vị trí gắn thẻ không hợp lệ' })
  @Min(0, { message: 'Vị trí gắn thẻ không hợp lệ' })
  start!: number;
}

// TEAM-03: a body, a photo (TEAM-18) or both.
export class SendTeamMessageDto {
  @ValidateIf((dto: SendTeamMessageDto) => dto.body !== undefined || dto.image === undefined)
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: BODY_MESSAGE })
  @Length(1, 2000, { message: BODY_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: BODY_MESSAGE })
  body?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray({ message: 'Danh sách gắn thẻ không hợp lệ' })
  @ArrayMaxSize(1000, { message: 'Danh sách gắn thẻ quá dài' }) // Each tag needs at least two characters in the 2000-character body.
  @IsObject({ each: true, message: 'Thẻ thành viên không hợp lệ' })
  @ValidateNested({ each: true })
  @Type(() => TeamMentionDto)
  mentions?: TeamMentionDto[];

  @ValidateIf((_dto, value) => value !== undefined)
  @IsObject({ message: 'Ảnh không hợp lệ' })
  @ValidateNested()
  @Type(() => ManagerChatPhotoDto)
  image?: ManagerChatPhotoDto;
}

// TEAM-15: text only in the caller's own BOT_DM.
export class SendTeamDmDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: BODY_MESSAGE })
  @Length(1, 2000, { message: BODY_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: BODY_MESSAGE })
  body!: string;
}

export class TeamIdParams {
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  id!: number;
}

export class TeamHistoryQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  beforeId?: number;
}
