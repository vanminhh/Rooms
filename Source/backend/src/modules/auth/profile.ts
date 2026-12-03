import { IsIn, ValidateBy, ValidateIf } from 'class-validator';
import { formatDateOnly, parseDateOnly, todayHanoi } from '../../common/date/today.js';

// ACC-14, ACC-15 (D-54): optional gender and date of birth, edited by the Boss (/accounts) and by the owner (/auth/me).
export const GENDERS = ['MALE', 'FEMALE', 'OTHER'] as const;
export type GenderValue = (typeof GENDERS)[number];
const FIRST_BIRTH_DATE = '1900-01-01';

/** YYYY-MM-DD from 1900-01-01 up to today in Asia/Ho_Chi_Minh, else null. */
export function birthDateOf(value: string): Date | null {
  const date = parseDateOnly(value);
  return date && value >= FIRST_BIRTH_DATE && date <= todayHanoi() ? date : null;
}

export const birthDateText = (date: Date | null): string | null => (date ? formatDateOnly(date) : null);

const given = (_object: unknown, value: unknown) => value !== undefined && value !== null; // null clears the field

export function GenderField(): PropertyDecorator {
  return (target, key) => {
    ValidateIf(given)(target, key);
    IsIn(GENDERS, { message: 'Giới tính không hợp lệ' })(target, key);
  };
}

export function BirthDateField(): PropertyDecorator {
  return (target, key) => {
    ValidateIf(given)(target, key);
    ValidateBy({ name: 'birthDate', validator: { validate: (value: unknown) => typeof value === 'string' && birthDateOf(value) !== null } },
      { message: 'Ngày sinh không hợp lệ' })(target, key);
  };
}
