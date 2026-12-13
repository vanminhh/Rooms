import { plainToInstance, Transform, Type, type ClassConstructor } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, Min, NotContains, validate, ValidateIf, ValidateNested } from 'class-validator';
import { validationExceptionFactory } from '../../../common/errors/validation.js';
import { ManagerChatPhotoDto } from '../../chatbot/dto/manager-chat.dto.js';
import { BOT_NAME_TEXT, normalizeBotName } from '../team-dm-memory.js';

const MAX_ID = 2_147_483_647;
const ID_MESSAGE = 'Mã không hợp lệ';
const BODY_MESSAGE = 'Tin nhắn phải có từ 1 đến 2000 ký tự và không chứa ký tự NUL';
export const TEAM_HISTORY_LIMIT = 50;
export const DIRECT_PHOTO_LIMIT = 5;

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

class TeamReplyDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  replyToMessageId?: number;
}

// TEAM-03: a body, a photo (TEAM-18) or both.
export class SendTeamMessageDto extends TeamReplyDto {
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

// TEAM-15: text or one private image in the caller's own BOT_DM.
export class SendTeamDmDto extends TeamReplyDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsObject({ message: 'Ảnh không hợp lệ' })
  @ValidateNested()
  @Type(() => ManagerChatPhotoDto)
  image?: ManagerChatPhotoDto;

  @ValidateIf((dto: SendTeamDmDto) => dto.body !== undefined || !dto.image)
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: BODY_MESSAGE })
  @Length(1, 2000, { message: BODY_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: BODY_MESSAGE })
  body?: string;
}

export class SendStaffDirectDto extends TeamReplyDto {
  @ValidateIf((dto: SendStaffDirectDto) => dto.body !== undefined || !dto.images?.length)
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: BODY_MESSAGE })
  @Length(1, 2000, { message: BODY_MESSAGE })
  @NotContains(String.fromCharCode(0), { message: BODY_MESSAGE })
  body?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray({ message: 'Danh sách ảnh không hợp lệ' })
  @ArrayMaxSize(DIRECT_PHOTO_LIMIT, { message: 'Mỗi tin nhắn được đính kèm tối đa 5 ảnh' })
  @IsObject({ each: true, message: 'Ảnh không hợp lệ' })
  @ValidateNested({ each: true })
  @Type(() => ManagerChatPhotoDto)
  images?: ManagerChatPhotoDto[];
}

export class TeamThreadsQuery {
  @IsOptional()
  @IsIn(['true', 'false'])
  includeDirect?: string;
}

// This route accepts different DTOs depending on the authorized thread.
export async function validateThreadBody<T extends SendTeamDmDto | SendStaffDirectDto>(type: ClassConstructor<T>, input: unknown): Promise<T> {
  if (typeof input !== 'object' || !input || Array.isArray(input)) throw validationExceptionFactory([]);
  const dto = plainToInstance(type, input);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) throw validationExceptionFactory(errors);
  return dto;
}

export class TeamReadDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  throughMessageId?: number;
}

export class TeamIdParams {
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  id!: number;
}

export class TeamPhotoParams extends TeamIdParams {
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(DIRECT_PHOTO_LIMIT, { message: ID_MESSAGE })
  position!: number;
}

export class TeamHistoryQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: ID_MESSAGE })
  @Min(1, { message: ID_MESSAGE })
  @Max(MAX_ID, { message: ID_MESSAGE })
  beforeId?: number;
}
