import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ServiceInquiryStatus } from '@prisma/client';
import { PaginationQuery } from '../../common/pagination.js';

export const SERVICE_KEYS = ['cleaning', 'drains', 'curtains', 'mattress', 'furniture'] as const;
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const code = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateServiceInquiryDto {
  @IsIn(SERVICE_KEYS) serviceKey: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) customerName: string;
  @Transform(trim) @Matches(/^0[0-9]{9}$/) phone: string;
  @Transform(code) @IsString() @Matches(/^[A-Z0-9]{2,6}$/) buildingCode: string;
  @Transform(code) @IsString() @MinLength(1) @MaxLength(10) roomCode: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(2000) note: string;
}

export class ServiceInquiriesQuery extends PaginationQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) buildingId?: number;
  @IsOptional() @IsEnum(ServiceInquiryStatus) status?: ServiceInquiryStatus;
}

export class UpdateServiceInquiryDto {
  @IsEnum(ServiceInquiryStatus) expectedStatus: ServiceInquiryStatus;
  @IsIn(['CONTACTED', 'DONE']) status: 'CONTACTED' | 'DONE';
}
