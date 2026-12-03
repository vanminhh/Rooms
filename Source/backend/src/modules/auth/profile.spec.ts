import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UpdateAccountDto } from './dto/accounts.dto.js';
import { UpdateMeDto } from './dto/auth.dto.js';

// ACC-14 / ACC-15 (D-54): expected values from docs/spec/10-auth.md ACC-14 (MALE/FEMALE/OTHER, optional; date of birth
// from 1900-01-01 up to today in Asia/Ho_Chi_Minh) and 00-overview G-02 (UTC+7). Both DTOs share the rule.
const errorsOf = async (Dto: typeof UpdateAccountDto | typeof UpdateMeDto, body: object) =>
  (await validate(plainToInstance(Dto, body))).map(e => [e.property, Object.values(e.constraints ?? {})[0]]);

afterEach(() => { vi.useRealTimers(); });

describe.each([['/accounts', UpdateAccountDto], ['/auth/me', UpdateMeDto]] as const)('ACC-14: %s gender and date of birth', (_path, Dto) => {
  it('ACC-14: each gender, a normal date, the first allowed date and null are accepted', async () => {
    for (const gender of ['MALE', 'FEMALE', 'OTHER', null]) expect(await errorsOf(Dto, { gender })).toEqual([]);
    for (const dateOfBirth of ['1990-05-20', '1900-01-01', null]) expect(await errorsOf(Dto, { dateOfBirth })).toEqual([]);
  });

  it.each(['KHAC', 'male', 'NAM', 1])('ACC-14: gender %s -> "Giới tính không hợp lệ"', async gender => {
    expect(await errorsOf(Dto, { gender })).toEqual([['gender', 'Giới tính không hợp lệ']]);
  });

  it.each(['1899-12-31', '20-05-1990', '2026-02-30', '2026-13-01', '1990-5-20', 19900520])(
    'ACC-14: date of birth %s -> "Ngày sinh không hợp lệ"', async dateOfBirth => {
      expect(await errorsOf(Dto, { dateOfBirth })).toEqual([['dateOfBirth', 'Ngày sinh không hợp lệ']]);
    });

  it('ACC-14 / G-02: "today" is the Hanoi day: at 00:30 on 04/12 in Hanoi (still 03/12 in UTC) 04/12 is accepted, 05/12 is not', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T17:30:00Z'));
    expect(await errorsOf(Dto, { dateOfBirth: '2026-12-04' })).toEqual([]);
    expect(await errorsOf(Dto, { dateOfBirth: '2026-12-05' })).toEqual([['dateOfBirth', 'Ngày sinh không hợp lệ']]);
  });
});
