import { createHash } from 'node:crypto';
import { formatDateOnly } from '../date/today.js';

// Internal Setting keys fit the existing 50-character column. They contain no contact data.
export function deletedInquiryKey(submissionKey: string): string {
  return 'dinq:' + createHash('sha256').update(submissionKey.toLowerCase()).digest('base64url');
}

export function deletedBuildingCodeKey(code: string): string {
  return 'dcode:' + code.toUpperCase();
}

export function deletedViewingQuotaKey(userId: number, day: Date): string {
  return 'dvq:' + createHash('sha256').update(`${userId}:${formatDateOnly(day)}`).digest('base64url');
}
