import { staffText } from '../../shared/i18n/staff'
import { z } from 'zod'

// Mirrors UpdateAccountDto (ACC-04, G-04): the 00 range is kept for deleted accounts, so it is refused here too.
export const accountEditSchema = z.object({
  fullName: z.string().trim().min(1, { error: () => staffText('Vui lòng nhập họ và tên') }).max(100, { error: () => staffText('Họ và tên tối đa 100 ký tự') }),
  phone: z.string().trim().regex(/^0[1-9][0-9]{8}$/, { error: () => staffText('Số điện thoại không hợp lệ') }),
  // Empty clears the email (not allowed for a guest; the API answers on the field).
  email: z.string().trim().max(255, { error: () => staffText('Email không hợp lệ') })
    .refine(value => value === '' || z.email().safeParse(value).success, { error: () => staffText('Email không hợp lệ') }),
  // ACC-15: empty clears; the API checks the range (ACC-14) and answers on the field.
  gender: z.enum(['', 'MALE', 'FEMALE', 'OTHER']),
  dateOfBirth: z.string(),
})

export type AccountEditValues = z.infer<typeof accountEditSchema>
