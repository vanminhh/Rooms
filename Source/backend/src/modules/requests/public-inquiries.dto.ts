import { Transform, Type } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, NotContains } from 'class-validator';
import { PublicInquirySource, PublicInquiryStatus } from '@prisma/client';
import { PaginationQuery } from '../../common/pagination.js';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CreatePublicInquiryDto {
  @IsUUID('4') submissionKey: string;
  @IsEnum(PublicInquirySource) source: PublicInquirySource;
  @Transform(trim) @IsString() @NotContains('\0') @MinLength(1) @MaxLength(100) customerName: string;
  @Transform(trim) @Matches(/^0[0-9]{9}$/) phone: string;
  @IsOptional() @Matches(/^[A-Z0-9]{2,6}$/) buildingCode?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) buildingId?: number;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(255) email?: string;
  @IsOptional() @IsIn(['rent', 'technical', 'contract', 'feedback']) topic?: string;
  @IsOptional() @Transform(trim) @IsString() @NotContains('\0') @MaxLength(2000) message?: string;
}

export class PublicInquiriesQuery extends PaginationQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) buildingId?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) id?: number;
  @IsOptional() @IsEnum(PublicInquiryStatus) status?: PublicInquiryStatus;
  @IsOptional() @IsIn(['true', 'false']) mine?: string;
}
